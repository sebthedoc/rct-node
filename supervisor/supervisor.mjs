// Immutable A/B Agent Supervisor for rct-node.
//
// Lives in the read-only container image (/app/supervisor/supervisor.mjs) so a
// broken agent update can never corrupt the updater, rollback logic, or config UI.
//
// Writable state stays strictly inside <DATA_DIR>/agent/:
//   slots/<sha256>/        extracted bundle
//   current                symlink -> slots/<sha256>
//   state.json             { current, previous, lastGood, badVersions, ... }
//   supervisor-status.json read-only snapshot for config-ui
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DATA_DIR = process.env.RCT_DATA_DIR || '/data';
const AGENT_ROOT = path.join(DATA_DIR, 'agent');
const SLOTS_DIR = path.join(AGENT_ROOT, 'slots');
const CURRENT_LINK = path.join(AGENT_ROOT, 'current');
const STATE_FILE = path.join(AGENT_ROOT, 'state.json');
const STATUS_FILE = path.join(AGENT_ROOT, 'supervisor-status.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

const CHECK_INTERVAL_MS = Number(process.env.RCT_UPDATE_CHECK_MS || 5 * 60_000);
const HEALTH_WINDOW_MS = Number(process.env.RCT_HEALTH_WINDOW_MS || 30_000);

export function ensureDirs(agentRoot = AGENT_ROOT) {
  fs.mkdirSync(path.join(agentRoot, 'slots'), { recursive: true });
}

export function loadState(stateFile = STATE_FILE) {
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch {
    return {
      current: null,
      previous: null,
      lastGood: null,
      badVersions: [],
      lastStatus: 'idle',
      lastError: '',
      lastCheckAt: null,
    };
  }
}

export function saveState(state, stateFile = STATE_FILE, statusFile = STATUS_FILE) {
  const payload = JSON.stringify(state, null, 2);
  const tmp = `${stateFile}.tmp`;
  fs.writeFileSync(tmp, payload, { mode: 0o600 });
  fs.renameSync(tmp, stateFile);
  if (statusFile) {
    fs.writeFileSync(statusFile, JSON.stringify({
      current: state.current,
      previous: state.previous,
      lastGood: state.lastGood,
      badVersionsCount: (state.badVersions || []).length,
      lastStatus: state.lastStatus,
      lastError: state.lastError || '',
      lastCheckAt: state.lastCheckAt,
      updatedAt: new Date().toISOString(),
    }, null, 2), { mode: 0o644 });
  }
}

export function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

export function atomicSwitchSymlink(targetDir, linkPath = CURRENT_LINK) {
  const tmpLink = `${linkPath}.tmp.${process.pid}`;
  try { fs.unlinkSync(tmpLink); } catch { /* ignore */ }
  fs.symlinkSync(targetDir, tmpLink, 'dir');
  fs.renameSync(tmpLink, linkPath);
}

/**
 * Install an archive into slots/<expectedSha>/ only if its SHA-256 matches.
 * Never touches `current` until extraction succeeds cleanly.
 */
export function installBundleArchive(archivePath, expectedSha, { slotsDir = SLOTS_DIR } = {}) {
  const sha = String(expectedSha || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sha)) throw new Error('Invalid expected SHA-256 digest');
  const actual = sha256File(archivePath);
  if (actual !== sha) throw new Error(`SHA-256 mismatch: expected ${sha}, got ${actual}`);

  const finalDir = path.join(slotsDir, sha);
  if (fs.existsSync(finalDir)) return finalDir;

  const tmpDir = path.join(slotsDir, `${sha}.tmp.${process.pid}`);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });
  try {
    execFileSync('tar', ['-xzf', archivePath, '-C', tmpDir], { timeout: 60_000 });
    fs.renameSync(tmpDir, finalDir);
  } catch (err) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }
  return finalDir;
}

/**
 * Keep only `current`, `previous`, and `lastGood` slots to prevent disk bloat.
 */
export function pruneOldSlots(state, { slotsDir = SLOTS_DIR } = {}) {
  const keep = new Set([state.current, state.previous, state.lastGood].filter(Boolean));
  let removed = 0;
  try {
    for (const entry of fs.readdirSync(slotsDir)) {
      if (keep.has(entry)) continue;
      fs.rmSync(path.join(slotsDir, entry), { recursive: true, force: true });
      removed += 1;
    }
  } catch { /* ignore */ }
  return removed;
}

/**
 * Roll back from a bad slot to `previous` (or `lastGood`), recording the bad sha.
 */
export function rollbackState(state, { agentRoot = AGENT_ROOT, slotsDir = SLOTS_DIR, reason = 'health check failed' } = {}) {
  const bad = state.current;
  if (bad && !state.badVersions.includes(bad)) {
    state.badVersions = [...state.badVersions, bad].slice(-50);
  }
  const target = state.previous && state.previous !== bad && fs.existsSync(path.join(slotsDir, state.previous))
    ? state.previous
    : (state.lastGood && state.lastGood !== bad && fs.existsSync(path.join(slotsDir, state.lastGood)) ? state.lastGood : null);

  state.lastStatus = target ? 'rolled_back' : 'no_good_slot';
  state.lastError = String(reason || '').slice(0, 300);
  if (target) {
    state.current = target;
    state.previous = null;
    atomicSwitchSymlink(path.join(slotsDir, target), path.join(agentRoot, 'current'));
  }
  return { rolledBackTo: target, bad };
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return { serverUrl: process.env.RCT_SERVER_URL || '', token: '' };
  }
}

async function fetchLatestBundle(cfg, state) {
  if (!cfg.serverUrl || !cfg.token) return null;
  const metaUrl = `${cfg.serverUrl.replace(/\/+$/, '')}/api/agent-bundle/meta`;
  const res = await fetch(metaUrl, {
    headers: { authorization: `Bearer ${cfg.token}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return null;
  const meta = await res.json();
  const sha = String(meta.sha256 || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sha)) return null;
  if (sha === state.current || state.badVersions.includes(sha)) return null;

  const bundleUrl = meta.url
    ? new URL(meta.url, cfg.serverUrl).toString()
    : `${cfg.serverUrl.replace(/\/+$/, '')}/api/agent-bundle.tgz`;
  const tgzRes = await fetch(bundleUrl, {
    headers: { authorization: `Bearer ${cfg.token}` },
    signal: AbortSignal.timeout(60_000),
  });
  if (!tgzRes.ok) throw new Error(`Bundle download failed: HTTP ${tgzRes.status}`);

  const tmpArchive = path.join(SLOTS_DIR, `${sha}.download.tgz`);
  const buf = Buffer.from(await tgzRes.arrayBuffer());
  fs.writeFileSync(tmpArchive, buf);
  try {
    installBundleArchive(tmpArchive, sha);
    return sha;
  } finally {
    fs.rmSync(tmpArchive, { force: true });
  }
}

function runLoop() {
  ensureDirs();
  const state = loadState();
  let child = null;
  let healthTimer = null;
  let shuttingDown = false;

  const stopChild = () => new Promise((resolve) => {
    if (healthTimer) { clearTimeout(healthTimer); healthTimer = null; }
    if (!child) return resolve();
    const proc = child;
    child = null;
    proc.once('exit', () => resolve());
    proc.kill('SIGTERM');
    setTimeout(() => { try { proc.kill('SIGKILL'); } catch { /* ignore */ } }, 5000).unref();
  });

  const startCurrent = () => {
    if (!state.current) return;
    const slotDir = path.join(SLOTS_DIR, state.current);
    const entry = path.join(slotDir, process.env.RCT_AGENT_ENTRY || 'src/index.js');
    if (!fs.existsSync(entry)) {
      rollbackState(state, { reason: `Missing entry ${entry}` });
      saveState(state);
      return;
    }

    const cfg = readConfig();
    state.lastStatus = 'starting';
    saveState(state);

    const startedSha = state.current;
    const proc = spawn(process.execPath, [entry], {
      cwd: slotDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        RCT_SERVER_URL: cfg.serverUrl || process.env.RCT_SERVER_URL || '',
        RCT_AGENT_TOKEN: cfg.token || '',
        RCT_NODE_KIND: 'contributor',
      },
    });
    child = proc;

    healthTimer = setTimeout(() => {
      if (child === proc && state.current === startedSha) {
        state.lastGood = startedSha;
        state.lastStatus = 'healthy';
        state.lastError = '';
        pruneOldSlots(state);
        saveState(state);
        console.log(`[supervisor] Slot ${startedSha.slice(0, 12)} promoted to lastGood`);
      }
    }, HEALTH_WINDOW_MS);

    proc.once('exit', (code, signal) => {
      if (healthTimer) { clearTimeout(healthTimer); healthTimer = null; }
      if (shuttingDown || child !== proc) return;
      child = null;
      if (state.lastGood !== startedSha) {
        const res = rollbackState(state, { reason: `Exited during health window (code=${code}, signal=${signal})` });
        saveState(state);
        console.warn(`[supervisor] Rolled back bad slot ${res.bad?.slice(0, 12)} -> ${res.rolledBackTo?.slice(0, 12) || 'none'}`);
        if (res.rolledBackTo) startCurrent();
      } else {
        state.lastStatus = 'restarting';
        state.lastError = `Exited unexpectedly (code=${code}, signal=${signal})`;
        saveState(state);
        setTimeout(() => { if (!shuttingDown) startCurrent(); }, 3000);
      }
    });
  };

  const checkForUpdate = async () => {
    const cfg = readConfig();
    state.lastCheckAt = new Date().toISOString();
    if (!cfg.serverUrl || !cfg.token) {
      state.lastStatus = state.current ? state.lastStatus : 'waiting_for_token';
      saveState(state);
      return;
    }
    try {
      const nextSha = await fetchLatestBundle(cfg, state);
      if (!nextSha) {
        saveState(state);
        return;
      }
      console.log(`[supervisor] Switching to new verified slot ${nextSha.slice(0, 12)}`);
      await stopChild();
      state.previous = state.current;
      state.current = nextSha;
      atomicSwitchSymlink(path.join(SLOTS_DIR, nextSha));
      saveState(state);
      startCurrent();
    } catch (err) {
      state.lastError = String(err.message || err).slice(0, 300);
      saveState(state);
      console.warn(`[supervisor] Update check skipped: ${state.lastError}`);
    }
  };

  const shutdown = async () => {
    shuttingDown = true;
    await stopChild();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  saveState(state);
  if (state.current) startCurrent();
  checkForUpdate();
  // Deliberately ref'd: with no token there is no child, and this timer is what
  // keeps the supervisor (and so the container, via `wait -n`) running.
  setInterval(checkForUpdate, CHECK_INTERVAL_MS);
  console.log('[supervisor] Running immutable A/B agent supervisor');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runLoop();
}
