// Writes the page's Quran Lab key from the git-ignored .env file: node prototype/tools/quranlab-key.mjs development|production
// (or with QURANLAB_KEY in the environment). Without the file the page simply has no vowel check.
import fs from 'node:fs'; const mode = process.argv[2] ?? 'development', at = f => new URL(f, import.meta.url), env = at(`../../.env.${mode}.local`);
const key = process.env.QURANLAB_KEY ?? (fs.existsSync(env) ? fs.readFileSync(env, 'utf8').match(/^QURANLAB_KEY=(\S+)/m)?.[1] : null);
if (!/^qlk_v1_[\w-]+$/.test(key ?? '')) { console.error(`No Quran Lab key for ${mode}: set QURANLAB_KEY or .env.${mode}.local`); process.exit(1); }
fs.writeFileSync(at('../listen/quranlab-key.js'), `// Written by tools/quranlab-key.mjs for ${mode}. Git-ignored: do not commit.\nexport default '${key}';\n`); console.log(`wrote the ${mode} key`);
