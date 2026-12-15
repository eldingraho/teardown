#!/usr/bin/env node
// Cross-platform contact sheets from any rendered video (macOS, Linux, Windows).
//
// Usage:
//   node scripts/sheet.mjs --video clip.mp4 --timeline timeline.json
//   node scripts/sheet.mjs --video clip.mp4 --every 1
//   node scripts/sheet.mjs --video clip.mp4 0.5 3.2 6.8

import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {FFMPEG, FFPROBE} from './paths.mjs';

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};

const videoArg = opt('video', '');
if (!videoArg) {
  console.error('Usage: node scripts/sheet.mjs --video <file.mp4> [--timeline timeline.json | --every SEC | t1 t2 ...]');
  process.exit(1);
}
const video = path.resolve(videoArg);
if (!fs.existsSync(video) || !fs.statSync(video).isFile()) {
  console.error(`Video file not found: ${video}`);
  process.exit(1);
}

const timelinePath = opt('timeline', null);
const offset = Number(opt('offset', '0.3'));
const every = opt('every', null);
const from = Number(opt('from', '0'));
const to = opt('to', null);
const cols = Number(opt('cols', '4'));
const rows = Number(opt('rows', '2'));
const size = Number(opt('size', '540'));
let name = opt('name', null);

const duration = Number(
  execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video])
    .toString()
    .trim(),
);

function findMonospaceFont() {
  const candidates =
    process.platform === 'darwin'
      ? ['/System/Library/Fonts/Menlo.ttc', '/System/Library/Fonts/SFNSMono.ttf', '/Library/Fonts/Courier New.ttf']
      : process.platform === 'win32'
        ? ['C:/Windows/Fonts/consola.ttf', 'C:/Windows/Fonts/lucon.ttf']
        : [
            '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
            '/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf',
            '/usr/share/fonts/TTF/DejaVuSansMono.ttf',
          ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function escapeFilterPath(p) {
  return p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

function readTimelineBeats() {
  if (!timelinePath) {
    console.error('Pass timestamps, --every <sec>, or --timeline <timeline.json>.');
    process.exit(1);
  }
  const tl = JSON.parse(fs.readFileSync(path.resolve(timelinePath), 'utf8'));
  const out = [];
  if (Array.isArray(tl.beats)) {
    for (const item of tl.beats) {
      if (typeof item === 'number' && Number.isFinite(item)) out.push(item + offset);
      else if (item && typeof item === 'object' && typeof item.t === 'number' && Number.isFinite(item.t)) {
        out.push(item.t + offset);
      }
    }
  } else if (tl && typeof tl === 'object') {
    for (const [k, v] of Object.entries(tl)) {
      if (k === 'fps' || k === 'duration') continue;
      if (typeof v === 'number' && Number.isFinite(v)) out.push(v + offset);
      else if (Array.isArray(v)) {
        for (const item of v) {
          if (typeof item === 'number' && Number.isFinite(item)) out.push(item + offset);
          else if (item && typeof item === 'object' && typeof item.t === 'number' && Number.isFinite(item.t)) {
            out.push(item.t + offset);
          }
        }
      }
    }
  }
  if (!out.length) {
    console.error(`No beat timestamps found in ${timelinePath}.`);
    process.exit(1);
  }
  return [0, ...out];
}

let times;
if (argv.length) {
  times = argv.map(Number);
  name ??= 'picked';
} else if (every) {
  const step = Number(every);
  const end = to === null ? duration : Number(to);
  times = [];
  for (let t = from; t <= end + 1e-6; t += step) times.push(Number(t.toFixed(3)));
  name ??= `every${every}`;
} else {
  times = readTimelineBeats();
  name ??= 'beats';
}

const eps = 0.05;
times = [...new Set(times.map((t) => Math.min(Math.max(t, 0), Math.max(0, duration - eps)).toFixed(2)))]
  .map(Number)
  .sort((a, b) => a - b);

const base = video.replace(/\.[^.]+$/, '') + '_sheets';
const dir = path.join(base, name);
fs.rmSync(dir, {recursive: true, force: true});
fs.mkdirSync(dir, {recursive: true});

const ffmpeg = (args) => execFileSync(FFMPEG, ['-loglevel', 'error', '-y', ...args], {stdio: 'pipe'});
const fontFile = findMonospaceFont();
let drawtextEnabled = true;

times.forEach((t, i) => {
  const file = path.join(dir, `${String(i).padStart(3, '0')}.png`);
  const scale = `scale=${size}:-2`;
  const fontArg = fontFile ? `fontfile='${escapeFilterPath(fontFile)}':` : '';
  const label = `drawtext=${fontArg}text='t=${t.toFixed(2)}':x=10:y=10:fontsize=${Math.round(
    size / 24,
  )}:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=6`;

  const grab = (vf) => ffmpeg(['-ss', String(t), '-i', video, '-frames:v', '1', '-vf', vf, file]);
  if (drawtextEnabled) {
    try {
      grab(`${scale},${label}`);
      return;
    } catch {
      drawtextEnabled = false;
      console.warn('drawtext unavailable in this ffmpeg build; sheets will omit timestamps.');
    }
  }
  grab(scale);
});

const perSheet = cols * rows;
const sheets = [];
for (let s = 0; s * perSheet < times.length; s++) {
  const out = path.join(base, `${name}-${s + 1}.png`);
  ffmpeg([
    '-framerate', '1',
    '-start_number', String(s * perSheet),
    '-i', path.join(dir, '%03d.png'),
    '-vf', `tile=${cols}x${rows}:padding=6:color=0x333333`,
    '-frames:v', '1',
    out,
  ]);
  sheets.push(out);
}

console.log(`${times.length} frames from ${video} → ${sheets.length} sheet(s):`);
sheets.forEach((s) => console.log(`  ${s}`));
