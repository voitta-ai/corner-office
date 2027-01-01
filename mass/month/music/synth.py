"""The synths, the drums and the balance: synth.py <folder> band|mix"""
import json, os, subprocess, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt, sosfiltfilt
from scipy.ndimage import minimum_filter1d, uniform_filter1d
import song
from song import T, N, START, END, NAMES, SONG
D, R = song.D, 48000; LEN = int(END * R); rng = np.random.default_rng(5)
filt = lambda x, f, kind, order=2: sosfilt(butter(order, f, kind, fs=R, output='sos'), x, axis=0)
rms = lambda x, a, b: np.sqrt((x[int(a * R):int(b * R)] ** 2).mean())
hz = lambda n: 440 * 2 ** ((n - 69) / 12)

# chords: bass, then the notes of the arpeggio; one for the bar or two for its halves
CHORDS = SONG['chords']; CH = dict(CHORDS['bars'])
for part, name in (('v1', 'verse'), ('v2', 'verse'), ('r1', 'refrain'), ('r2', 'refrain'), ('r3', 'refrain')):
    for i, c in enumerate(CHORDS[name], 1):
        if f'{part}.{i}' in START: CH[f'{part}.{i}'] = c
CH['r1.8'] = CH['r1.8'][:2]
def halves(bar):
    c, u = CH[bar], START[bar][2]
    return [(0, u, *c)] if len(c) == 2 else [(0, u // 2, *c[:2]), (u // 2, u // 2, *c[2:])]

def table(f, cut, odd=False, size=2048):
    """one turn of a saw or a square, already through the filter, so that nothing folds back"""
    h = np.arange(1, max(2, int(min(18000, cut * 5) / f)) + 1); a = 1 / h / np.sqrt(1 + (h * f / cut) ** 4); a = a * (h % 2 if odd else 1)
    s = np.zeros(size // 2 + 1, complex); h = h[h < size // 2]; s[h] = -1j * a[:len(h)]; return np.fft.irfft(s, size) * size / 2
def tone(f, sec, cut, odd=False, cents=0., drift=0., bright=None, fall=.12):
    n = int(sec * R); t = np.arange(n) / R; ph = np.cumsum(f * 2 ** ((cents + drift * np.sin(2 * np.pi * (.17 + rng.random() * .3) * t + rng.random() * 6)) / 1200)) / R + rng.random()
    x = ph % 1 * 2048; i = x.astype(int); w = x - i; rd = lambda tb: tb[i] * (1 - w) + tb[(i + 1) % 2048] * w
    y = rd(table(f, cut, odd))
    if bright: e = np.exp(-t / fall); y = y * (1 - e) + rd(table(f, bright, odd)) * e
    return y
def env(n, a, r, hold=None, decay=None):
    t = np.arange(n) / R; e = np.minimum(1, t / a)
    if decay: e = e * np.exp(-np.maximum(0, t - a) / decay)
    return e * np.clip((n / R - t) / r, 0, 1)
def put(bus, y, at, gain, pan=0.):
    i = int(at * R); y = y[:max(0, LEN - i)]; a = (pan + 1) * np.pi / 4
    bus[i:i + len(y), 0] += y * gain * np.cos(a); bus[i:i + len(y), 1] += y * gain * np.sin(a)

def band():
    new = lambda: np.zeros((LEN, 2)); pad, arp, bass, lead, drum, bell = (new() for _ in range(6))
    big = lambda b: b[:2] in ('r1', 'r2', 'r3')
    for bar in NAMES:
        s, u, units = START[bar]
        for a, l, root, notes in halves(bar):
            ns = [N(x) for x in notes.split()]; t0, t1 = T(bar, a), T(bar, a + l)
            cut = {'v1': 700, 'v2': 950, 'r1': 1500, 'r2': 1800, 'r3': 2300}.get(bar[:2], 850)
            for n in ns:
                for c, p in ((-9, -.7), (8, .7), (1, 0)): y = tone(hz(n), t1 - t0 + .35, cut, cents=c, drift=5); put(pad, y * env(len(y), .18, .35), t0, .05, p)
            # the arpeggio of the score, on a plucked synth
            if bar not in ('hold', 'm1', 'm2', 'm3', 'c3'):
                order = [0, 1, 2, 3, 2, 1, 2, 1] if not big(bar) else [3, 2, 1, 2, 3, 1, 2, 1]
                for j in range(l if u < .17 else 0):
                    if a + j == 0 and not big(bar): continue
                    n = ns[order[j % 8]] + 12; y = tone(hz(n), .34, 900, True, bright=5200, fall=.05); put(arp, y * env(len(y), .002, .03, decay=.13), T(bar, a + j), .085 if j % 4 else .11, .45 * (-1) ** j)
            elif bar != 'c3' or a == 0:
                for j, n in enumerate(ns): y = tone(hz(n + 12), 2.6, 900, True, bright=4200, fall=.3); put(arp, y * env(len(y), .003, .4, decay=.9), t0 + .05 * j, .12, -.4 + .27 * j)
            r = N(root) + 12 * (N(root) < 28)
            if big(bar) or bar[:2] == 'v2':
                for j in range(0, l, 2):
                    up = 12 if big(bar) and j % 8 == 6 else 0; y = tone(hz(r + up), 2 * u, 420, bright=1500, fall=.07); put(bass, y * env(len(y), .004, .03, decay=.5), T(bar, a + j), .32)
                    put(bass, np.sin(2 * np.pi * hz(r) * np.arange(int(2 * u * R)) / R) * env(int(2 * u * R), .004, .03), T(bar, a + j), .18)
            else:
                y = tone(hz(r), t1 - t0, 300); put(bass, y * env(len(y), .03, .2), t0, .26); put(bass, np.sin(2 * np.pi * hz(r) * np.arange(len(y)) / R) * env(len(y), .03, .2), t0, .16)
        # drums: a machine with a gated snare
        kick = lambda at, g: (lambda t: put(drum, np.sin(2 * np.pi * (46 * t + 5.5 * (1 - np.exp(-t / .03)))) * np.exp(-t / .16) * np.minimum(1, t / .002), at, g))(np.arange(int(.45 * R)) / R)
        def snare(at, g):
            t = np.arange(int(.3 * R)) / R; x = filt(rng.normal(size=(len(t), 2)), [500, 6500], 'bp') * (np.exp(-t / .05) + .45 * (t < .21))[:, None] + (.5 * np.sin(2 * np.pi * 186 * t) * np.exp(-t / .07))[:, None]
            i = int(at * R); x = x[:LEN - i]; drum[i:i + len(x)] += x * g
        def hat(at, g): x = filt(rng.normal(size=int(.07 * R)), 7000, 'hp') * np.exp(-np.arange(int(.07 * R)) / R / .018); put(drum, x, at, g, .25)
        if big(bar) and not (bar == 'r3.6'):
            for p in range(0, units, 4): (kick(T(bar, p), .8) if p % 8 == 0 else snare(T(bar, p), .33))
            if units == 16: kick(T(bar, 10), .55)
            for p in range(0, units, 2): hat(T(bar, p), .10 if p % 4 else .06)
        elif bar == 'r3.6': kick(T(bar, 0), .8); snare(T(bar, 4), .33); kick(T(bar, 8), .9); snare(T(bar, 12), .45)
        elif bar[:2] == 'v2':
            kick(T(bar, 0), .55); snare(T(bar, 8), .15) if bar > 'v2.4' else None
            for p in range(2, 16, 4): hat(T(bar, p), .05)
        if bar in ('v1.8', 'v2.8', 'r2.8'):
            for p, g in ((8, .3), (10, .34), (12, .4), (13, .4), (14, .5), (15, .55)):
                t = np.arange(int(.35 * R)) / R; f = 190 - 14 * (p - 8); put(drum, np.sin(2 * np.pi * (f * t + 2 * (1 - np.exp(-t / .03)))) * np.exp(-t / .13), T(bar, p), g if bar != 'v1.8' else g * .7, (p - 11.5) / 5)
        if bar in ('r1.1', 'r2.1', 'r3.1', 'r3.6'):
            t = np.arange(int(2.6 * R)) / R; x = filt(rng.normal(size=(len(t), 2)), 3000, 'hp') * np.exp(-t / .55)[:, None]; i = int(START[bar][0] * R); drum[i:i + len(x)] += x[:LEN - i] * .13
    # the lead: the tune of the vocalise, and an answer in the refrains
    def sing(at, end, n, g, slide=None):
        t = np.arange(int((end - at + .08) * R)) / R; f = hz(n) * 2 ** ((14 * np.sin(2 * np.pi * 5.2 * t) * np.clip((t - .15) / .3, 0, 1) - 70 * np.exp(-t / .025)) / 1200); ph = np.cumsum(f) / R
        put(lead, (np.sin(2 * np.pi * ph) + .35 * np.sin(4 * np.pi * ph) + .16 * np.sin(6 * np.pi * ph)) * env(len(t), .04, .09), at, g, .1)
    for ph in SONG['vocalise']:
        for b, s, l, n in ph: sing(T(f'voc{b}', s), T(f'voc{b}', s + l), N(n) + 12, .15)
    for r, g in (('r2', .1), ('r3', .13)):
        for b, s, l, n in SONG['answers']: sing(T(f'{r}.{b}', s), T(f'{r}.{b}', s + l), N(n), g)
    # twelve strokes would be too many: midnight gets a bell on each beat of the held bar
    def ding(at, n, g):
        t = np.arange(int(5 * R)) / R; put(bell, sum(a * np.sin(2 * np.pi * hz(n) * k * t) * np.exp(-t / d) for k, a, d in ((.5, .5, 2.2), (1, 1, 1.5), (1.19, .45, 1.1), (1.5, .3, .9), (2, .5, .7), (2.74, .25, .4), (3.76, .14, .25))) * np.minimum(1, t / .003), at, g)
    bells = SONG['bells']
    for p in (0, 4, 8): ding(T('hold', p), N(bells[0]), .16)
    for j, n in enumerate(bells): ding(T('c0', 4 * j), N(n), .07); ding(T('c2', 4 * j), N(n) + 12, .045)
    ding(T('c3', 0), N(bells[0]), .11)
    # tape echo on the pluck, chorus on the pad
    d = int(3 * song.BAR / 16 * R); echo = arp.copy()
    for k in (1, 2, 3): e = np.zeros_like(arp); e[d * k:] = filt(arp[:-d * k][:, ::-1] if k % 2 else arp[:-d * k], 2600, 'lp', 1) * .42 ** k; echo += e
    t = np.arange(LEN) / R
    ch = np.stack([np.interp(t - .012 - .004 * np.sin(2 * np.pi * .45 * t + q), t, pad[:, i]) for i, q in ((0, 0), (1, 1.6))], 1)
    np.savez(D + 'band.npz', pad=(pad + .7 * ch).astype('f4'), arp=echo.astype('f4'), bass=bass.astype('f4'), lead=lead.astype('f4'), drum=drum.astype('f4'), bell=bell.astype('f4'))

def aah(P):
    """sampled voices under the words, as in the mass"""
    import mido
    M = mido.MidiFile(ticks_per_beat=1000); tr = mido.MidiTrack(); M.tracks.append(tr); tr.append(mido.MetaMessage('set_tempo', tempo=1000000)); ev = []
    for c, p in enumerate('SATB'):
        tr.append(mido.Message('program_change', channel=c, program=52)); tr.append(mido.Message('control_change', channel=c, control=10, value=[30, 55, 75, 95][c]))
        for s, e, n, sy, l in P[p]: v = int(min(120, 40 + 70 * l)); ev += [(int(s * 1000), 1, c, n, v), (int(max(e - .02, s + .05) * 1000), 0, c, n, 0)]
    # held chords of the choir under the second verse and the vocalise
    for bar in [f'voc{i}' for i in range(5, 9)] + [f'v2.{i}' for i in range(1, 9)] + ['m1', 'm2', 'm3', 'c0', 'c1', 'c2', 'c3']:
        for a, l, root, notes in halves(bar):
            for n in notes.split()[:3]: ev += [(int(T(bar, a) * 1000), 1, 4, N(n) + 12, 46), (int(T(bar, a + l) * 1000) - 15, 0, 4, N(n) + 12, 0)]
    tr.append(mido.Message('program_change', channel=4, program=52)); ev.sort(key=lambda e: (e[0], e[1])); last = 0
    for at, on, c, n, v in ev: tr.append(mido.Message('note_on' if on else 'note_off', channel=c, note=n, velocity=v, time=at - last)); last = at
    M.save(D + 'ah.mid'); subprocess.run(['fluidsynth', '-ni', '-q', '-g', '0.4', '-r', '48000', '-R', '0', '-C', '0', '-F', D + 'ah.wav', D + 'sf.sf3', D + 'ah.mid'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    x = sf.read(D + 'ah.wav')[0]; y = np.zeros((LEN, 2)); k = min(LEN, len(x)); y[:k] = x[:k]; return y

def takes():
    """the singers of chiaki.py, levelled note by note, doubled a little and spread out"""
    import chiaki
    parts = song.parts(); choir, solo = np.zeros((LEN, 2)), np.zeros((LEN, 2)); t = np.arange(LEN) / R
    PAN = dict(solo=-.05, verse2=.3, verse3=-.35, voc1=-.3, voc2=.3, S1=-.55, S2=-.2, S3=-.75, S4=0, A1=.15, A2=.4, A3=-.1, T1=.6, T2=.3, T3=.8, B1=.5, B2=-.5)
    G = dict(S=1.2, A=.85, T=.8, B=.9, voc=.8)
    for name, pan in PAN.items():
        y, sr = sf.read(D + f'ch/{name}.wav'); y = resample_poly(y, 160, 147)[int(round((2 + song.early(name)) * R)):][:LEN]; y[:R // 100] *= np.linspace(0, 1, R // 100); y = np.pad(y, (0, LEN - len(y))); ns = parts[chiaki.TAKES[name][0]]
        y *= np.clip((t - ns[0][0] + .06) / .04, 0, 1)  # nothing from the part that was cut
        lev = np.array([np.sqrt((y[int(a * R):int(b * R)] ** 2).mean()) / l + 1e-6 for a, b, n, sy, l in ns]); db = 20 * np.log10(lev / np.median(lev)); g = np.clip(np.clip(db, -3, 3) - db, -12, 9)
        print(name, 'note levels 5/95 dB', np.round(np.percentile(db, [5, 95]), 1), 'silent notes', int((db < -25).sum()))
        y = y * 10 ** (np.interp(t, [x for n in ns for x in (n[0], max(n[1] - .02, n[0] + .01))], np.repeat(g, 2)) / 20) / np.median(lev) * .05
        put_ = lambda bus, z, p, k: bus.__iadd__(np.stack([z * np.cos((p + 1) * np.pi / 4), z * np.sin((p + 1) * np.pi / 4)], 1) * k)
        if name in ('solo', 'verse2', 'verse3'):
            if name == 'verse2': y = y * np.clip((t - START['i2'][0]) / .1, 0, 1) * .75
            if name == 'verse3': y = y * np.clip((t - T('v2.4', 13)) / .1, 0, 1) * .6
            put_(solo, y, pan, 1)
        else:
            k = G[chiaki.TAKES[name][0]]; put_(choir, y, pan, k)
            # two more of each, wandering a few cents and milliseconds
            for j in (1, 2): w = .012 * j + .0035 * np.sin(2 * np.pi * (.21 + .09 * rng.random()) * t + 6 * rng.random()); put_(choir, np.interp(t - w, t, y), np.clip(pan + (-1) ** j * .3, -1, 1), k * .38)
    return choir, solo

def mix():
    P, *_ = song.lines(); r2 = T('r2.1', 0)
    choir, solo = takes()
    def clean(x, air):
        x = filt(x, 120, 'hp'); x = x + air * filt(x, [2200, 4600], 'bp', 1) - .2 * filt(x, [230, 420], 'bp', 1); low = sosfiltfilt(butter(4, 3200, 'lp', fs=R, output='sos'), x, axis=0); high = x - low
        lev = lambda y, s: np.sqrt(np.maximum(0, uniform_filter1d((y ** 2).mean(1), int(s * R))) + 1e-14); body = np.maximum(lev(low, .25), .02 * np.sqrt((low ** 2).mean()))
        g = np.minimum(1, .09 * body / lev(high, .006)); g = uniform_filter1d(minimum_filter1d(g, int(.008 * R)), int(.008 * R)); return low + high * g[:, None]
    choir, solo = clean(choir, -.45), clean(solo, .3); ah = aah(P); b = np.load(D + 'band.npz')
    t = np.arange(int(3 * R)) / R; ir = rng.normal(size=(len(t), 2)) * np.exp(-t * 6.9 / 2.4)[:, None]; ir = filt(filt(ir, 4200, 'lp', 1), 350, 'hp'); ir[:int(.025 * R)] = 0; ir /= np.sqrt((ir ** 2).sum(0))
    wet = lambda x: np.stack([fftconvolve(x[:, i], ir[:, i])[:LEN] for i in (0, 1)], 1)
    norm = lambda x, a, b_, to: x * (to / rms(x, a, b_))
    e = r2 + 16; choir = norm(choir, r2, e, .1) + norm(ah, r2, e, .035); solo = norm(solo, T('v1.1', 0), T('v1.8', 8), .07)
    pad, arp, bass, lead, drum, bell = (b[k].astype(float) for k in ('pad', 'arp', 'bass', 'lead', 'drum', 'bell'))
    pad = norm(pad, r2, e, .032); pad = pad - .4 * filt(pad, [300, 1200], 'bp', 1); arp = norm(arp, r2, e, .021); bass = norm(bass, r2, e, .1); drum = filt(norm(drum, r2, e, .105), 9000, "lp", 1); lead = lead * .19
    quiet = np.ones(LEN)
    for v in ('v1', 'v2'): quiet[int(START[v + '.1'][0] * R):int(START[('r1' if v == 'v1' else 'r2') + '.1'][0] * R)] = 1.5
    pad = pad * uniform_filter1d(quiet, R // 2)[:, None]
    # the kick makes room for itself
    beat = np.sqrt(np.maximum(0, uniform_filter1d((filt(drum, 120, 'lp') ** 2).mean(1), int(.03 * R)))); duck = 1 - .35 * np.clip(beat / (np.percentile(beat, 99.5) + 1e-9), 0, 1); pad *= duck[:, None]; bass *= duck[:, None]
    band_ = pad + arp + bass + drum + lead + bell * .8
    def ratio(tag):
        v = choir + solo; print(tag, 'voices over band, dB (all / 300-3400 Hz):', {k: tuple(round(20 * np.log10(rms(f(v), START[k][0], z) / rms(f(band_), START[k][0], z)), 1) for f in (lambda q: q, lambda q: filt(q, [300, 3400], 'bp'))) for k, z in (('v1.1', T('v1.8', 8)), ('r1.1', T('r1.8', 7)), ('v2.1', T('v2.8', 8)), ('r2.1', T('r2.8', 7)), ('r3.1', T('r3.6', 15)), ('m1', START['c0'][0]))})
    ratio('before')
    # the voices come first: louder, and the middle of the band steps back while they sing
    choir = choir * 10 ** (4 / 20); solo = solo * 10 ** (5.5 / 20)
    on = np.sqrt(np.maximum(0, uniform_filter1d(((choir + solo) ** 2).mean(1), int(.25 * R)))); on = np.clip(on / (.5 * np.sqrt(((choir + solo) ** 2).mean())), 0, 1)
    band_ = band_ - (.5 * on)[:, None] * filt(band_, [350, 3400], 'bp', 1)
    ratio('after')
    x = choir + .55 * wet(choir) + solo + .5 * wet(solo) + band_ + .25 * wet(pad + arp * 1.4 + lead * 1.6 + bell * 1.2) + .1 * wet(drum)
    want = {'in': -25, 'voc5': -22.5, 'v1.1': -21, 'r1.1': -17, 'i1': -20.5, 'v2.1': -19, 'r2.1': -16.2, 'r3.1': -15.4, 'hold': -17, 'm1': -22, 'c0': -22, 'c2': -25}
    ks = list(want); xs, ys = [], []
    for i, k in enumerate(ks):
        a = START[k][0]; z = START[ks[i + 1]][0] if i + 1 < len(ks) else END - 3; g = want[k] - 20 * np.log10(rms(x, a, z)); xs += [a + .15, z - .15]; ys += [g, g]
    print('fader dB', [round(float(v), 1) for v in ys[::2]]); x *= (10 ** (np.interp(np.arange(LEN) / R, xs, ys) / 20))[:, None]
    # an old tape: a slow wow, soft peaks, less air
    tt = np.arange(LEN) / R; w = tt + .0009 * np.sin(2 * np.pi * .55 * tt) + .00012 * np.sin(2 * np.pi * 6.3 * tt); x = np.stack([np.interp(w, tt, x[:, i]) for i in (0, 1)], 1); x = filt(x, 13000, 'lp', 1)
    x = np.tanh(x * 1.25) / 1.25; x *= .92 / np.abs(x).max(); x[-int(2 * R):] *= np.linspace(1, 0, int(2 * R))[:, None] ** 1.5
    sf.write(D + 'song.wav', x, R); v = choir + solo; sf.write(D + 'choir_dry.wav', v / np.abs(v).max() * .9, R)
    for k in ks: print(k, round(START[k][0], 1), round(20 * np.log10(rms(x, START[k][0], START[k][0] + 3.3)), 1), 'dB')
if __name__ == '__main__': dict(band=band, mix=mix)[sys.argv[2]]()
