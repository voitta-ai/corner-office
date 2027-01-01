"""pitch.py <folder>: cents from the score, for the first take of every part."""
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np, pyworld as pw, soundfile as sf
import chiaki, song


def check(k):
    y, sr = sf.read(f'{song.D}ch/{k}.wav')
    f0, t = pw.dio(y, sr, f0_floor=100, f0_ceil=900)
    f0 = pw.stonemask(y, f0, t, sr)
    first = 2 + song.early(k)
    ns, e = song.parts()[chiaki.TAKES[k][0]], []
    for s, en, n, sy, l in ns:
        w = (t > s + first + .4 * (en - s)) & (t < s + first + .85 * (en - s)) & (f0 > 0)
        if w.any():
            e.append(1200 * np.log2(np.median(f0[w]) / (440 * 2 ** ((n - 69) / 12))))
    e = np.abs(e)
    return f'{k}: heard {len(e)} of {len(ns)}, median {np.median(e):.1f} cents off, within 50: {(e < 50).sum()}'


if __name__ == '__main__':
    with ProcessPoolExecutor(5) as pool:
        for line in pool.map(check, ['solo', 'S1', 'A1', 'T1', 'B1']):
            print(line)
