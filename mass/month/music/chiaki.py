"""CHiAKi sings the score. chiaki.py <folder> <take>|all: a take is one singer on one part, written to ch/<take>.wav (dry, 44.1 kHz, song starts at 2 s)."""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import song
APP = os.path.abspath(os.environ.get('CHIAKI', '/Applications/OpenUtau-Chiaki.app')) + '/Contents/MacOS'; D = os.path.abspath(song.D)
CLI = APP + '/OpenUtau.Cli'; VOICE = APP + '/Singers/Chiaki'
SYM = {'tʃ': 'ch', 'dʒ': 'dj', 'ɡ': 'g', 'ɛ': 'e', 'ɔ': 'o'}
def phones(s):
    on, v, co = song.ipa(s); out = []; x = on + v + ('' if s == 'au' else co); i = 0
    while i < len(x):
        k = x[i:i + 2] if x[i:i + 2] in SYM else x[i]; out.append(SYM.get(k, k)); i += len(k)
    return ' '.join(out + (['u_'] if s == 'au' else []))
# take: part, gender (below 0 a younger voice, above 0 a boy), seed, tension
TAKES = {'solo': ('solo', -25, 1, -10), 'verse2': ('verse', 35, 2, -25), 'verse3': ('verse', -60, 3, -30), 'voc1': ('voc', -40, 4, -40), 'voc2': ('voc', 30, 5, -40),
         'S1': ('S', -30, 11, 15), 'S2': ('S', 20, 12, 10), 'S3': ('S', -70, 13, 10), 'S4': ('S', 45, 14, 20), 'A1': ('A', -20, 21, 5), 'A2': ('A', 40, 22, 10), 'A3': ('A', -60, 23, 5),
         'T1': ('T', 0, 31, 5), 'T2': ('T', 50, 32, 5), 'T3': ('T', -45, 33, 5), 'B1': ('B', 70, 41, 10), 'B2': ('B', 100, 42, 10)}
tick = lambda s: 1920 + round(s * 960)
def run(name, only=None):
    part, genc, seed, tenc = TAKES[name]; ns = song.parts()[part]
    if only: ns = [n for n in ns if only[0] <= n[0] < only[1]]
    notes = [dict(lyric='+' if sy is None else f'{sy}[{phones(sy)}]', tone=n, position=tick(s), duration=max(20, tick(e) - tick(s))) for s, e, n, sy, l in ns]
    for a, b in zip(notes, notes[1:]): a['duration'] = min(a['duration'], b['position'] - a['position']) if b['lyric'] != '+' else b['position'] - a['position']
    os.makedirs(f'{D}/ch', exist_ok=True); base = f'{D}/ch/{name}'; json.dump(dict(name=name, bpm=120, singer=VOICE, phonemizer='DiffSingerLatin.DiffSingerLatinPhonemizer', notes=notes, curves=dict(genc=genc, tenc=tenc)), open(base + '.json', 'w'))
    home = f'{D}/ch/home-{name}'; os.makedirs(home, exist_ok=True)
    # no network, nothing of the user's files, writes only here and in the temporary folder
    prof = f'(version 1)(allow default)(deny network*)(deny file-read-data (subpath "/Users"))(allow file-read-data (literal "/Users") (literal "{os.path.expanduser("~")}") (subpath "{D}/ch") (subpath "{os.path.dirname(os.path.dirname(os.path.dirname(APP)))}"))(deny file-write* (subpath "/Users"))(allow file-write* (subpath "{D}/ch"))'
    env = dict(PATH='/usr/bin:/bin', HOME=home, TMPDIR=os.environ.get('TMPDIR', '/tmp'))
    def cli(*a):
        r = subprocess.run(['/usr/bin/sandbox-exec', '-p', prof, CLI, *a], capture_output=True, text=True, env=env, cwd=f'{D}/ch')
        try: return json.loads(r.stdout)
        except ValueError: sys.exit(f'{name}: {r.stderr[-1500:]} {r.stdout[-300:]}')
    cli('ustx', base + '.json', '--out', base + '.ustx')
    r = cli('render', base + '.ustx', '--singer', VOICE, '--prefs', 'default', '--load-pitch', 'untuned', '--seed', str(seed), '--steps', '20', '--steps-variance', '30', '--steps-pitch', '10', '--out', base + '.wav')
    print(name, 'ok', r['ok'], 'errors', r['errors'][:3], 'warnings', r['warnings'][:3], [o['duration_ms'] for o in r.get('outputs', [])], r['settings'].get('runner')); json.dump(r, open(base + '.result.json', 'w'))
if __name__ == '__main__':
    if len(sys.argv) > 3: run(sys.argv[2], tuple(map(float, sys.argv[3].split('-'))))
    else:
        with ThreadPoolExecutor(4) as pool: list(pool.map(run, TAKES if sys.argv[2] == 'all' else sys.argv[2].split(',')))
