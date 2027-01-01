"""cues.py <work>: joins the month, the times of the song and staging.json into cues.json. Private: it holds session ids and the words."""
import json
import re
import sys
from datetime import datetime

import month

WORK = sys.argv[1]
DAY = 86400000
staging = json.load(open(f'{WORK}/staging.json'))
ZERO = datetime.fromisoformat(staging['from']).timestamp() * 1000
song = json.load(open(f'{WORK}/sound/score.json'))
starts = {name: at[0] for name, at in song['start'].items()}
desks = month.desks(WORK, ('/tmp', *staging.get('skip', [])))
index = {desk['sessionId']: i for i, desk in enumerate(desks)}
day = lambda at: round((at - ZERO) / DAY, 4)


def said(text):
    """The desk that said this itself."""
    return next(i for i, desk in enumerate(desks) for entry in desk['entries'] if entry['kind'] in ('reply', 'sent') and text in entry['text'])


def spans(desk):
    """When the desk was awake: no silence of over 3 hours, and one hour more at the end."""
    retval = []
    for entry in desk['entries']:
        at = day(entry['at'])
        if retval and at - retval[-1][1] < 3 / 24:
            retval[-1][1] = at
        else:
            retval.append([at, at])
    return [[start, round(end + 1 / 24, 4)] for start, end in retval]


# The numbers of a message belong to one export, so each is looked up in its own week.
letters = [[day(at), index[start], index[end]] for at, start, end in month.letters(WORK) if start in index and end in index and start != end]
calls = sorted([day(entry['at']), i] for i, desk in enumerate(desks) for entry in desk['entries'] if entry['kind'] == 'tool')
sent = sorted(day(entry['at']) for desk in desks for entry in desk['entries'] if entry['kind'] == 'sent' and not entry.get('failed'))
pulls = [day(datetime.fromisoformat(at).timestamp() * 1000) for at in json.load(open(f'{WORK}/pulls.json'))]
# How many sessions did something on each day, up to the last day with anything in it.
busy = [{int(day(entry['at'])) for entry in desk['entries']} for desk in desks]
daily = [sum(number in days for days in busy) for number in range(max(map(max, busy)) + 1)]
own = [entry['text'] for desk in desks for entry in desk['entries'] if entry['kind'] in ('reply', 'sent')]
facts = {
    'desks': len(desks), 'calls': len(calls), 'letters': len(letters), 'pulls': len(pulls),
    'sent': len(sent), 'least': min(daily), 'average': round(sum(daily) / len(daily)), 'most': max(daily),
    'tomorrow': sum(len(re.findall(r'\btomorrow\b', text, re.I)) for text in own),
}
fill = lambda text: re.sub(r'\{(\w+)\}', lambda match: f'{facts[match[1]]:,}', text)
bubbles = [{**bubble, 'who': bubble['who'] if bubble['who'] in ('you', 'guest') else said(bubble['said'])} for bubble in staging['bubbles']]
cues = {
    'stage': 'month', 'starts': starts, 'score': song['mouths'], 'length': round(song['end'], 2), 'days': staging['days'],
    'cast': [{'id': desk['sessionId'], 'spans': spans(desk)} for desk in desks],
    'calls': calls, 'letters': letters, 'pulls': len(pulls),
    'tallies': [['tool calls', [at for at, _ in calls]], ['messages sent', sent], ['received', [at for at, *_ in letters]], ['PRs shipped', pulls]], 'daily': daily, 'bubbles': bubbles, 'lines': staging['lines'],
    'captions': [[start, end, fill(text)] for start, end, text in staging['captions']],
    'opening': staging['opening'], 'closing': [fill(text) for text in staging['closing']], 'small': staging['small'], 'credits': staging['credits'],
}
json.dump(cues, open(f'{WORK}/cues.json', 'w'), ensure_ascii=False)
print(facts)
print('sessions each day', daily)
for bubble in bubbles:
    if isinstance(bubble['who'], int):
        print('speaks', bubble['who'], 'arrives on day', cues['cast'][bubble['who']]['spans'][0][0], '|', bubble['text'])
