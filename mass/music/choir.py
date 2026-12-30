# The choir: 44 voices sing the Latin and the four parts of the score. make.sh runs this.
#   choir.py <folder> speak <S|A|T|B>   Kokoro speaks each phrase, and WORLD takes it apart into pitch, spectrum and breath
#   choir.py <folder> sing              every singer is put together again on the notes, and score.json gets their times
import re,sys,json,os,pickle,numpy as np,soundfile as sf
from multiprocessing import Pool
D=sys.argv[1].rstrip('/')+'/'; SR=24000; FP=.005
LB,DB,EB=5.2,1.5,5.6                      # seconds in a bar: Lacrimosa, Dies irae, the end
L1=0.; D1=L1+8*LB; GAP=5.0; L2=D1+31*DB+GAP; END=L2+3*EB+4
DR=[(1,19),(57,68)]
# syllables: onset, vowel, coda
IPA={'di':('d','i',''),'es':('','ɛ','s'),'i':('','i',''),'rae':('r','ɛ',''),'il':('','i','l'),'la':('l','a',''),'solv':('s','ɔ','l'),'vet':('v','ɛ','t'),
'sae':('s','ɛ',''),'clum':('kl','u','m'),'in':('','i','n'),'fa':('f','a',''),'vil':('v','i','l'),'te':('t','ɛ',''),'ste':('st','ɛ',''),'da':('d','a',''),'vid':('v','i','d'),
'cum':('k','u','m'),'si':('s','i',''),'byl':('b','i','l'),'quan':('kw','a','n'),'tus':('t','u','s'),'tre':('tr','ɛ',''),'mor':('m','ɔ','r'),'est':('','ɛ','st'),'fu':('f','u',''),
'tu':('t','u',''),'rus':('r','u','s'),'do':('d','ɔ',''),'ju':('j','u',''),'dex':('d','ɛ','ks'),'ven':('v','ɛ','n'),'cun':('k','u','n'),'cta':('kt','a',''),'stri':('str','i',''),
'cte':('kt','ɛ',''),'dis':('d','i','s'),'cus':('k','u','s'),'su':('s','u',''),'cri':('kr','i',''),'mo':('m','ɔ',''),'sa':('z','a',''),'qua':('kw','a',''),'re':('r','ɛ',''),
'sur':('s','u','r'),'get':('dʒ','ɛ','t'),'ex':('','ɛ','ks'),'can':('k','a','n'),'dus':('d','u','s'),'ho':('','ɔ',''),'us':('','u','s'),'qui':('kw','i',''),'em':('','ɛ','m'),'a':('','a',''),'men':('m','ɛ','n'),
'die':('d','i',''),'quand':('kw','a','n')}
NAT={'c':0,'d':2,'e':4,'f':5,'g':7,'a':9,'b':11}
def flags(part):
    s=open(D+f'ly/dies_irae-lys/{part}.ily').read(); v=re.search(part+r'Voice = .*?\{(.*?)\n\}',s,re.S).group(1)
    v=re.sub(r'%.*','',v); v=re.sub(r'\\key d \\minor|\\time 4/4','',v); v=re.sub(r'\\f(?![a-z])','',v)
    out=[];inside=False
    for m in re.finditer(r"([a-g](?:is|es|s)?)[,']*\d*\.*(\)?)(\(?)|[rR]\d",v):
        if m.group(1) is None: continue
        out.append(inside); 
        if m.group(2): inside=False
        if m.group(3): inside=True
    ly=re.search(part+r'Lyrics = \\lyricmode \{(.*?)\n\}',s,re.S).group(1)
    syl=[w.lower().strip(',.:!') for w in ly.split() if w!='--']; return out,syl,ly
def dies(part,track):
    import mido
    m=mido.MidiFile(D+'dies_irae.mid'); at=0;o={};ns=[]
    for x in m.tracks[track]:
        at+=x.time
        if x.type=='note_on' and x.velocity: o[x.note]=at
        elif x.type in('note_on','note_off') and x.note in o: ns.append((o.pop(x.note),at,x.note))
    ns.sort(); fl,syl,ly=flags(part)
    assert len(fl)==len(ns),(part,len(fl),len(ns))
    k=-1;out=[]
    for (s,e,n),mel in zip(ns,fl):
        if not mel: k+=1
        off=0
        for a,b in DR:
            if (a-1)*1536<=s<b*1536: out.append([D1+(s-(a-1)*1536+off)/1536*DB, D1+(min(e,b*1536)-(a-1)*1536+off)/1536*DB, n, None if mel else syl[k], 1.])
            off+=(b-a+1)*1536
    assert k==len(syl)-1,(part,k,len(syl)); return out
def lac():
    P={p:[] for p in 'SATB'}
    T3=[(0,4),(4,2),(6,3),(9,2)];T5=[(0,3),(3,3),(6,3),(9,3)]
    N=lambda s:{'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}[s[0]]+(1 if '#' in s else -1 if s[1:2]=='b' else 0)+12*(int(s[-1])+1)
    score={3:(T3,'la cri mo sa',['A4','F5','D5','C#5'],['F4','A4','Bb4','A4'],['A3','D4','G4','E4'],['D3','A3','E3','A2']),
      4:(T3,'di es il la',['A4','F5','D5','C#5'],['F4','A4','Bb4','A4'],['A3','D4','G4','E4'],['D3','A3','E3','A2']),
      5:(T5,'qua re sur get',['D4','E4','F4','G4'],['A3','C#4','D4','E4'],['F3','A3','A3','C4'],['D3','A2','D3','C3']),
      6:(T5,'ex fa vil la',['A4','B4','C5','D5'],['F4','Ab4','A4','B4'],['C4','E4','E4','G4'],['F2','E3','A2','G2']),
      7:(T5,'ju di can dus',['Eb5','E5','F5','F#5'],['C5','C5','C5','Eb5'],['G4','G4','F4','A4'],['C3','Bb2','A2','C3']),
      8:(T5,'ho mo re us',['G5','Ab5','A5','C#5'],['D5','D5','D5','A4'],['G4','F4','F4','E4'],['B2','Bb2','A2','A2']),
      28:(T5,'re qui em em',['D5','C5','F#5','A5'],['A4','A4','C5','F#5'],['F4','F#4','A4','C5'],['D3','D3','D3','D3']),
      29:([(0,12)],'a',['D5'],['Bb4'],['G4'],['G2']),30:([(0,10)],'men',['D5'],['A4'],['F#4'],['D3'])}
    loud={3:.4,4:.42,5:.5,6:.66,7:.86,8:1.08,28:.42,29:.36,30:.26}
    for b,(T,w,*v) in score.items():
        w=w.split(); t0=L1+(b-1)*LB if b<9 else L2+(b-28)*EB; bl=LB if b<9 else EB
        for p,row in zip('SATB',v):
            for (s,d),sy,n in zip(T,w,row):
                nn=N(n); nn-=12 if p=='A' and nn>76 else 0; nn-=12 if p=='T' and nn>69 else 0
                P[p].append([t0+s/12*bl,t0+(s+d)/12*bl,nn,None if (b==28 and s==9) else sy,loud[b]*(1+.06*s/12)])
    return P
def score():
    P=lac(); T=dict(S=('soprano',8),A=('alto',9),T=('tenore',10),B=('basso',11))
    for p,(n,t) in T.items(): P[p]+=dies(n,t); P[p].sort()
    return P
VOICES=dict(S=['if_sara','af_heart','af_bella','ff_siwis'],A=['af_sarah','bf_emma','af_kore','if_sara'],T=['im_nicola','am_michael','am_puck','bm_george'],B=['am_fenrir','am_adam','bm_lewis','im_nicola'])
def phrases(ns):
    ph=[];last=None
    for i,(s,e,n,sy,l) in enumerate(ns):
        if sy is None: continue
        if last is None or s-last>.3 or len(ph[-1])>=14: ph.append([])
        ph[-1].append(i); last=e
    return ph
def analyse(P):
    import pyworld as pw,torch
    from kokoro import KPipeline
    pipe=KPipeline(lang_code='i',repo_id='hexgrad/Kokoro-82M'); lib={}
    for p in P:
        texts={tuple(P[p][i][3] for i in ph) for ph in phrases(P[p])}
        for v in VOICES[p]:
            pack=pipe.load_voice(v)
            for t in texts:
                ps='';pos=[]
                for j,sy in enumerate(t):
                    o,vo,c=IPA[sy]; ps+=('ˈ' if j%2==0 else ''); a=len(ps); ps+=o; b=len(ps); ps+=vo; d=len(ps); ps+=c; pos.append((a,b,d,len(ps))); ps+=' ' if j%2 else ''
                ps=ps.strip()+'.'
                r=pipe.model(ps,pack[len(ps)-1],.75,return_output=True); x=r.audio.numpy().astype(float)
                cum=np.concatenate([[0],np.cumsum(r.pred_dur.numpy())])*600/SR
                f0,tt=pw.harvest(x,SR,f0_floor=60,f0_ceil=500,frame_period=FP*1000); sp=pw.cheaptrick(x,f0,tt,SR); ap=pw.d4c(x,f0,tt,SR)
                lib[v,t]=(f0,sp,ap,[tuple(cum[k+1] for k in q) for q in pos])
    return lib
LIB=None
def sing(a):
    import pyworld as pw
    p,k,ns=a; rng=np.random.default_rng(1000*'SATB'.index(p)+k); v=VOICES[p][k%4]
    n=int(END/FP); F=np.zeros(n); src=[None]*n; bins=513
    SP=np.full((n,bins),1e-12); AP=np.ones((n,bins)); warp=1+rng.normal(0,.035); det=rng.normal(0,9); lag=rng.normal(0,.014); vr=rng.uniform(5,6.1); vd=rng.uniform(14,30); phv=rng.uniform(0,6)
    fr=np.clip(np.arange(bins)/warp,0,bins-1.001); lo=fr.astype(int); w=fr-lo
    for ph in phrases(ns):
        t=tuple(ns[i][3] for i in ph); f0,sp,ap,pos=LIB[v,t]
        en=sp.sum(1)+1e-16; ref=np.percentile(np.concatenate([en[int(b/FP):int(d/FP)+1] for _,b,d,_ in pos]),70)
        for j,i in enumerate(ph):
            s=ns[i][0]+lag+rng.normal(0,.007); q=i
            segs=[(ns[i][0],ns[i][1],ns[i][2])]
            while q+1<len(ns) and ns[q+1][3] is None: q+=1; segs.append(tuple(ns[q][:3]))
            e=ns[q][1]+lag; loud=ns[i][4]; o,vb,ve,ce=pos[j]
            nxt=ns[q+1][0]+lag if q+1<len(ns) else 1e9
            lead=min(vb-o,.11); cod=min(ce-ve,.10); nl=0
            if j+1<len(ph): nl=min(pos[j+1][1]-pos[j+1][0],.11)
            stop=min(e-.02,nxt-nl)-cod; stop=max(stop,s+.06)
            a0,a1=int((s-lead)/FP),int((stop+cod)/FP)
            vs,vee=vb+.22*(ve-vb),vb+.8*(ve-vb)
            # sing on the part of the vowel that sounds, not on a swallowed frame
            fa,fb=int(vb/FP),max(int(ve/FP),int(vb/FP)+1); good=[z for z in range(fa,min(fb+1,len(en))) if en[z]>ref*.05 and f0[z]>0]
            if good: vs,vee=max(vs,good[0]*FP),min(vee,good[-1]*FP); vs,vee=(vs,vee) if vee>vs else (good[len(good)//2]*FP,)*2
            for f in range(max(a0,0),min(a1,n)):
                T=f*FP
                if T<s: x=vb-(s-T); isv=False
                elif T<stop:
                    u=(T-s)/max(stop-s,.01); x=vb+(T-s) if T-s<.22*(ve-vb) else vs+(vee-vs)*u; isv=True
                else: x=ve+(T-stop)*(ce-ve)/max(cod,.001); isv=False
                xf=min(max(x/FP,0),len(f0)-1.001); xi=int(xf); fx=xf-xi; row=np.exp((1-fx)*np.log(sp[xi]+1e-16)+fx*np.log(sp[xi+1]+1e-16)); row=row[lo]*(1-w)+row[lo+1]*w
                lev=1/(row.sum()+1e-16) if isv else min(1/ref,1/(row.sum()+1e-16))*(.04 if f0[xi]==0 else 1)
                note=next((z for z in segs if T<z[1]+lag),segs[-1]); mn=note[2]; since=T-(note[0]+lag)
                glide=-.6*np.exp(-max(since,0)/.03) if since<.2 else 0
                hz=440*2**((mn-69+glide+(det+vd*min(1,max(0,since-.12)/.3)*np.sin(6.283*vr*T+phv)+rng.normal(0,2))/100)/12)
                F[f]=hz if isv or f0[xi]>0 else 0
                env=1+.5*np.exp(-max(T-s,0)/.12)*(loud>.9)
                if isv and T-s<.02: env*=.5+.5*(T-s)/.02
                if stop+cod-T<.03: env*=max(0,(stop+cod-T)/.03)
                # louder singing is brighter
                tilt=np.linspace(0,1,bins)**.5; row=row*np.exp((loud-.6)*3.2*tilt); SP[f]=row*lev*(loud*env)**2
                AP[f]=np.clip(ap[xi],.02+.1*np.linspace(0,1,bins),.3) if isv else ap[xi]
    y=pw.synthesize(F,np.ascontiguousarray(SP),np.ascontiguousarray(np.clip(AP,1e-3,1)),SR,FP*1000); return p,k,y.astype(np.float32)
if __name__=='__main__':
    P=score()
    if sys.argv[2]=='speak':
        q=sys.argv[3]; lib=analyse({q:P[q]}); pickle.dump(lib,open(D+f'lib_{q}.pkl','wb')); print(q,'analysed',len(lib)); sys.exit()
    LIB={}; [LIB.update(pickle.load(open(D+f'lib_{q}.pkl','rb'))) for q in 'SATB']
    import multiprocessing as mp
    with mp.get_context('fork').Pool(8) as pool: R=pool.map(sing,[(p,k,P[p]) for p in 'SATB' for k in range(11)],chunksize=1)
    for p in 'SATB':
        ys=[y for q,k,y in R if q==p]; m=min(map(len,ys)); np.save(D+f'stem_{p}.npy',np.stack([y[:m] for y in ys]))
        solo=ys[0]; sf.write(D+f'solo_{p}.wav',solo/np.abs(solo).max()*.8,SR)
    json.dump(P,open(D+'score.json','w'))
    # what mass.js needs, to move the mouths
    json.dump({p:[[round(n[0],2),round(n[1],2)] for n in P[p]] for p in P},open(D+'mouths.json','w'),separators=(',',':'))
