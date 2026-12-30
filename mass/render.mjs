#!/usr/bin/env node
// Renders the mass to an MP4: node mass/render.mjs <cues.json> <recording> <out.mp4> [height]
// With "stills 12,40,75" in place of the recording and the output, it saves the frames at those seconds instead.
// It needs ffmpeg, and Playwright with its Chromium, which is not a dependency of the office: PLAYWRIGHT names its folder.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = import.meta.dirname;
const FOLDERS = [HERE, path.join(HERE, '..', 'public'), path.dirname(fileURLToPath(import.meta.resolve('three')))];
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };
// Between two parts of the recording. Its notes ring on, so a hard cut would click.
const CROSSFADE = 0.06;

const [cues, recording, out, height = '1080'] = process.argv.slice(2);
if (!out) throw new Error('Usage: render.mjs <cues.json> <recording> <out.mp4> [height], or render.mjs <cues.json> stills <seconds,...> [height]');
const isStills = recording === 'stills';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');

const server = http.createServer(({ url }, response) => {
  const name = path.basename(new URL(url, 'http://mass').pathname) || 'index.html';
  const file = name === 'cues.json' ? path.resolve(cues) : FOLDERS.map((folder) => path.join(folder, name)).find((item) => fs.existsSync(item));
  if (file) response.writeHead(200, { 'Content-Type': `${TYPES[path.extname(file)]}; charset=utf-8` }).end(fs.readFileSync(file));
  else response.writeHead(404).end();
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');

// The headless shell draws WebGL in software. The full Chromium uses the GPU.
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: Math.round(height * 16 / 9), height: Number(height) } });
page.on('pageerror', (error) => console.error(error.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => window.mass, null, { timeout: 60000 });
const { count, fps, intro, length, bar, bars } = await page.evaluate(() => {
  const { frame, ...rest } = window.mass;
  return rest;
});
const shoot = async (index) => {
  await page.evaluate((i) => window.mass.frame(i), index);
  const retval = await page.screenshot({ type: 'jpeg', quality: 95 });
  return retval;
};

if (isStills) {
  for (const second of out.split(',').map(Number)) fs.writeFileSync(`${cues.replace(/\.json$/, '')}-${second}.jpg`, await shoot(Math.round(second * fps)));
} else {
  // The parts overlap by the crossfade, and each but the first begins that much early, so that the bars stay in place.
  const parts = bars.map(([first, last], i) => {
    const start = Math.max(0, (first - 1) * bar - (i ? CROSSFADE : 0));
    const end = i === bars.length - 1 ? '' : `:end=${last * bar}`;
    return `[1:a]atrim=start=${start}${end},asetpts=PTS-STARTPTS[p${i}]`;
  });
  const joins = bars.slice(1).map((_, i) => `[${i ? `j${i}` : 'p0'}][p${i + 1}]acrossfade=d=${CROSSFADE}[j${i + 1}]`);
  // Resampled, so that the wait before the music is silence in the file, and not a gap that a player may skip.
  const sound = [...parts, ...joins, `[j${bars.length - 1}]adelay=${intro * 1000}:all=1,aresample=async=1:first_pts=0,apad=whole_dur=${length}[a]`].join(';');
  const encoder = spawn('ffmpeg', [
    '-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-i', recording,
    '-filter_complex', sound, '-map', '0:v', '-map', '[a]', '-t', String(count / fps),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = once(encoder, 'close');
  for (let i = 0; i < count; i += 1) {
    if (!encoder.stdin.write(await shoot(i))) await once(encoder.stdin, 'drain');
    if (i % 300 === 0) console.log(`${i} of ${count} frames`);
  }
  encoder.stdin.end();
  const [code] = await ended;
  if (code) throw new Error(`ffmpeg ended with ${code}`);
  console.log(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,duration', '-of', 'csv=p=0', out]).toString());
}
await browser.close();
server.close();
