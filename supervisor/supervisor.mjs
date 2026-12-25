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
import os from 'node:os';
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
const CHECKIN_MS = Number(process.env.RCT_CHECKIN_MS || 30_000);
const UI_URL = `http://127.0.0.1:${process.env.RCT_CONFIG_PORT || 4191}/api/status`;
// The agent's npm packages live in the read-only image; the bundle has none.
const AGENT_DEPS = process.env.RCT_AGENT_DEPS || '/app/agent-deps/node_modules';
const IDENTITY_FILE = path.join(DATA_DIR, 'identity.json');

/** A node that is no longer approved runs nothing of ours: kill every job's process group. */
export function killJobs(workspace = process.env.RCT_WORKSPACE || '/workspace') {
  let ids = [];
  try { ids = fs.readdirSync(path.join(workspace, 'jobs')); } catch { return; }
  for (const id of ids) {
    const dir = path.join(workspace, 'jobs', id);
    try {
      if (!fs.existsSync(path.join(dir, 'exit'))) {
        const { pid } = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
        if (pid > 1) process.kill(-pid, 'SIGKILL');
      }
    } catch { /* already gone */ }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** This node's own id and secret, made on first start and kept in the data volume. */
export function loadIdentity(file = IDENTITY_FILE) {
  try {
    const found = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (found.nodeId && found.secret) return found;
  } catch { /* first start */ }
  const made = { nodeId: `swarm-${crypto.randomUUID()}`, secret: `rctn_${crypto.randomBytes(32).toString('hex')}` };
  fs.writeFileSync(file, JSON.stringify(made), { mode: 0o600 });
  return made;
}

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
      work: state.enrollment === 'approved' ? state.work || null : null,
      lastCheckAt: state.lastCheckAt,
      enrollment: state.enrollment || null,
      code: state.code || null,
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

const base = (cfg) => cfg.serverUrl.replace(/\/+$/, '');

// New on every start: a machine its owner deleted may ask again only when somebody starts it again.
const START_ID = crypto.randomUUID();

/** Tell the relay we are here; it answers pending, approved or rejected. */
export async function checkIn(cfg, identity, info) {
  const res = await fetch(`${base(cfg)}/api/swarm/checkin`, {
    method: 'POST',
    headers: { authorization: `Bearer ${identity.secret}`, 'content-type': 'application/json' },
    body: JSON.stringify({ nodeId: identity.nodeId, invite: cfg.token || undefined, start: START_ID, info }),
    signal: AbortSignal.timeout(15_000),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `Check-in refused: HTTP ${res.status}`);
  return out;
}

/** What is known without asking anybody: never send the owner an empty card. */
export function basicInfo(agent) {
  const totalMb = Math.round(os.totalmem() / 1048576);
  const freeMb = Math.round(os.freemem() / 1048576);
  return {
    hostname: os.hostname(),
    platform: [os.platform(), os.release(), process.env.RCT_ENGINE].filter(Boolean).join(' '),
    arch: os.arch(),
    resources: {
      cpu: { cores: os.availableParallelism(), model: os.cpus()[0]?.model || '', loadAvg1m: os.loadavg()[0] },
      memory: { totalMb, freeMb, usedMb: totalMb - freeMb },
    },
    versions: { image: process.env.RCT_IMAGE_VERSION || '', node: process.versions.node, agent: agent || '' },
  };
}

async function localInfo(agent) {
  const basic = basicInfo(agent);
  try {
    const res = await fetch(UI_URL, { signal: AbortSignal.timeout(10_000) });
    const { config, resources, subscriptions, versions } = await res.json();
    return {
      ...basic,
      label: config.label,
      resources,
      subscriptions,
      versions: { ...versions, agent: agent || '' },
    };
  } catch (err) {
    console.warn(`[supervisor] Sending basic facts only, the local page did not answer: ${err.message}`);
    return { ...basic, label: readConfig().label || basic.hostname };
  }
}

async function fetchLatestBundle(cfg, identity, state) {
  const get = (route, ms) => fetch(`${base(cfg)}${route}`, {
    headers: { authorization: `Bearer ${identity.secret}` },
    signal: AbortSignal.timeout(ms),
  });
  const res = await get('/api/swarm/agent-bundle/version', 15_000);
  if (!res.ok) return null;
  const sha = String((await res.json()).sha || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sha)) return null;
  if (sha === state.current || state.badVersions.includes(sha)) return null;

  const tgzRes = await get('/api/swarm/agent-bundle', 60_000);
  if (!tgzRes.ok) throw new Error(`Bundle download failed: HTTP ${tgzRes.status}`);

  const tmpArchive = path.join(SLOTS_DIR, `${sha}.download.tgz`);
  fs.writeFileSync(tmpArchive, Buffer.from(await tgzRes.arrayBuffer()));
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
  const identity = loadIdentity();
  state.code = identity.nodeId.slice(6, 14);
  state.enrollment = null;
  try {
    fs.rmSync(path.join(AGENT_ROOT, 'node_modules'), { force: true });
    fs.symlinkSync(AGENT_DEPS, path.join(AGENT_ROOT, 'node_modules'), 'dir');
  } catch (err) {
    console.warn(`[supervisor] Cannot link the agent packages: ${err.message}`);
  }
  let child = null;
  let lastBundleCheck = 0;
  let busy = false;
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
    if (!state.current || child || state.enrollment !== 'approved') return;
    const slotDir = path.join(SLOTS_DIR, state.current);
    const entry = path.join(slotDir, process.env.RCT_AGENT_ENTRY || 'agent/src/index.js');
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
        RCT_AGENT_ID: identity.nodeId,
        RCT_AGENT_TOKEN: identity.secret,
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

  // One round: check in, and only when approved fetch and run the agent.
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const cfg = readConfig();
      if (!cfg.serverUrl) return;
      const answer = await checkIn(cfg, identity, await localInfo(state.current));
      state.enrollment = answer.status;
      // What this node works for, in the relay's words: shown on the local page only.
      state.work = answer.work && typeof answer.work === 'object' ? answer.work : null;
      state.lastError = '';
      if (state.enrollment !== 'approved') {
        await stopChild();
        killJobs();
        state.lastStatus = state.enrollment === 'rejected' ? 'rejected' : 'waiting_for_approval';
        lastBundleCheck = 0;
        return;
      }
      if (Date.now() - lastBundleCheck >= CHECK_INTERVAL_MS) {
        lastBundleCheck = Date.now();
        state.lastCheckAt = new Date().toISOString();
        const nextSha = await fetchLatestBundle(cfg, identity, state);
        if (nextSha) {
          console.log(`[supervisor] Switching to new verified slot ${nextSha.slice(0, 12)}`);
          await stopChild();
          state.previous = state.current;
          state.current = nextSha;
          atomicSwitchSymlink(path.join(SLOTS_DIR, nextSha));
        }
      }
      startCurrent();
    } catch (err) {
      state.lastError = String(err.message || err).slice(0, 300);
      if (!state.enrollment) state.lastStatus = 'not_joined';
      console.warn(`[supervisor] ${state.lastError}`);
    } finally {
      saveState(state);
      busy = false;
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
  setTimeout(tick, 2000);
  // Deliberately ref'd: with no approval there is no child, and this timer is what
  // keeps the supervisor (and so the container, via `wait -n`) running.
  setInterval(tick, CHECKIN_MS);
  console.log('[supervisor] Running immutable A/B agent supervisor');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runLoop();
}
