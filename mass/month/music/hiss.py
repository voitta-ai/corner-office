"""hiss.py <folder>: level, clipping and hiss of each section of song.wav."""
import json, sys, numpy as np, soundfile as sf
D = sys.argv[1].rstrip('/') + '/'; S = json.load(open(D + 'score.json'))
from scipy.signal import butter, sosfilt
x, R = sf.read(D + 'song.wav'); print('peak', round(float(np.abs(x).max()), 3), 'nan', int(np.isnan(x).sum())); c, _ = sf.read(D + 'choir_dry.wav'); B = {k: v[0] for k, v in S['start'].items()}
for name, a, b in (('vocalise', B['voc5'], B['v1.1']), ('verse 1', B['v1.1'], B['r1.1']), ('refrain 1', B['r1.1'], B['i1']), ('verse 2', B['v2.1'], B['r2.1']), ('refrain 2', B['r2.1'], B['r3.1']), ('refrain 3', B['r3.1'], B['hold']), ('end', B['m1'], B['c1'])):
    out = []
    for z in (x, c):
        m = z[int(a * R):int(b * R)].mean(1); h = sosfilt(butter(4, 4000, 'hp', fs=R, output='sos'), m); n = int(.02 * R); fr = np.sqrt((h[:len(h) // n * n].reshape(-1, n) ** 2).mean(1)); q = np.sqrt((m ** 2).mean()); out += [round(float(20 * np.log10(q)), 1), round(float(20 * np.log10(np.percentile(fr, 99) / q)), 1)]
    print(f'{name:10} mix level {out[0]} hiss {out[1]} | choir alone hiss {out[3]}')
