"""listen.py <model on OpenRouter> <mp3> <questions.txt>: asks a model that can hear, and does not tell it the piece. Needs OPENROUTER_API_KEY, and costs money: ours were 4 to 34 cents each."""
import json,sys,base64,os,urllib.request
model,f,questions=sys.argv[1:4]
q=open(questions).read()
b={'model':model,'messages':[{'role':'user','content':[{'type':'text','text':q},{'type':'input_audio','input_audio':{'data':base64.b64encode(open(f,'rb').read()).decode(),'format':'mp3'}}]}],'usage':{'include':True}}
r=urllib.request.Request('https://openrouter.ai/api/v1/chat/completions',json.dumps(b).encode(),{'Authorization':'Bearer '+os.environ['OPENROUTER_API_KEY'],'Content-Type':'application/json'})
try: d=json.load(urllib.request.urlopen(r,timeout=170)); print('=====',model,f,'$',d['usage'].get('cost'),'\n',d['choices'][0]['message']['content'])
except urllib.error.HTTPError as e: print(model,e.code,e.read()[:300])
