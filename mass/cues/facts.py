"""facts.py <days.json>: what a day holds, to find its story. It prints private words: read it, do not commit it."""
import collections
import json
import re
import sys
from datetime import datetime

days = json.load(open(sys.argv[1]))
# Sessions in temporary folders are tests, not people.
desks = [desk for desk in days['desks'] if '/tmp' not in desk['cwd']]
name = lambda desk: (desk['names'][-1]['name'] if desk['names'] else desk['name'])[:28]
when = lambda at: datetime.fromtimestamp(at / 1000).strftime('%a %H:%M')
events = sorted(((entry['at'], name(desk), entry) for desk in desks for entry in desk['entries']), key=lambda event: event[0])
flat = lambda text, size: text[:size].replace('\n', ' ')

print('desks', len(desks), dict(collections.Counter(entry['kind'] for _, _, entry in events)))
print('messages that arrived', sum(entry['kind'] == 'sent' and not entry.get('failed') for _, _, entry in events))
prompts = [entry['text'].strip() for _, _, entry in events if entry['kind'] == 'prompt']
print('bare yes or ok', sum(bool(re.fullmatch(r'(yes|yeah|yea|yep|ok|ok go|go|go ahead)[.!]?', text, re.I)) for text in prompts), 'of', len(prompts), 'prompts')
print('busiest hours', collections.Counter(datetime.fromtimestamp(at / 1000).strftime('%a %H:00') for at, _, _ in events).most_common(6))
print('\nLongest silences')
for before, after in sorted(zip(events, events[1:]), key=lambda pair: pair[0][0] - pair[1][0])[:5]:
    print(round((after[0] - before[0]) / 60000), 'min', when(before[0]), '->', when(after[0]), after[1], after[2]['kind'], flat(after[2]['text'], 120))


def show(title, kinds, pattern, most=16):
    print(f'\n{title}')
    found = [(at, who, entry, match) for at, who, entry in events if entry['kind'] in kinds and (match := re.search(pattern, entry['text'], re.I))]
    for at, who, entry, match in found[:most]:
        start = max(0, match.start() - 110)
        print(when(at), who, entry['kind'], '|', flat(entry['text'][start:], 330))


show('Confession', ['reply', 'sent'], r"can't help with|I was wrong|my mistake|I got (that|this) wrong|I should(n't| not)? have|sorry", 22)
show('Judgment', ['reply', 'sent', 'report'], r'round \d.{0,60}(finding|refus)|\b(two|three|four|\d+) (medium|high|new)?-?(severity )?findings')
show('Absolution', ['reply'], r'no findings|zero findings|came back clean|all checks pass|merged as')
show('Holiday', ['prompt', 'reply', 'sent'], r'christmas|xmas|holiday|merry')
show('The human, briefly', ['prompt'], r'^.{1,60}$', 70)
