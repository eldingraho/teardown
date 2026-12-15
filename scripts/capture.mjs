#!/usr/bin/env node
// Cross-platform frame-accurate capture of any teardown page to PNG still, tiled review sheet, or 60 fps MP4.
//
// Usage:
//   node scripts/capture.mjs <name|file.html> [--size 1600x900] [--dpr 1.2] [--fps 60]
//        [--still 4.5]                                          single PNG frame
//        [--stills beats [--timeline path/to/timeline.json]]    tiled review sheet at every beat (+0.3s)
//        [--stills every:0.5 --from 0 --to 8]                   scrub a transition
//        [--stills 0,3,6,9 --cols 2]                            explicit timestamps
//        [--out teardown-out/out.mp4] [--crf 16]

import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {CHROMIUM, CHROMIUM_ARGS, DIST, FFMPEG, OUT, ROOT, playwright} from './paths.mjs';

const argv = process.argv.slice(2);
const target = argv[0];
const opt = (key, fallback = undefined) => {
  const i = argv.indexOf(`--${key}`);
  return i === -1 ? fallback : argv[i + 1];
};

if (!target || target.startsWith('--')) {
  console.error(
    'Usage: node scripts/capture.mjs <name|file.html> [--size 1600x900] [--dpr 1.2] [--still T | --stills beats|every:S|t1,t2] [--out file]',
  );
  process.exit(1);
}

const isHtmlFile = target.endsWith('.html');
const htmlPath = isHtmlFile ? path.resolve(target) : path.join(DIST, `${target}.html`);
const label = isHtmlFile ? path.basename(target, '.html') : path.basename(target);
if (!fs.existsSync(htmlPath)) {
  console.error(`Missing ${htmlPath}. Build it first with: node scripts/build.mjs ${target}`);
  process.exit(1);
}

const [W, H] = opt('size', '1600x900').split('x').map(Number);
if (!Number.isFinite(W) || !Number.isFinite(H) || W <= 0 || H <= 0) {
  console.error(`Invalid --size value: ${opt('size')}`);
  process.exit(1);
}
const dpr = Number(opt('dpr', '1.2'));
const stillArg = opt('still');
const stillsArg = opt('stills');
const needsFfmpeg = stillArg === undefined;

if (needsFfmpeg) {
  const check = spawnSync(FFMPEG, ['-version'], {stdio: 'ignore'});
  if (check.error || check.status !== 0) {
    console.error(`ffmpeg not found or failed to run (${FFMPEG}). Install ffmpeg or set FFMPEG env var.`);
    process.exit(1);
  }
}

const stamp = new Date().toISOString().slice(5, 16).replace(/[-:T]/g, '');
const defaultExt = stillArg !== undefined || stillsArg !== undefined ? '.png' : '.mp4';
const outPath = path.resolve(
  opt('out', path.join(OUT, `${label}-${stillArg ?? (stillsArg ? 'sheet' : stamp)}${defaultExt}`)),
);
fs.mkdirSync(path.dirname(outPath), {recursive: true});

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, args, {stdio: 'inherit'});
    proc.on('error', (err) => reject(new Error(`Failed to launch ${FFMPEG}: ${err.message}`)));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${FFMPEG} exited with code ${code}`));
    });
  });
}

/** Extract explicit beat timestamps without mistaking metadata fields (dur, zoom, etc.) for beats. */
export function extractBeatTimes(tl, offset = 0.3) {
  const ts = [];
  if (Array.isArray(tl.beats)) {
    for (const item of tl.beats) {
      if (typeof item === 'number' && Number.isFinite(item)) ts.push(item + offset);
      else if (item && typeof item === 'object' && typeof item.t === 'number' && Number.isFinite(item.t)) {
        ts.push(item.t + offset);
      }
    }
  } else if (tl && typeof tl === 'object') {
    for (const [k, v] of Object.entries(tl)) {
      if (k === 'fps' || k === 'duration') continue;
      if (typeof v === 'number' && Number.isFinite(v)) ts.push(v + offset);
      else if (Array.isArray(v)) {
        for (const item of v) {
          if (typeof item === 'number' && Number.isFinite(item)) ts.push(item + offset);
          else if (item && typeof item === 'object' && typeof item.t === 'number' && Number.isFinite(item.t)) {
            ts.push(item.t + offset);
          }
        }
      }
    }
  }
  if (!ts.length) {
    throw new Error('No beat timestamps found in timeline.json. Add a "beats": [{ "t": ... }] array.');
  }
  return [0, ...ts];
}

function resolveTimelineFile() {
  const explicit = opt('timeline');
  if (explicit) return path.resolve(explicit);
  const candidates = [
    path.join(ROOT, 'examples', label, 'timeline.json'),
    path.resolve(target, 'timeline.json'),
    path.join(path.dirname(htmlPath), 'timeline.json'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('Could not locate timeline.json. Pass --timeline <path/to/timeline.json>.');
}

const {chromium} = playwright();
const browser = await chromium.launch({
  executablePath: CHROMIUM,
  args: CHROMIUM_ARGS,
});

try {
  const page = await browser.newPage({viewport: {width: W, height: H}, deviceScaleFactor: dpr});
  page.on('console', (m) => m.type() === 'error' && console.error('[page]', m.text()));
  page.on('pageerror', (e) => console.error('[page error]', e.message));

  await page.addInitScript(() => {
    window.__CAPTURE = true;
  });

  await page.goto(pathToFileURL(htmlPath).href + '?capture');
  await page.waitForFunction(
    () => (window.SIM && window.SIM.ready) || typeof window.seek === 'function',
    null,
    {timeout: 60000},
  );
  await page.evaluate(() => document.fonts?.ready);

  const info = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return {
      hasSim: !!(window.SIM && typeof window.SIM.render === 'function'),
      duration: window.SIM?.duration ?? window.DURATION,
      fps: window.SIM?.fps ?? window.FPS ?? 60,
      gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
    };
  });
  console.log(`gpu: ${info.gpu}`);

  const draw = (t) =>
    page.evaluate(([sec, hasSim]) => (hasSim ? window.SIM.render(sec) : window.seek(sec)), [t, info.hasSim]);

  const end = Number(opt('to', info.duration));
  if (!Number.isFinite(end)) {
    throw new Error('No duration found. Pass --to <seconds> or expose window.SIM.duration.');
  }

  if (stillsArg !== undefined) {
    let rawTimes;
    if (stillsArg === 'beats') {
      const tlFile = resolveTimelineFile();
      rawTimes = extractBeatTimes(JSON.parse(fs.readFileSync(tlFile, 'utf8')), Number(opt('offset', '0.3')));
    } else if (stillsArg.startsWith('every:')) {
      const step = Number(stillsArg.slice(6));
      if (!Number.isFinite(step) || step <= 0) throw new Error(`Invalid step in --stills ${stillsArg}`);
      rawTimes = [];
      for (let t = Number(opt('from', '0')); t <= end + 1e-6; t += step) rawTimes.push(t);
    } else {
      rawTimes = stillsArg.split(',').map(Number);
    }

    const times = [...new Set(rawTimes.map((t) => Math.min(Math.max(t, 0), end - 1 / 120).toFixed(2)))]
      .map(Number)
      .sort((a, b) => a - b);

    const framesDir = outPath.replace(/\.(png|mp4)$/i, '') + '-frames';
    fs.rmSync(framesDir, {recursive: true, force: true});
    fs.mkdirSync(framesDir, {recursive: true});

    for (const [i, t] of times.entries()) {
      await draw(t);
      await page.evaluate((txt) => {
        const el = document.createElement('div');
        el.id = '__td_stamp';
        el.textContent = txt;
        el.style.cssText =
          'position:fixed;right:14px;top:14px;z-index:2147483647;font:700 26px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#fff;background:rgba(0,0,0,0.7);padding:4px 10px;border-radius:4px';
        document.body.appendChild(el);
      }, `t=${t.toFixed(2)}s`);
      await page.screenshot({path: path.join(framesDir, `${String(i).padStart(3, '0')}.png`)});
      await page.evaluate(() => document.getElementById('__td_stamp')?.remove());
    }

    const cols = Math.min(times.length, Number(opt('cols', '3')));
    const rows = Math.ceil(times.length / cols);
    const tw = Math.round(W * 0.45);
    const th = Math.round(H * 0.45);
    const sheetPath = outPath.endsWith('.png') ? outPath : outPath.replace(/\.mp4$/i, '') + '-sheet.png';
    await runFfmpeg([
      '-loglevel', 'error', '-y',
      '-framerate', '1',
      '-i', path.join(framesDir, '%03d.png'),
      '-vf', `scale=${tw}:${th},tile=${cols}x${rows}:padding=6:color=0x262930`,
      '-frames:v', '1',
      sheetPath,
    ]);
    console.log(`→ ${sheetPath} (${times.length} frames in ${framesDir})`);
  } else if (stillArg !== undefined) {
    await draw(Number(stillArg));
    await page.screenshot({path: outPath});
    console.log(`→ ${outPath}`);
  } else {
    const fps = Number(opt('fps', info.fps || 60));
    const from = Number(opt('from', '0'));
    const totalFrames = Math.max(1, Math.round((end - from) * fps));
    const crf = String(opt('crf', '16'));

    const ff = spawn(
      FFMPEG,
      [
        '-loglevel', 'error', '-y',
        '-f', 'image2pipe', '-framerate', String(fps), '-i', '-',
        // Pad to even dimensions so odd viewport*dpr sizes (e.g. 1366x768 @ 1.5) never fail libx264 yuv420p.
        '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2',
        '-c:v', 'libx264', '-preset', 'slow', '-crf', crf,
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
        outPath,
      ],
      {stdio: ['pipe', 'inherit', 'inherit']},
    );

    let ffError = null;
    const ffDone = new Promise((resolve, reject) => {
      ff.on('error', (err) => {
        ffError = new Error(`Failed to launch ${FFMPEG}: ${err.message}`);
        reject(ffError);
      });
      ff.on('close', (code) => {
        if (code === 0) resolve();
        else {
          ffError = new Error(`${FFMPEG} exited with code ${code}`);
          reject(ffError);
        }
      });
    });
    // Prevent unhandledRejection if ffmpeg dies mid-loop before we await ffDone.
    ffDone.catch(() => {});
    ff.stdin.on('error', () => {});

    const t0 = Date.now();
    for (let i = 0; i < totalFrames; i++) {
      if (ffError) throw ffError;
      await draw(from + i / fps);
      const buf = await page.screenshot({type: 'jpeg', quality: 96});
      if (ffError) throw ffError;
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if (i % fps === 0) {
        process.stdout.write(`\r${i}/${totalFrames} frames  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
      }
    }
    ff.stdin.end();
    await ffDone;
    console.log(`\r${totalFrames}/${totalFrames} frames  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    console.log(`→ ${outPath}`);
  }
} finally {
  await browser.close();
}
