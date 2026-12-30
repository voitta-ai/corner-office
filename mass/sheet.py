"""sheet.py <cues.json> <second,...> <sheet.jpg>: stills of these moments on one sheet, from 4 browsers at once. Needs PLAYWRIGHT, as render.mjs does."""
import os
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

cues, seconds, out = sys.argv[1], sys.argv[2].split(','), sys.argv[3]
render = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'render.mjs')
COLUMNS = 3
with tempfile.TemporaryDirectory() as folder:
    def shoot(k):
        part = sorted(seconds[k::4], key=float)
        if part:
            shutil.copy(cues, f'{folder}/{k}.json')
            subprocess.run(['node', render, f'{folder}/{k}.json', 'stills', ','.join(part), '540'], check=True)
    list(ThreadPoolExecutor(4).map(shoot, range(4)))
    inputs = sum((['-i', f'{folder}/{k % 4}-{second}.jpg'] for k, second in enumerate(seconds)), [])
    scaled = ''.join(f'[{i}:v]scale=640:360[s{i}];' for i in range(len(seconds)))
    places = '|'.join(f'{i % COLUMNS * 640}_{i // COLUMNS * 360}' for i in range(len(seconds)))
    tiled = ''.join(f'[s{i}]' for i in range(len(seconds))) + f'xstack=inputs={len(seconds)}:layout={places}:fill=black'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', scaled + tiled, '-frames:v', '1', out], check=True)
