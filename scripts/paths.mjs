// Cross-platform paths and browser launch flags for build & capture scripts.
// Override any binary or directory via environment variables:
//   FFMPEG, FFPROBE, CHROMIUM, TEARDOWN_DEPS, TEARDOWN_OUT

import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LIB_DIR = path.join(ROOT, 'lib');

export const FFMPEG = process.env.FFMPEG || 'ffmpeg';
export const FFPROBE = process.env.FFPROBE || 'ffprobe';

export const DEPS = process.env.TEARDOWN_DEPS || path.join(ROOT, 'node_modules');
export const CHROMIUM = process.env.CHROMIUM || undefined;

// Platform-appropriate WebGL GPU flags for headless Chromium.
export const CHROMIUM_ARGS = [
  ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
  ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
  ...(process.platform === 'linux' ? ['--use-gl=angle', '--enable-unsafe-swiftshader'] : []),
  '--force_high_performance_gpu',
  '--ignore-gpu-blocklist',
  '--enable-gpu-rasterization',
  '--enable-webgl',
  '--hide-scrollbars',
];

export const OUT = path.resolve(process.env.TEARDOWN_OUT || 'teardown-out');
export const DIST = path.join(OUT, 'dist');

export const fromDeps = (id) => createRequire(path.join(DEPS, '_resolve.js'))(id);

export const playwright = () => {
  try {
    return fromDeps('playwright');
  } catch {
    throw new Error(
      `Playwright not found in ${DEPS}. Run "npm install && npx playwright install chromium" in ${ROOT}.`,
    );
  }
};
