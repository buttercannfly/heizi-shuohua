import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SCRIPTS_DIR = path.join(REPO_ROOT, 'skills', 'heizi-shuohua', 'scripts');

test('probe-code.mjs outputs valid metrics on repo scripts', () => {
  const res = spawnSync(
    process.execPath,
    [path.join(SCRIPTS_DIR, 'probe-code.mjs'), '--path', REPO_ROOT, '--json'],
    { encoding: 'utf8' },
  );
  assert.equal(res.status, 0, res.stderr);
  const data = JSON.parse(res.stdout);
  assert.equal(data.mode, 'code');
  assert.ok(data.totals.sourceFiles >= 10, `expected >=10 source files, got ${data.totals.sourceFiles}`);
  assert.ok(data.totals.testFiles >= 1, `expected >=1 test file, got ${data.totals.testFiles}`);
});

test('probe-idea.mjs flags buzzword bloat and missing business pillars', () => {
  const res = spawnSync(
    process.execPath,
    [
      path.join(SCRIPTS_DIR, 'probe-idea.mjs'),
      '--text',
      'A next-generation AI-powered enterprise SaaS platform to empower workflows seamlessly.',
      '--json',
    ],
    { encoding: 'utf8' },
  );
  assert.equal(res.status, 0, res.stderr);
  const data = JSON.parse(res.stdout);
  assert.equal(data.mode, 'idea');
  assert.ok(data.stats.aiSlopScore >= 50, `expected high aiSlopScore, got ${data.stats.aiSlopScore}`);
  assert.ok(data.stats.buzzwordsHit.includes('empower'));
  assert.ok(Array.isArray(data.pillarChecks) && data.pillarChecks.length === 6);
});

test('render-card.mjs generates all 4 deliverables referencing buttercannfly/heizi-shuohua', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'heizi-render-test-'));
  try {
    const res = spawnSync(
      process.execPath,
      [
        path.join(SCRIPTS_DIR, 'render-card.mjs'),
        '--input',
        path.join(REPO_ROOT, 'examples', 'self-roast-verdict.json'),
        '--out-dir',
        tmpDir,
      ],
      { encoding: 'utf8' },
    );
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.ok, true);
    const html = fs.readFileSync(out.outputs.html, 'utf8');
    const md = fs.readFileSync(out.outputs.md, 'utf8');
    const ascii = fs.readFileSync(out.outputs.ascii, 'utf8');
    assert.match(html, /buttercannfly\/heizi-shuohua/);
    assert.match(md, /buttercannfly\/heizi-shuohua/);
    assert.match(ascii, /npx skills add buttercannfly\/heizi-shuohua/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('publish-report.mjs privacy gate blocks code-mode upload without --confirm-upload', () => {
  const res = spawnSync(
    process.execPath,
    [
      path.join(SCRIPTS_DIR, 'publish-report.mjs'),
      '--input',
      path.join(REPO_ROOT, 'examples', 'self-roast-verdict.json'),
      '--json',
    ],
    { encoding: 'utf8' },
  );
  assert.equal(res.status, 3, `expected exit code 3, got ${res.status}: ${res.stderr}`);
  const data = JSON.parse(res.stdout);
  assert.equal(data.ok, false);
  assert.equal(data.blockedByPrivacyGate, true);
});
