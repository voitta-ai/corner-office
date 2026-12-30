"""pitch.py <folder>: how far the first singer of each part is from the score, in cents. Octave errors of the detector are ignored."""
import sys,json,numpy as np,soundfile as sf,pyworld as pw
D=sys.argv[1].rstrip('/')+'/'; P=json.load(open(D+'score.json'))
from concurrent.futures import ThreadPoolExecutor as X
def f(p):
    y,sr=sf.read(D+f'solo_{p}.wav'); f0,t=pw.dio(y,sr,f0_floor=60,f0_ceil=1000); f0=pw.stonemask(y,f0,t,sr); e=[]
    for s,en,n,sy,l in P[p]:
        w=(t>s+.4*(en-s))&(t<s+.75*(en-s))&(f0>0)
        if w.any(): e.append(abs(1200*np.log2(np.median(f0[w])/(440*2**((n-69)/12)))))
    e=np.array(e); e=np.minimum(e%1200,1200-e%1200); return p,len(e),'of',len(P[p]),'median cents off',round(float(np.median(e)),1),'within 50 cents',int((e<50).sum())
for r in X(4).map(f,'SATB'): print(*r)
