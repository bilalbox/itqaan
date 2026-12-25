import json,os
from concurrent.futures import ThreadPoolExecutor
from importlib import util
s=util.spec_from_file_location('ama','ama.py'); m=util.module_from_spec(s); s.loader.exec_module(m) if False else None
import urllib.request
def g(o):
    for _ in range(3):
        try: return json.load(urllib.request.urlopen(f'https://datasets-server.huggingface.co/rows?dataset=RetaSy%2Fquranic_audio_dataset&config=default&split=train&offset={o}&length=100',timeout=25))['rows']
        except Exception: pass
    return []
with ThreadPoolExecutor(6) as x: R=[dict(i=q['row_idx'],t=q['row']['Aya'],l=q['row']['final_label'],who=q['row']['reciter_id']) for r in x.map(g,range(200,6800,300)) for q in r]
R=[r for r in R if r['l'] in('correct','in_correct') and os.path.exists(f"ama/{r['i']}.wav")]; json.dump(R,open('ama/lab.json','w'),ensure_ascii=False); print(len(R),R[0])
