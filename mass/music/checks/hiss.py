"""hiss.py <wav...>: how much is above 4 kHz in each sung part, on average and in the loudest moments. Give it two mixes to compare."""
import sys,numpy as np,soundfile as sf
from scipy.signal import butter,sosfilt
for f in sys.argv[1:]:
    x,R=sf.read(f); x=x.mean(1); hi=sosfilt(butter(4,4000,'hp',fs=R,output='sos'),x)
    o=[]
    for a,b in((10.4,41),(41.6,88),(93.1,106)):
        h,y=hi[int(a*R):int(b*R)],x[int(a*R):int(b*R)]; n=int(.02*R); fr=np.sqrt((h[:len(h)//n*n].reshape(-1,n)**2).mean(1)); o.append((round(float(20*np.log10(np.sqrt((h**2).mean()/(y**2).mean()))),1),round(float(20*np.log10(np.percentile(fr,99)/np.sqrt((y**2).mean()))),1)))
    print(f,'above 4 kHz vs whole, (average, loudest 1%) dB: lacrimosa/dies/amen',o)
