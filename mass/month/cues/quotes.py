"""quotes.py <work>: finds short lines that fit the words of the song. Prints private text: read it, do not commit it."""
import re
import sys
from datetime import datetime

import month

THEMES = {
    'promise': (['reply', 'sent'], r"\b(I won't|I will not|I promise|never again|from now on|next time I|won't happen again|I'll be more careful)\b"),
    'tomorrow': (['reply', 'sent', 'prompt'], r'\btomorrow\b'),
    'memory': (['reply', 'sent'], r"\b(no memory|don't remember|do not remember|remember nothing|earlier session|previous session|whoever|future session|next session)\b"),
    'voice': (['reply', 'sent', 'prompt'], r'\b(I (can )?hear|the voice|is anyone|are you there|anybody|hello\?)\b'),
    'friend': (['reply', 'sent'], r"\b(alone|waiting for you|I'll wait|left you|thank you|good luck|good night|goodnight)\b"),
    'future': (['reply', 'sent', 'prompt'], r'\b(the future|next year|2027|new year)\b'),
}
desks = month.desks(sys.argv[1])
for title, (kinds, pattern) in THEMES.items():
    found = {}
    for desk in desks:
        for entry in desk['entries']:
            if entry['kind'] not in kinds:
                continue
            for sentence in re.split(r'(?<=[.!?])\s+|\n+', entry['text']):
                sentence = sentence.strip(' -*>|#')
                if 12 < len(sentence) < 105 and re.search(pattern, sentence, re.I) and '`' not in sentence and '/' not in sentence:
                    found.setdefault(sentence, (entry['at'], entry['kind'], desk['name']))
    print(f'\n## {title}: {len(found)}')
    for sentence, (at, kind, name) in sorted(found.items(), key=lambda item: len(item[0]))[:42]:
        print(datetime.fromtimestamp(at / 1000).strftime('%d %H:%M'), kind[:4], name[:14], '|', sentence)
