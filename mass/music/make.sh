#!/bin/bash
# Makes the recording of the mass: mass/music/make.sh <new folder>. The result is mass.wav in that folder.
# It needs uv, fluidsynth, curl and unzip, and downloads the scores, the soundfont and the voices.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1"
cd "$1"
work=$(pwd)
mutopia=https://www.mutopiaproject.org/ftp/MozartWA/KV626/dies_irae
openscore=https://openscorearchive.project-pioneer.com
curl -fsSLO "$mutopia/dies_irae.mid"
curl -fsSLO "$mutopia/dies_irae-lys.zip"
unzip -qo dies_irae-lys.zip -d ly
xml=$(curl -fsSL "$openscore/works/wolfgang-amadeus-mozart-k626-lacrimosa" | grep -oE '/media/musicxml/[0-9]+' | sort -u | tail -1)
curl -fsSL "$openscore$xml/raw" -o lac.musicxml
[ -f sf.sf3 ] || curl -fsSL https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3 -o sf.sf3

[ -d venv ] || uv venv -q -p 3.12 venv
uv pip install -q -p venv/bin/python kokoro==0.9.4 pyworld-prebuilt mido==1.3.3 scipy soundfile
export OMP_NUM_THREADS=2
jobs=()
for part in S A T B; do
  venv/bin/python "$here/choir.py" "$work" speak "$part" &
  jobs+=($!)
done
for job in "${jobs[@]}"; do wait "$job"; done
venv/bin/python "$here/choir.py" "$work" sing
venv/bin/python "$here/mix.py" "$work"
