import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  ensureDirs,
  loadState,
  saveState,
  sha256File,
  installBundleArchive,
  atomicSwitchSymlink,
  rollbackState,
  pruneOldSlots,
} from './supervisor.mjs';

function makeArchive(tmpRoot, name, content) {
  const srcDir = path.join(tmpRoot, `src-${name}`);
  fs.mkdirSync(path.join(srcDir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(srcDir, 'src', 'index.js'), content);
  const tgz = path.join(tmpRoot, `${name}.tgz`);
  execFileSync('tar', ['-czf', tgz, '-C', srcDir, '.']);
  return { tgz, sha: sha256File(tgz) };
}

test('installBundleArchive verifies SHA-256 and rejects tampered archives', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rct-sup-'));
  try {
    const agentRoot = path.join(tmp, 'agent');
    ensureDirs(agentRoot);
    const slotsDir = path.join(agentRoot, 'slots');
    const good = makeArchive(tmp, 'good', 'console.log("ok")');

    assert.throws(() => installBundleArchive(good.tgz, '0'.repeat(64), { slotsDir }), /SHA-256 mismatch/);
    const installed = installBundleArchive(good.tgz, good.sha, { slotsDir });
    assert.ok(fs.existsSync(path.join(installed, 'src', 'index.js')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('A/B switch, rollback to previous, badVersions tracking, and slot pruning', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rct-sup-'));
  try {
    const agentRoot = path.join(tmp, 'agent');
    ensureDirs(agentRoot);
    const slotsDir = path.join(agentRoot, 'slots');
    const stateFile = path.join(agentRoot, 'state.json');
    const currentLink = path.join(agentRoot, 'current');

    const v1 = makeArchive(tmp, 'v1', 'console.log("v1")');
    const v2 = makeArchive(tmp, 'v2', 'process.exit(1)');
    const v3 = makeArchive(tmp, 'v3', 'console.log("v3")');
    installBundleArchive(v1.tgz, v1.sha, { slotsDir });
    installBundleArchive(v2.tgz, v2.sha, { slotsDir });
    installBundleArchive(v3.tgz, v3.sha, { slotsDir });

    const state = loadState(stateFile);
    state.current = v1.sha;
    state.lastGood = v1.sha;
    atomicSwitchSymlink(path.join(slotsDir, v1.sha), currentLink);

    // Switch to bad v2, then roll back
    state.previous = v1.sha;
    state.current = v2.sha;
    atomicSwitchSymlink(path.join(slotsDir, v2.sha), currentLink);

    const rb = rollbackState(state, { agentRoot, slotsDir, reason: 'crashed' });
    assert.equal(rb.bad, v2.sha);
    assert.equal(rb.rolledBackTo, v1.sha);
    assert.equal(state.current, v1.sha);
    assert.ok(state.badVersions.includes(v2.sha));
    assert.equal(fs.readlinkSync(currentLink), path.join(slotsDir, v1.sha));

    // Add v3 as previous and prune so v2 is removed
    state.previous = v3.sha;
    const removed = pruneOldSlots(state, { slotsDir });
    assert.equal(removed, 1);
    assert.equal(fs.existsSync(path.join(slotsDir, v2.sha)), false);
    assert.equal(fs.existsSync(path.join(slotsDir, v1.sha)), true);
    saveState(state, stateFile, null);
    assert.equal(loadState(stateFile).current, v1.sha);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('supervisor stays running while it waits for a token', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rct-sup-'));
  const script = fileURLToPath(new URL('./supervisor.mjs', import.meta.url));
  const proc = spawn(process.execPath, [script], { env: { ...process.env, RCT_DATA_DIR: tmp }, stdio: 'ignore' });
  try {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(proc.exitCode, null);
  } finally {
    proc.kill('SIGKILL');
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
