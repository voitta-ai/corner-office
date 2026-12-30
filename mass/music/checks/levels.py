"""levels.py <folder>: how far each singer is from the usual level of the part, on every note. More than +10 dB is a fault."""
import sys,json,numpy as np
from concurrent.futures import ThreadPoolExecutor as X
D=sys.argv[1].rstrip('/')+'/'; SR=24000; P=json.load(open(D+'score.json'))
def f(p):
    st=np.load(D+f'stem_{p}.npy',mmap_mode='r'); rows=[]
    for i,(s,e,n,sy,l) in enumerate(P[p]):
        seg=np.asarray(st[:,int(s*SR):int(e*SR)]); r=np.sqrt((seg**2).mean(1))/l
        rows.append((i,s,n,sy,r))
    return p,rows
for p,rows in X(4).map(f,'SATB'):
    allr=np.array([r for *_,r in rows]); med=np.median(allr)
    db=20*np.log10(allr/med+1e-9)
    print(p,'median',float(med),'| note-level dB percentiles 5/50/95/max',np.round(np.percentile(db,[5,50,95,100]),1),'| over +10 dB:',int((db>10).sum()),'of',db.size)
    pk=[(round(float(db[i].max()),1),int(db[i].argmax()),int(db[i].argmax())%4,str(rows[i][3]),round(rows[i][1],2),rows[i][2]) for i in range(len(rows))]
    print('  worst (dB, singer, voice, syllable, sec, note):',sorted(pk,reverse=True)[:9])
    print('  spikes by voice:',[int((db[:,[k for k in range(11) if k%4==v]]>10).sum()) for v in range(4)])
    by={}
    for i,r in enumerate(rows):
        by.setdefault(r[3],[]).append(db[i].max())
    print('  by syllable:',sorted(((round(float(np.median(v)),1),str(k),len(v)) for k,v in by.items()),reverse=True)[:8])
