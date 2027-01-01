"""song.py <folder> check|score: reads song.json in the folder, and knows when every note starts. The README says what song.json holds."""
import json, re, sys
D = sys.argv[1].rstrip('/') + '/'
BAR = 2.6
NAT = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
N = lambda s: NAT[s[0]] + ('#' in s) + 12 * (int(s[-1]) + 1)
SONG = json.load(open(D + 'song.json'))
# Takes sung for an earlier, longer form start this many bars too early.
CUT = SONG.get('cut', {'voc': 0, 'all': 0})
early = lambda take: CUT['voc' if take[:3] == 'voc' else 'all'] * BAR

# The form: name, length in sixteenths, seconds
FORM = [('in', 16, BAR)] + [(f'voc{i}', 16, BAR) for i in range(5, 9)]
FORM += [(f'v1.{i}', 16, BAR) for i in range(1, 9)] + [(f'r1.{i}', 16, BAR) for i in range(1, 8)] + [('r1.8', 8, BAR / 2), ('i1', 16, BAR), ('i2', 16, BAR)]
FORM += [(f'v2.{i}', 16, BAR) for i in range(1, 9)] + [(f'r2.{i}', 16, BAR) for i in range(1, 8)] + [('r2.8', 16, BAR)]
FORM += [(f'r3.{i}', 16, BAR) for i in range(1, 6)] + [('r3.6', 16, BAR * 1.18), ('hold', 16, BAR * 1.5), ('m1', 8, 1.7), ('m2', 16, 3.4), ('m3', 16, 3.7)]
FORM += [('c0', 16, BAR), ('c1', 16, BAR), ('c2', 16, BAR), ('c3', 16, BAR * 2)]
START, at = {}, 0.
for name, units, sec in FORM:
    START[name] = (at, sec / units, units); at += sec
END = at + 2.5
NAMES = [f[0] for f in FORM]
def T(bar, pos):
    s, u, n = START[bar]
    while pos > n + 1e-6:
        pos -= n; bar = NAMES[NAMES.index(bar) + 1]; s, u, n = START[bar]
    return s + pos * u

def ipa(s):
    m = re.fullmatch(r'([^aeiou]*(?:(?<=q)u)?)(i(?=[aou]))?(au|ui|[aeiou])([^aeiou]*)', s); on, glide, v, co = m.groups(); glide = glide or ''
    first = glide or v
    on = on.replace('h', '').replace('qu', 'kw').replace('gr', '~r')
    if first[0] in 'ei' and v != 'ui': on = on.replace('c', 'tʃ').replace('g', 'dʒ')
    on = on.replace('c', 'k').replace('~', 'ɡ').replace('g', 'ɡ').replace('x', 'ks') + ('j' if glide else '')
    if v == 'ui': on, v = on + 'w', 'i'
    if v == 'au': v, co = 'a', 'w'
    return on, {'e': 'ɛ', 'o': 'ɔ'}.get(v, v), co.replace('x', 'ks').replace('c', 'k')

def place(notes, words, bar, loud, voice=None, shift=0):
    """notes with their syllables, in seconds; a mark '+' stays on the syllable before it"""
    words = iter(words); out = []
    for n in notes:
        b, s, l, p = n[:4]; p = p if voice is None else p[voice]; held = len(n) > 4
        name = bar(b) if callable(bar) else b
        out.append([T(name, s), T(name, s + l) - (0 if held else .012), N(p) + shift, None if held else next(words), loud])
    left = list(words); assert not left, ('syllables left', left); return out
def bars(prefix, before):
    return lambda b: before if b == 0 else f'{prefix}{b}'
def lines():
    """the notes of each part, of both verses, of the vocalise and of the solo at the end"""
    W = {k: v.split() for k, v in SONG['words'].items()}
    v1 = place(SONG['verse'], W['verse1'], bars('v1.', 'voc8'), .62); v2 = place(SONG['verse'], W['verse2'], bars('v2.', 'i2'), .7)
    solo = place(SONG['solo'], W['solo'], None, .5)
    voc = [r for ph in SONG['vocalise'] for r in place([p + (['+'] if i else []) for i, p in enumerate(ph)], ['a'], lambda b: f'voc{b}', .5)]
    full, last = SONG['refrain'] + SONG['ending'], SONG['refrain'] + SONG['lastEnding']; P = {}
    for i, part in enumerate('SAT'):
        P[part] = place(full, W['refrain'], bars('r1.', 'v1.8'), .85, i) + place(full, W['refrain'], bars('r2.', 'v2.8'), .95, i) + place(last, W['last'], bars('r3.', 'r2.8'), 1.08, i)
    P['B'] = place(full, W['refrain'], bars('r2.', 'v2.8'), .85, 0, -12) + place(last, W['last'], bars('r3.', 'r2.8'), 1.05, 0, -12)
    return P, v1, v2, voc, solo
def parts():
    P, v1, v2, voc, solo = lines()
    return {**{k: sorted(P[k]) for k in 'SATB'}, 'solo': sorted(v1 + v2 + solo), 'verse': sorted(v1 + v2), 'voc': sorted(voc)}

if __name__ == '__main__':
    found = parts()
    for name, notes in found.items():
        for a, b in zip(notes, notes[1:]): assert b[0] >= a[1] - .03, ('two notes at once', name, a, b)
    print({name: len(notes) for name, notes in found.items()}, 'notes,', round(END, 1), 'seconds')
    if sys.argv[2] == 'score':
        json.dump({'start': START, 'end': END, 'mouths': {k: [[round(a, 3), round(b, 3)] for a, b, *_ in v] for k, v in found.items()}}, open(D + 'score.json', 'w'))
