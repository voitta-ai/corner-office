"""pulls.py <work> <from> <until> <owner>...: when each pull request was merged, to pulls.json. The times are ISO 8601, with the time zone."""
import json
import subprocess
import sys

work, start, until, *owners = sys.argv[1:]
found = []
for owner in owners:
    query = f'q=org:{owner} is:pr is:merged merged:{start}..{until}'
    ask = lambda *rest: subprocess.run(['gh', 'api', '-X', 'GET', 'search/issues', '-f', query, *rest], capture_output=True, text=True, check=True).stdout.split()
    times = ask('--paginate', '-f', 'per_page=100', '--jq', '.items[].pull_request.merged_at')
    total = int(ask('--jq', '.total_count')[0])
    # The search gives at most 1,000 results.
    assert len(times) == total, (owner, len(times), total)
    print(owner, total)
    found += times
json.dump(sorted(found), open(f'{work}/pulls.json', 'w'))
print('all', len(found))
