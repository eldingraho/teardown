import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = path.join(ROOT, 'scripts', 'build.mjs');

/** Create a valid binary GLB 2.0 file with an optional padding payload to test >750 KB models. */
function writeMinimalGlb(filePath, extraBytes = 0) {
  const jsonText = JSON.stringify({asset: {version: '2.0'}, scene: 0, scenes: [{nodes: []}]});
  const jsonBytes = Buffer.from(jsonText, 'utf8');
  const jPad = (4 - (jsonBytes.length % 4)) % 4;
  const paddedJson = Buffer.concat([jsonBytes, Buffer.alloc(jPad, 0x20)]);

  const chunks = [];
  const jHdr = Buffer.alloc(8);
  jHdr.writeUInt32LE(paddedJson.length, 0);
  jHdr.writeUInt32LE(0x4e4f534a, 4); // "JSON"
  chunks.push(jHdr, paddedJson);

  if (extraBytes > 0) {
    const bLen = Math.ceil(extraBytes / 4) * 4;
    const bHdr = Buffer.alloc(8);
    bHdr.writeUInt32LE(bLen, 0);
    bHdr.writeUInt32LE(0x004e4942, 4); // "BIN\0"
    chunks.push(bHdr, Buffer.alloc(bLen, 0));
  }

  const bodyLen = chunks.reduce((s, c) => s + c.length, 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // "glTF"
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + bodyLen, 8);
  fs.writeFileSync(filePath, Buffer.concat([header, ...chunks]));
}

test('SKILL.md frontmatter is valid strict YAML with required name and description', () => {
  const md = fs.readFileSync(path.join(ROOT, 'SKILL.md'), 'utf8');
  const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  assert.ok(match, 'SKILL.md must begin with YAML frontmatter delimited by ---');
  const yaml = match[1];

  // Validate with Ruby Psych if available (strict YAML 1.2 parser)
  const ruby = spawnSync(
    'ruby',
    ['-ryaml', '-rjson', '-e', 'puts JSON.generate(YAML.safe_load(STDIN.read))'],
    {input: yaml, encoding: 'utf8'},
  );
  if (ruby.status === 0) {
    const parsed = JSON.parse(ruby.stdout);
    assert.equal(parsed.name, 'teardown');
    assert.equal(typeof parsed.description, 'string');
    assert.ok(parsed.description.length > 40);
  } else {
    assert.match(yaml, /^name:\s+teardown$/m);
    assert.match(yaml, /^description:\s+>-/m);
  }
});

test('build.mjs bundles both Mode 1 and Mode 2 examples into offline HTML', () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'teardown-test-'));
  try {
    execFileSync(process.execPath, [BUILD], {
      cwd: ROOT,
      env: {...process.env, TEARDOWN_OUT: tmpOut},
      stdio: 'pipe',
    });

    for (const name of ['mode1-existing-page', 'mode2-full-chrome']) {
      const htmlPath = path.join(tmpOut, 'dist', `${name}.html`);
      assert.ok(fs.existsSync(htmlPath), `expected ${htmlPath}`);
      const html = fs.readFileSync(htmlPath, 'utf8');
      assert.ok(html.startsWith('<!doctype html>'));
      assert.ok(html.includes('<script type="module">'));
      const closes = html.match(/<\/script>/gi) || [];
      assert.equal(closes.length, 1, `unexpected extra </script> tag in ${name}.html`);
      assert.ok(html.length < 1_500_000, `${name}.html unexpectedly large: ${html.length} bytes`);
    }
  } finally {
    fs.rmSync(tmpOut, {recursive: true, force: true});
  }
});

test('build.mjs --glb inlines large (>1 MB) GLBs by default for file:// and supports --external & .GLB', () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'teardown-glb-'));
  const bigGlb = path.join(tmpOut, 'LARGE_PART.GLB');
  writeMinimalGlb(bigGlb, 1_100_000);
  try {
    // Default: inlined so opening from file:// never hits CORS fetch failures
    execFileSync(process.execPath, [BUILD, '--glb', bigGlb, '--title', 'Sample <Part>'], {
      cwd: ROOT,
      env: {...process.env, TEARDOWN_OUT: tmpOut},
      stdio: 'pipe',
    });
    const inlinedHtml = path.join(tmpOut, 'dist', 'LARGE_PART-teardown.html');
    assert.ok(fs.existsSync(inlinedHtml));
    const html = fs.readFileSync(inlinedHtml, 'utf8');
    assert.ok(html.includes('<title>Sample &lt;Part&gt;</title>'), 'title must be HTML-escaped');
    assert.ok(!fs.existsSync(path.join(tmpOut, 'dist', 'LARGE_PART.GLB')), 'must inline by default');
    assert.ok(html.length > 1_400_000, 'inlined 1.1 MB GLB should be embedded in HTML');

    // Opt-in --external: emits sidecar asset for HTTP serving
    execFileSync(
      process.execPath,
      [BUILD, '--glb', bigGlb, '--name', 'ext-test', '--external'],
      {
        cwd: ROOT,
        env: {...process.env, TEARDOWN_OUT: tmpOut},
        stdio: 'pipe',
      },
    );
    assert.ok(fs.existsSync(path.join(tmpOut, 'dist', 'ext-test.html')));
    assert.ok(fs.existsSync(path.join(tmpOut, 'dist', 'LARGE_PART.GLB')));
  } finally {
    fs.rmSync(tmpOut, {recursive: true, force: true});
  }
});

test('mode2-full-chrome timeline.json defines non-empty beats', () => {
  const tl = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'examples', 'mode2-full-chrome', 'timeline.json'), 'utf8'),
  );
  assert.ok(Number.isFinite(tl.duration) && tl.duration > 0);
  assert.ok(Array.isArray(tl.beats) && tl.beats.length >= 4);
  for (const b of tl.beats) {
    assert.ok(typeof b.t === 'number' && b.t >= 0 && b.t <= tl.duration);
    assert.ok(typeof b.name === 'string' && b.name.length > 0);
  }
});
