"""sync.py <sound of the video, 48 kHz mono wav> <mass.wav>: the offset between them at seven points. The video starts with 5 seconds of title."""
import sys,numpy as np,soundfile as sf
v,_=sf.read(sys.argv[1]); m=sf.read(sys.argv[2])[0].mean(1); R=48000
print('intro peak',np.abs(v[:int(4.9*R)]).max(),'peak',np.abs(v).max())
for t in (12,30,41.7,57,75,87,100):
    a=m[int(t*R):int((t+1)*R)]; o=int((t+5)*R)-2400; b=v[o:o+R+4800]
    n=1<<18; c=np.fft.irfft(np.fft.rfft(b,n)*np.conj(np.fft.rfft(a,n)))[:4801]; k=int(c.argmax()); x=b[k:k+R]
    print(t,'offset ms',round((k-2400)/48,2),'corr',round(float(np.corrcoef(x,a)[0,1]),3))
