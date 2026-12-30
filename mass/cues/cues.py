"""cues.py <days.json> <staging.json> <cues.json>: joins what the sessions did with the words that you chose."""
import json
import sys

days, staging = (json.load(open(name)) for name in sys.argv[1:3])
desks = [desk for desk in days['desks'] if '/tmp' not in desk['cwd']]
index = {desk['pid']: i for i, desk in enumerate(desks)}


def said(text):
    """The first desk that said this itself. What it received does not count."""
    return next(i for i, desk in enumerate(desks) for entry in desk['entries'] if entry['kind'] in ('reply', 'sent') and text in entry['text'])


sent = sorted((entry['at'], index[desk['pid']], index.get((entry.get('to') or {}).get('pid')))
              for desk in desks for entry in desk['entries']
              if entry['kind'] == 'sent' and not entry.get('failed') and (entry.get('to') or {}).get('pid') in index)
cues = {
    'cast': [desk['sessionId'] for desk in desks],
    'letters': [[start, end] for _, start, end in sent],
    'tools': [sum(entry['kind'] == 'tool' for entry in desk['entries']) for desk in desks],
    'guilty': said(staging.pop('guiltySaid')),
    'spared': said(staging.pop('sparedSaid')),
    **staging,
}
# The number on the screen is the number of sparks.
cues['scenes']['wrath']['tally']['count'] = sum(cues['tools'])
json.dump(cues, open(sys.argv[3], 'w'), ensure_ascii=False, indent=1)
print(len(cues['cast']), 'desks,', len(cues['letters']), 'letters,', sum(cues['tools']), 'tool calls, guilty', cues['guilty'], 'spared', cues['spared'])
