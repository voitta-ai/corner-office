"""guide.py <folder of make.sh>: dies_guide.wav and lac_guide.wav, the notes on instruments only, since Lyria takes no voices as input."""
import mido,subprocess,sys,xml.etree.ElementTree as ET
D=sys.argv[1].rstrip('/')+'/'
FF=['fluidsynth','-ni','-q','-g','0.42','-r','48000','-R','1','-C','0']
def synth(events,name,bpm,tpb=384,programs={}):
    m=mido.MidiFile(ticks_per_beat=tpb); t=mido.MidiTrack(); m.tracks.append(t)
    t.append(mido.MetaMessage('set_tempo',tempo=mido.bpm2tempo(bpm)))
    for ch,p in programs.items(): t.append(mido.Message('program_change',channel=ch,program=p))
    last=0
    for at,on,ch,n,v in sorted(events,key=lambda e:(e[0],e[1])):
        t.append(mido.Message('note_on' if on else 'note_off',channel=ch,note=n,velocity=v if on else 0,time=at-last)); last=at
    m.save(D+name+'.mid'); subprocess.run(FF+['-F',D+name+'.wav',D+'sf.sf3',D+name+'.mid'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
def notes(track):
    at=0;open_={};out=[]
    for x in track:
        at+=x.time
        if x.type=='note_on' and x.velocity: open_.setdefault(x.note,[]).append((at,x.velocity))
        elif x.type in('note_off','note_on') and open_.get(x.note): s,v=open_[x.note].pop(0); out.append((s,at,x.note,v))
    return out
BAR=1536
RANGES=[(1,19),(57,68)]
def cut(ns):
    out=[];off=0
    for a,b in RANGES:
        lo,hi=(a-1)*BAR,b*BAR
        out+=[(max(s,lo)-lo+off,min(e,hi)-lo+off,n,v) for s,e,n,v in ns if s<hi and e>lo and s>=lo-10]; off+=hi-lo
    return out
def dies(name,choir_program,with_orch=True,gain=1):
    m=mido.MidiFile(D+'dies_irae.mid'); ev=[]
    prog={0:71,1:70,2:56,3:47,4:48,5:48,6:48,7:choir_program,8:choir_program,10:choir_program,11:choir_program,12:19}
    for i,ch in zip([1,2,3,4,5,6,7,8,9,10,11,16],[0,1,2,3,4,5,6,7,8,10,11,12]):
        isC=ch in(7,8,10,11)
        if not isC and not with_orch: continue
        for s,e,n,v in cut(notes(m.tracks[i])):
            n+=12 if i==3 else 0
            vel=118 if isC else {3:112,2:88,12:60}.get(ch,96)
            # written tremolos, which the MIDI file holds
            if ch in(4,5,6) and e-s>=384 :
                k=s
                while k<e-20: ev+=[(k,1,ch,n,vel if (k-s)%384==0 else vel-18),(min(k+88,e),0,ch,n,0)]; k+=96
            else: ev+=[(s,1,ch,n,min(127,vel)),(max(s+10,e-12),0,ch,n,0)]
    synth(ev,name,160,programs=prog)
dies('dies_guide',57); dies('dies_aah',52,False)
root=ET.parse(D+'lac.musicxml').getroot(); print([ (p.get('id'),len(p.findall('measure'))) for p in root.findall('part')])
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
B=6*T; R=[(1,8),(28,30)]; ev=[]; off=0
for a,b in R:
    for s,e,n,st,mi in out:
        if a<=mi<=b:
            s2,e2=s-(a-1)*B+off,e-(a-1)*B+off
            loud={5:74,6:86,7:102,8:122}.get(mi,64)
            ev+=[(s2,1,0,n,loud),(max(s2+20,e2-10),0,0,n,0)]
            tops=[x[2] for x in out if x[0]==s and x[3]==1]
            if mi>=3 and e-s>=T/2:
                for c,p in ((1,60),(2,19)): ev+=[(s2,1,c,n,max(30,loud-(0 if n==max(tops or[0]) else 22))),(max(s2+20,e2-10),0,c,n,0)]
            if mi in(7,8) and st==2: ev+=[(s2,1,3,n-12,loud),(e2-10,0,3,n-12,0)]
    off+=(b-a+1)*B
synth(ev,'lac_guide',6/5.2*60,tpb=T,programs={0:48,1:60,2:19,3:43})
