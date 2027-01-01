#!/usr/bin/env node
// Renders the mass to an MP4: node mass/render.mjs <cues.json> <recording> <out.mp4> [height] [workers]
// The "stage" of the cues names a folder with another page. Each worker draws its own part of the film.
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
const [cues, recording, out, height = '1080', workers = '1'] = process.argv.slice(2);
if (!out) throw new Error('Usage: render.mjs <cues.json> <recording> <out.mp4> [height] [workers], or render.mjs <cues.json> stills <seconds,...> [height]');
const { stage = '.' } = JSON.parse(fs.readFileSync(cues, 'utf8'));
const FOLDERS = [path.join(HERE, path.basename(stage)), HERE, path.join(HERE, '..', 'public'), path.dirname(fileURLToPath(import.meta.resolve('three')))];
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };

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
async function open() {
  const page = await browser.newPage({ viewport: { width: Math.round(height * 16 / 9), height: Number(height) } });
  page.on('pageerror', (error) => console.error(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.mass, null, { timeout: 60000 });
  const shoot = async (index) => {
    await page.evaluate((i) => window.mass.frame(i), index);
    const retval = await page.screenshot({ type: 'jpeg', quality: 95 });
    return retval;
  };
  const sizes = await page.evaluate(() => {
    const { frame, ...rest } = window.mass;
    return rest;
  });
  const retval = { shoot, ...sizes };
  return retval;
}

// Draws the frames from first to last into a film without sound.
async function drawPart(file, k, total) {
  const { shoot, count, fps } = await open();
  const [first, last] = [k, k + 1].map((i) => Math.round(count * i / total));
  const encoder = spawn('ffmpeg', [
    '-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', file,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = once(encoder, 'close');
  for (let i = first; i < last; i += 1) {
    if (!encoder.stdin.write(await shoot(i))) await once(encoder.stdin, 'drain');
    if ((i - first) % 300 === 0) console.log(`part ${k + 1}: ${i - first} of ${last - first} frames`);
  }
  encoder.stdin.end();
  const [code] = await ended;
  if (code) throw new Error(`ffmpeg ended with ${code}`);
}

if (isStills) {
  const { shoot, fps } = await open();
  for (const second of out.split(',').map(Number)) fs.writeFileSync(`${cues.replace(/\.json$/, '')}-${second}.jpg`, await shoot(Math.round(second * fps)));
} else {
  const { intro, length } = await open();
  const parts = Array.from({ length: Number(workers) }, (_, k) => `${out}.part${k}.mp4`);
  await Promise.all(parts.map((file, k) => drawPart(file, k, parts.length)));
  const list = `${out}.parts.txt`;
  fs.writeFileSync(list, parts.map((file) => `file '${path.resolve(file)}'\n`).join(''));
  // Resampled, so that the wait before the music is silence in the file, and not a gap that a player may skip.
  const sound = `[1:a]adelay=${intro * 1000}:all=1,aresample=async=1:first_pts=0,apad=whole_dur=${length}[a]`;
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-i', recording, '-filter_complex', sound, '-map', '0:v', '-map', '[a]',
    '-t', String(length), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out,
  ], { stdio: 'inherit' });
  for (const file of [...parts, list]) fs.unlinkSync(file);
  console.log(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,duration', '-of', 'csv=p=0', out]).toString());
}
await browser.close();
server.close();
