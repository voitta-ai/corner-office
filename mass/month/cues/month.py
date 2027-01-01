"""Joins the weekly exports of a folder, w*.json, into one month of sessions. A name with "partial" in it is left out."""
import glob
import json


def weeks(work):
    return [json.load(open(name))['desks'] for name in sorted(glob.glob(f'{work}/w*.json')) if 'partial' not in name]


def desks(work, skip=('/tmp',)):
    """One desk for each session id, in the order in which they first did something. Desks with a word of `skip` in their folder or name are tests, not people."""
    found = {}
    for week in weeks(work):
        for desk in week:
            if any(word in desk['cwd'] + ' ' + desk['name'] for word in skip):
                continue
            known = found.setdefault(desk['sessionId'], {**desk, 'entries': []})
            known['entries'] += desk['entries']
    retval = [desk for desk in found.values() if desk['entries']]
    for desk in retval:
        desk['entries'].sort(key=lambda entry: entry['at'])
    retval.sort(key=lambda desk: desk['entries'][0]['at'])
    return retval


def letters(work):
    """Each message that arrived: [when, session id of the sender, session id of the receiver]."""
    retval = []
    for week in weeks(work):
        ids = {desk['pid']: desk['sessionId'] for desk in week}
        assert len(ids) == len(week), 'two desks of one week share a number'
        for desk in week:
            for entry in desk['entries']:
                if entry['kind'] == 'sent' and not entry.get('failed') and (entry.get('to') or {}).get('pid') in ids:
                    retval.append([entry['at'], desk['sessionId'], ids[entry['to']['pid']]])
    return sorted(retval)
