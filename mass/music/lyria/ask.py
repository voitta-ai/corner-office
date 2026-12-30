"""ask.py <guide.mp3> <out.pcm> <prompt.txt>: asks Lyria 4 for a choir around the guide. Needs OPENROUTER_API_KEY. For us it always ended in RECITATION."""
import json,sys,base64,os,urllib.request,wave
guide,out,prompt=sys.argv[1],sys.argv[2],open(sys.argv[3]).read()
body={'model':'google/lyria-4','stream':True,'modalities':['text','audio'],'audio':{'format':'pcm16'},
 'messages':[{'role':'user','content':[{'type':'text','text':prompt},{'type':'input_audio','input_audio':{'data':base64.b64encode(open(guide,'rb').read()).decode(),'format':'mp3'}}]}]}
r=urllib.request.Request('https://openrouter.ai/api/v1/chat/completions',json.dumps(body).encode(),{'Authorization':'Bearer '+os.environ['OPENROUTER_API_KEY'],'Content-Type':'application/json'})
aud=[];txt='';other=[]
try:
    for line in urllib.request.urlopen(r,timeout=500):
        if not line.startswith(b'data: ') or b'[DONE]' in line: continue
        d=json.loads(line[6:])
        if 'error' in d: other.append(d['error'])
        for c in d.get('choices',[]):
            x=c.get('delta',{}); txt+=x.get('content') or ''; a=x.get('audio') or {}
            if a.get('data'): aud.append(a['data'])
            txt+=a.get('transcript') or ''
            if c.get('finish_reason'): other.append((c['finish_reason'],c.get('native_finish_reason')))
        if d.get('usage'): other.append({'cost':d['usage'].get('cost')})
except urllib.error.HTTPError as e: print(out,e.code,e.read()[:700])
raw=b''.join(base64.b64decode(a) for a in aud); open(out,'wb').write(raw); print(out,len(raw),raw[:12],other,txt[:900])
