"""Caches Quranpedia v2 /v2/ayahs/{key}/mutashabihat for all 6,236 ayāt (114 surah files).

Writes tools/cache/qp_v2/{s:03d}.json mapping str(a) -> inner data dict.
Seeds from tools/cache/proto_sources/qp_*.json if present. Resumable and rate-limited.
Run: python3 tools/fetch_qp_v2.py
"""
from __future__ import annotations

import collections
import glob
import gzip
import http.client
import json
import os
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
LAYOUT_CACHE = os.path.join(HERE, 'cache')
PROTO_CACHE = os.path.join(LAYOUT_CACHE, 'proto_sources')
OUT_DIR = os.path.join(LAYOUT_CACHE, 'qp_v2')
HOST = 'api.quranpedia.net'
MAX_RPS = 4.5  # API limit is 300 req/min (5.0 req/s)
WORKERS = 6
MAX_ATTEMPTS = 8
SAVE_EVERY = 50


def load_all_ayah_keys() -> list[tuple[int, int]]:
    keys: set[tuple[int, int]] = set()
    for p in range(1, 605):
        path = os.path.join(LAYOUT_CACHE, f'{p}.json')
        with open(path, encoding='utf-8') as f:
            d = json.load(f)
        for v in d['verses']:
            s, a = map(int, v['verse_key'].split(':'))
            keys.add((s, a))
    return sorted(keys)


def surah_path(s: int) -> str:
    return os.path.join(OUT_DIR, f'{s:03d}.json')


def load_surah_cache(s: int) -> dict[str, dict]:
    path = surah_path(s)
    if not os.path.exists(path):
        return {}
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    return data if isinstance(data, dict) else {}


def save_surah_cache(s: int, data: dict[str, dict]) -> None:
    path = surah_path(s)
    tmp = path + '.part'
    ordered = {k: data[k] for k in sorted(data, key=int)}
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(ordered, f, ensure_ascii=False, separators=(',', ':'))
    os.replace(tmp, path)


def seed_from_proto(surah_caches: dict[int, dict[str, dict]]) -> int:
    if not os.path.isdir(PROTO_CACHE):
        return 0
    seeded = 0
    dirty: set[int] = set()
    for path in sorted(glob.glob(os.path.join(PROTO_CACHE, 'qp_*.json'))):
        name = os.path.basename(path)
        stem = name[3:-5]  # strip qp_ and .json
        parts = stem.split('_')
        if len(parts) != 2:
            continue
        try:
            s, a = int(parts[0]), int(parts[1])
        except ValueError:
            continue
        if not (1 <= s <= 114):
            continue
        ak = str(a)
        if ak in surah_caches[s]:
            continue
        with open(path, encoding='utf-8') as f:
            raw = json.load(f)
        inner = raw.get('data', raw) if isinstance(raw, dict) else None
        if isinstance(inner, dict):
            surah_caches[s][ak] = inner
            dirty.add(s)
            seeded += 1
    for s in sorted(dirty):
        save_surah_cache(s, surah_caches[s])
    return seeded


class RateLimiter:
    """Thread-safe global spacing limiter with shared Retry-After pause."""

    def __init__(self, rps: float) -> None:
        self.interval = 1.0 / rps
        self.lock = threading.Lock()
        self.next_time = 0.0
        self.pause_until = 0.0

    def wait(self) -> None:
        while True:
            with self.lock:
                now = time.monotonic()
                target = max(self.next_time, self.pause_until)
                if now >= target:
                    self.next_time = now + self.interval
                    return
                delay = target - now
            time.sleep(min(delay, 2.0))

    def pause(self, seconds: float) -> None:
        with self.lock:
            until = time.monotonic() + max(seconds, 1.0)
            if until > self.pause_until:
                self.pause_until = until
            if until > self.next_time:
                self.next_time = until


_tls = threading.local()


def _get_conn() -> http.client.HTTPSConnection:
    conn = getattr(_tls, 'conn', None)
    if conn is None:
        conn = http.client.HTTPSConnection(HOST, timeout=30)
        _tls.conn = conn
    return conn


def _reset_conn() -> None:
    conn = getattr(_tls, 'conn', None)
    if conn is not None:
        try:
            conn.close()
        except OSError:
            pass
    _tls.conn = None


def _parse_retry_after(header: str | None, default: float = 15.0) -> float:
    if not header:
        return default
    try:
        return max(1.0, float(header.strip()))
    except ValueError:
        return default


def fetch_ayah(s: int, a: int, limiter: RateLimiter) -> dict:
    path = f'/v2/ayahs/{s}:{a}/mutashabihat'
    headers = {
        'User-Agent': 'itqaan/1.0',
        'Accept-Encoding': 'gzip',
        'Accept': 'application/json',
        'Connection': 'keep-alive',
    }
    last_err: Exception | None = None
    for attempt in range(1, MAX_ATTEMPTS + 1):
        limiter.wait()
        try:
            conn = _get_conn()
            conn.request('GET', path, headers=headers)
            resp = conn.getresponse()
            body = resp.read()
            status = resp.status
            retry_after = resp.getheader('Retry-After')
            encoding = (resp.getheader('Content-Encoding') or '').lower()
        except (OSError, http.client.HTTPException) as e:
            last_err = e
            _reset_conn()
            time.sleep(min(2.0 ** attempt, 30.0))
            continue

        if status in (429, 503):
            delay = _parse_retry_after(retry_after, default=15.0 * min(attempt, 4))
            print(f'HTTP {status} on {s}:{a} (attempt {attempt}), pausing {delay:.1f}s', flush=True)
            limiter.pause(delay)
            last_err = RuntimeError(f'HTTP {status}')
            continue

        if 500 <= status < 600:
            last_err = RuntimeError(f'HTTP {status}')
            _reset_conn()
            time.sleep(min(2.0 ** attempt, 30.0))
            continue

        if status != 200:
            raise RuntimeError(f'HTTP {status} for {s}:{a}: {body[:200]!r}')

        try:
            if 'gzip' in encoding:
                body = gzip.decompress(body)
            raw = json.loads(body.decode('utf-8'))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as e:
            last_err = e
            _reset_conn()
            time.sleep(min(2.0 ** attempt, 30.0))
            continue

        inner = raw.get('data', raw) if isinstance(raw, dict) else None
        if not isinstance(inner, dict):
            last_err = RuntimeError(f'Unexpected payload for {s}:{a}')
            time.sleep(min(2.0 ** attempt, 15.0))
            continue
        return inner

    raise RuntimeError(f'Failed {s}:{a} after {MAX_ATTEMPTS} attempts: {last_err}')


def main() -> int:
    os.makedirs(OUT_DIR, exist_ok=True)
    all_keys = load_all_ayah_keys()
    assert len(all_keys) == 6236, f'Expected 6236 ayahs, got {len(all_keys)}'

    by_surah: dict[int, list[int]] = collections.defaultdict(list)
    for s, a in all_keys:
        by_surah[s].append(a)

    surah_caches = {s: load_surah_cache(s) for s in range(1, 115)}
    seeded = seed_from_proto(surah_caches)
    if seeded:
        print(f'Seeded {seeded} ayahs from proto_sources', flush=True)

    todo: list[tuple[int, int]] = []
    remaining_per_surah: dict[int, int] = {}
    new_since_save: dict[int, int] = collections.defaultdict(int)
    for s in range(1, 115):
        cache = surah_caches[s]
        missing = [a for a in by_surah[s] if str(a) not in cache]
        remaining_per_surah[s] = len(missing)
        if not missing and not os.path.exists(surah_path(s)):
            save_surah_cache(s, cache)
        for a in missing:
            todo.append((s, a))

    already = len(all_keys) - len(todo)
    print(f'Cached: {already}/{len(all_keys)}, to fetch: {len(todo)}', flush=True)

    if todo:
        limiter = RateLimiter(MAX_RPS)
        state_lock = threading.Lock()
        start = time.monotonic()
        done_fetched = 0
        failed: list[tuple[int, int, str]] = []

        def worker(item: tuple[int, int]) -> None:
            nonlocal done_fetched
            s, a = item
            try:
                inner = fetch_ayah(s, a, limiter)
            except Exception as e:
                with state_lock:
                    failed.append((s, a, str(e)))
                    print(f'ERROR {s}:{a}: {e}', flush=True)
                return

            with state_lock:
                surah_caches[s][str(a)] = inner
                remaining_per_surah[s] -= 1
                new_since_save[s] += 1
                done_fetched += 1
                if remaining_per_surah[s] == 0 or new_since_save[s] >= SAVE_EVERY:
                    save_surah_cache(s, surah_caches[s])
                    new_since_save[s] = 0
                total_done = already + done_fetched
                if done_fetched % 250 == 0 or total_done == len(all_keys):
                    elapsed = max(time.monotonic() - start, 0.001)
                    rate = done_fetched / elapsed
                    left = len(todo) - done_fetched
                    eta = left / rate if rate > 0 else 0
                    print(
                        f'Progress: {total_done}/{len(all_keys)} '
                        f'(+{done_fetched} in {elapsed:.0f}s, {rate:.2f} req/s, ETA {eta / 60:.1f}m)',
                        flush=True,
                    )

        with ThreadPoolExecutor(max_workers=WORKERS) as ex:
            list(ex.map(worker, todo))

        for s in range(1, 115):
            if new_since_save[s] > 0:
                save_surah_cache(s, surah_caches[s])

        if failed:
            print(f'Failed {len(failed)} ayahs', flush=True)
            return 1

    # Final verification across all 114 files
    files = [s for s in range(1, 115) if os.path.exists(surah_path(s))]
    total_cached = sum(len(load_surah_cache(s)) for s in files)
    print(f'Done: {len(files)}/114 surah files, {total_cached}/6236 ayahs cached', flush=True)
    if len(files) != 114 or total_cached != 6236:
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
