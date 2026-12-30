# The orchestra, the church and the balance: mix.py <folder> writes mass.wav from the voices of choir.py. make.sh runs this.
import numpy as np,soundfile as sf,mido,subprocess,json,sys
from scipy.signal import fftconvolve,resample_poly,butter,sosfilt
D=sys.argv[1].rstrip('/')+'/'; R=48000
LB,DB,EB=5.2,1.5,5.6; L1=0.;D1=41.6;L2=93.1;END=113.9; DR=[(1,19),(57,68)]
def notes(track):
    at=0;o={};out=[]
    for x in track:
        at+=x.time
        if x.type=='note_on' and x.velocity:o.setdefault(x.note,[]).append(at)
        elif x.type in('note_on','note_off') and o.get(x.note): out.append((o[x.note].pop(0),at,x.note))
    return sorted(out)
ev=[]
def add(c,s,e,n,v): ev.extend([(int(s*1000),1,c,n,int(max(1,min(127,v)))),(int(max(e,s+.03)*1000),0,c,n,0)])
m=mido.MidiFile(D+'dies_irae.mid')
for i,c in zip([1,2,3,4,5,6,7,16],[0,1,2,3,4,5,6,7]):
    for s,e,n in notes(m.tracks[i]):
        off=0
        for a,b in DR:
            if (a-1)*1536<=s<b*1536:
                f=lambda x:D1+(x-(a-1)*1536+off)/1536*DB
                S,E_=f(s),f(min(e,b*1536)); n2=n+(12 if i==3 else 0); v={2:112,3:120,1:84,7:62}.get(c,100)
                if c in(4,5,6) and e-s>=384:
                    k=0;st=DB/16
                    while S+k*st<E_-.02: add(c,S+k*st,S+k*st+st*.95,n2,v+8 if k%4==0 else v-16); k+=1
                else: add(c,S,E_-.01,n2,v)
            off+=(b-a+1)*1536
# trombones double the choir, as churches of that time had them do
P=json.load(open(D+'score.json'))
for c,p in ((8,'A'),(10,'T'),(11,'B')):
    for s,e,n,sy,l in P[p]:
        if D1<=s<L2: add(c,s,e-.02,n,82)
        elif LB*4<=s<D1: add(c,s,e-.02,n,30+52*(l-.45))
# Lacrimosa from its notation
import xml.etree.ElementTree as ET
root=ET.parse(D+'lac.musicxml').getroot()
SEM={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
part=root.find('part'); div=1; start=0; ns=[]; T=480
for mi,meas in enumerate(part.findall('measure'),1):
    pos=0; last=0
    for el in meas:
        if el.tag=='attributes' and el.find('divisions') is not None: div=int(el.find('divisions').text)
        elif el.tag=='backup': pos-=int(el.find('duration').text)*T//div
        elif el.tag=='forward': pos+=int(el.find('duration').text)*T//div
        elif el.tag=='note' and el.find('grace') is None:
            d=int(el.find('duration').text)*T//div; s=last if el.find('chord') is not None else pos
            if el.find('chord') is None: last=pos; pos+=d
            p=el.find('pitch')
            if p is not None:
                n=SEM[p.find('step').text]+int(p.findtext('alter') or 0)+12*(int(p.find('octave').text)+1)
                tie={t.get('type') for t in el.findall('tie')}
                ns.append([start+s,start+s+d,n,int(el.findtext('staff') or 1),mi,tie])
    start+=6*T
# tied notes sound once
ns.sort(); live={}; out=[]
for s,e,n,st,mi,tie in ns:
    if 'stop' in tie and n in live and abs(live[n][1]-s)<5: live[n][1]=e
    else: out.append([s,e,n,st,mi]); live[n]=out[-1]
V={1:44,2:50,3:46,4:50,5:58,6:72,7:92,8:116,28:46,29:40,30:32}
for s,e,n,st,mi in out:
    if mi not in V: continue
    b=LB if mi<9 else EB; o=L1 if mi<9 else L2-27*EB; f=lambda x:o+x/2880*b
    add(9+3,f(s),f(e)-.01,n,V[mi]); 
    if st==2 and mi>=5: add(13,f(s),f(e)-.01,n-12 if n>=40 else n,V[mi]-6)
    if mi in(1,2): add(14,f(s),f(e)-.01,n,40)
# the drum rolls up to the day of wrath
t=6*LB+LB*.5
while t<D1-.05:
    x=(t-6.5*LB)/(1.5*LB); add(3,t,t+.08,45,14+52*x**1.6); t+=.075
ev.sort(key=lambda e:(e[0],e[1])); M=mido.MidiFile(ticks_per_beat=1000); T_=mido.MidiTrack(); M.tracks.append(T_); T_.append(mido.MetaMessage('set_tempo',tempo=1000000))
for c,p in {0:71,1:70,2:56,3:47,4:48,5:48,6:48,7:19,8:57,10:57,11:58,12:48,13:43,14:71}.items(): T_.append(mido.Message('program_change',channel=c,program=p))
for c,p in {4:35,5:50,6:80,2:95,3:70,8:60,10:75,11:85,0:60,1:75}.items(): T_.append(mido.Message('control_change',channel=c,control=10,value=p))
l=0
for at,on,c,n,v in ev: T_.append(mido.Message('note_on' if on else 'note_off',channel=c,note=n,velocity=v,time=at-l)); l=at
M.save(D+'orch.mid'); subprocess.run(['fluidsynth','-ni','-q','-g','0.35','-r','48000','-R','0','-C','0','-F',D+'orch.wav',D+'sf.sf3',D+'orch.mid'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
N=int(END*R)
def fit(x): r=np.zeros((N,2)); k=min(N,len(x)); r[:k]=x[:k]; return r
orch=fit(sf.read(D+'orch.wav')[0])
choir=np.zeros((N,2)); rng=np.random.default_rng(7); G=dict(S=1.32,A=1.24,T=1.1,B=1.25); C=dict(S=-.55,A=-.15,T=.2,B=.55)
for p in 'SATB':
    st=np.load(D+f'stem_{p}.npy'); ref=np.sqrt((st**2).mean())
    for k,y in enumerate(st):
        y=resample_poly(y/ref*.02*G[p],2,1)[:N]; a=(np.clip(C[p]+(k-5)*.07,-1,1)+1)*np.pi/4; d=int(rng.uniform(0,.018)*R)
        choir[d:len(y)+d if len(y)+d<N else N,0]+=(y*np.cos(a))[:N-d]; choir[d:len(y)+d if len(y)+d<N else N,1]+=(y*np.sin(a))[:N-d]
sos=butter(2,110,'hp',fs=R,output='sos'); choir=sosfilt(sos,choir,axis=0)
# less honk and hiss
choir-=.4*sosfilt(butter(1,[1100,2400],'bp',fs=R,output='sos'),choir,axis=0); choir=.35*choir+.65*sosfilt(butter(1,5200,'lp',fs=R,output='sos'),choir,axis=0)
# de-esser: what is above 3.2 kHz may not exceed a small share of the voice below it
from scipy.signal import sosfiltfilt
from scipy.ndimage import uniform_filter1d as smoothed, minimum_filter1d
low=sosfiltfilt(butter(4,3200,'lp',fs=R,output='sos'),choir,axis=0); high=choir-low
level=lambda x,sec: np.sqrt(smoothed((x**2).mean(1),int(sec*R))+1e-14)
body=np.maximum(level(low,.25),.02*np.sqrt((low**2).mean())); g=np.minimum(1,.07*body/level(high,.006))
g=smoothed(minimum_filter1d(g,int(.008*R)),int(.008*R)); print('de-esser: mean cut',round(float(20*np.log10(g).mean()),1),'dB, most',round(float(20*np.log10(g.min())),1),'dB')
choir=low+high*g[:,None]
# clearer words, below the hiss, and less boxy
choir=choir+.45*sosfiltfilt(butter(1,[1700,3000],'bp',fs=R,output='sos'),choir,axis=0)-.22*sosfiltfilt(butter(1,[240,480],'bp',fs=R,output='sos'),choir,axis=0)
# sampled voices sing the same notes on "ah" under the words
AH=mido.MidiFile(ticks_per_beat=1000); T2=mido.MidiTrack(); AH.tracks.append(T2); T2.append(mido.MetaMessage('set_tempo',tempo=1000000)); e2=[]
for c,p in enumerate('SATB'):
    T2.append(mido.Message('program_change',channel=c,program=52)); T2.append(mido.Message('control_change',channel=c,control=10,value=[25,50,78,102][c]))
    for s,e,n,sy,l in P[p]: v=int(min(124,(40+75*min(l,1))*(1.1 if c<2 else 1))); e2+=[(int(s*1000),1,c,n,v),(int(max(e-.03,s+.05)*1000),0,c,n,0)]
e2.sort(key=lambda e:(e[0],e[1])); l=0
for at,on,c,n,v in e2: T2.append(mido.Message('note_on' if on else 'note_off',channel=c,note=n,velocity=v,time=at-l)); l=at
AH.save(D+'ah.mid'); subprocess.run(['fluidsynth','-ni','-q','-g','0.4','-r','48000','-R','0','-C','0','-F',D+'ah.wav',D+'sf.sf3',D+'ah.mid'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
ah=fit(sf.read(D+'ah.wav')[0])
t=np.arange(int(4*R))/R; ir=rng.normal(size=(len(t),2))*np.exp(-t*6.9/3.1)[:,None]; ir=sosfilt(butter(1,3600,'lp',fs=R,output='sos'),ir,axis=0); ir[:int(.022*R)]=0; ir/=np.sqrt((ir**2).sum(0))
wet=lambda x:np.stack([fftconvolve(x[:,i],ir[:,i])[:N] for i in(0,1)],1)
rms=lambda x,a,b:np.sqrt((x[int(a*R):int(b*R)]**2).mean())
orch*=1/rms(orch,D1,D1+28)*.10; choir*=1/rms(choir,D1,D1+28)*.155
ah*=1/rms(ah,D1,D1+28)*.115; choir=choir+ah; orch=orch+.7*sosfilt(butter(2,170,'lp',fs=R,output='sos'),orch,axis=0)
mix=choir*.72+wet(choir)*.55+orch*.85+wet(orch)*.35
sf.write(D+'choir_dry.wav',choir/np.abs(choir).max()*.9,R)
# The faders: the sampled strings are far too soft when they play softly
want=[(0,10.4,-31),(10.4,20.8,-29.5),(20.8,31.2,-26),(31.2,36.4,-22.5),(36.4,41.2,-21.5),(41.6,56,-16),(56,70,-16),(70,82,-17),(82,88,-17),(93.1,98.6,-28),(98.6,104.3,-29),(104.3,108.6,-33)]
g=[]
for a_,b_,db in want: g.append(((a_+b_)/2,db-20*np.log10(rms(mix,a_,b_))))
gt=[0]+[x for x,_ in g]+[END]; gv=[g[0][1]]+[y for _,y in g]+[g[-1][1]]
print('fader dB',[round(float(v),1) for v in gv]); mix=mix*(10**(np.interp(np.arange(N)/R,gt,gv)/20))[:,None]
# a breath before the day of wrath
n0,n1=int(41.28*R),int(41.57*R); mix[n0:n1]*=np.linspace(1,.12,n1-n0)[:,None]
peak=np.abs(mix).max(); mix=np.tanh(mix/peak*1.4)/np.tanh(1.4)*.92
sf.write(D+'mass.wav',mix,R); [print(n,round(20*np.log10(rms(mix,a,b)),1),'dB') for n,a,b in(('bars 1-2',0,10.4),('3-4',10.4,20.8),('5-6',20.8,31.2),('7',31.2,36.4),('8',36.4,41.5),('Dies 1-8',41.6,53.6),('Dies end',72,86),("gap",90,93),("Amen",98.6,104))]
