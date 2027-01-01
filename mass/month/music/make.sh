#!/bin/bash
# Makes the recording for the month: mass/month/music/make.sh <folder>. The result is song.wav in that folder.
# It sings <folder>/song.json, or the invented sample if there is none.
# It needs macOS, uv, fluidsynth, curl, and OpenUtau with the CHiAKi voice (https://github.com/chiakich/OpenUtau-chiaki/releases).
# CHIAKI is the path of that app, by default /Applications/OpenUtau-Chiaki.app.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1"
cd "$1"
[ -f song.json ] || cp "$here/sample-song.json" song.json
[ -f sf.sf3 ] || curl -fsSL https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3 -o sf.sf3
[ -d venv ] || uv venv -q -p 3.12 venv
uv pip install -q -p venv/bin/python numpy scipy soundfile mido==1.3.3 pyworld-prebuilt
venv/bin/python "$here/song.py" . score
venv/bin/python "$here/chiaki.py" . all
venv/bin/python "$here/synth.py" . band
venv/bin/python "$here/synth.py" . mix
