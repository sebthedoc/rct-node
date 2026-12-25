import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { benchmark } from './bench.mjs';
import { createJobs, coresFor } from './jobs.mjs';
import { createHistory } from './history.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.RCT_DATA_DIR || path.join(os.homedir(), '.rct-node');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const PORT = Number(process.env.RCT_CONFIG_PORT || 4191);
const HOST = process.env.RCT_CONFIG_HOST || '0.0.0.0';

fs.mkdirSync(DATA_DIR, { recursive: true });

function decodeJoinToken(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (!s.startsWith('rctswarm_')) return null;
  try {
    const json = Buffer.from(s.slice('rctswarm_'.length), 'base64url').toString('utf8');
    const obj = JSON.parse(json);
    if (!obj || typeof obj !== 'object') return null;
    const serverUrl = typeof obj.u === 'string' && obj.u.trim() ? obj.u.trim().replace(/\/+$/, '') : '';
    const token = typeof obj.t === 'string' && obj.t.trim() ? obj.t.trim() : '';
    const label = typeof obj.l === 'string' ? obj.l.trim() : '';
    if (!serverUrl || !token) return null;
    return { serverUrl, token, label };
  } catch {
    return null;
  }
}

function readConfig() {
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    const joined = decodeJoinToken(process.env.RCT_JOIN_TOKEN);
    return {
      serverUrl: joined?.serverUrl || process.env.RCT_SERVER_URL || 'https://remote.quantitative.fi',
      token: joined?.token || '',
      label: joined?.label || '',
      maxCpuPercent: null,
      maxRamMb: null,
    };
  }
}

function writeConfig(next) {
  const safe = {
    serverUrl: String(next.serverUrl || 'https://remote.quantitative.fi').trim().replace(/\/+$/, ''),
    token: String(next.token || '').trim(),
    label: String(next.label || '').trim(),
    maxCpuPercent: next.maxCpuPercent === null || next.maxCpuPercent === '' ? null : Number(next.maxCpuPercent),
    maxRamMb: next.maxRamMb === null || next.maxRamMb === '' ? null : Number(next.maxRamMb),
    pause: ['drain', 'now'].includes(next.pause) ? next.pause : '',
    updatedAt: new Date().toISOString(),
  };
  // In one step: the agent reads it at any moment.
  fs.writeFileSync(`${CONFIG_FILE}.tmp`, JSON.stringify(safe, null, 2), { mode: 0o600 });
  fs.renameSync(`${CONFIG_FILE}.tmp`, CONFIG_FILE);
  return safe;
}

function safePublicConfig(cfg) {
  return {
    serverUrl: cfg.serverUrl,
    hasToken: Boolean(cfg.token),
    tokenHint: cfg.token ? `…${cfg.token.slice(-4)}` : '',
    label: cfg.label || os.hostname(),
    maxCpuPercent: cfg.maxCpuPercent ?? null,
    maxRamMb: cfg.maxRamMb ?? null,
    pause: cfg.pause || '',
    updatedAt: cfg.updatedAt || null,
  };
}

function readCgroupMemoryLimitMb() {
  const candidates = [
    '/sys/fs/cgroup/memory.max',
    '/sys/fs/cgroup/memory/memory.limit_in_bytes',
  ];
  for (const file of candidates) {
    try {
      const val = fs.readFileSync(file, 'utf8').trim();
      if (!val || val === 'max') return null;
      const bytes = Number(val);
      // Ignore kernel "unlimited" sentinel values (> 1 PiB)
      if (!Number.isFinite(bytes) || bytes > 1e15) return null;
      return Math.round(bytes / (1024 * 1024));
    } catch {
      // ignore
    }
  }
  return null;
}

const TELEMETRY_INTERVAL_MS = Number(process.env.RCT_TELEMETRY_INTERVAL_MS || 5_000);
const WORKSPACE_DIR = process.env.RCT_WORKSPACE || '/workspace';

// Nothing slow is ever awaited by a request: a tool that hangs must not take
// the page, and with it what this node reports about itself, down with it.
function run(cmd, args, timeout) {
  return new Promise((resolve) => {
    execFile(cmd, args, { encoding: 'utf8', timeout, killSignal: 'SIGKILL' }, (err, out) => resolve(err ? '' : out));
  });
}

const sizes = new Map(); // path → MB, measured in the background
function readDirSizeMb(targetPath) {
  run('du', ['-sk', targetPath], 30_000).then((out) => {
    const kb = Number(out.trim().split(/\s+/)[0]) || 0;
    if (kb) sizes.set(targetPath, Math.round((kb / 1024) * 10) / 10);
  });
  return sizes.get(targetPath) || 0;
}

function readDiskStats(targetPath = '/') {
  try {
    const out = execFileSync('df', ['-Pk', targetPath], { encoding: 'utf8', timeout: 2000 });
    const lines = out.trim().split('\n');
    const parts = lines[lines.length - 1].trim().split(/\s+/);
    const totalKb = Number(parts[1]) || 0;
    const usedKb = Number(parts[2]) || 0;
    const availKb = Number(parts[3]) || 0;
    const ourDataMb = readDirSizeMb(DATA_DIR);
    const ourWorkspaceMb = readDirSizeMb(WORKSPACE_DIR);
    return {
      totalGb: Math.round((totalKb / 1024 / 1024) * 10) / 10,
      usedGb: Math.round((usedKb / 1024 / 1024) * 10) / 10,
      freeGb: Math.round((availKb / 1024 / 1024) * 10) / 10,
      ourDataMb,
      ourWorkspaceMb,
      ourUsedMb: Math.round((ourDataMb + ourWorkspaceMb) * 10) / 10,
    };
  } catch {
    return null;
  }
}

// Walking our folders is the costly part: once a minute.
let disk = null;
let diskAt = 0;
function diskStats() {
  if (!disk || Date.now() - diskAt > 60_000) {
    disk = readDiskStats('/');
    diskAt = Date.now();
  }
  return disk;
}

let prevCpuTimes = sampleCpuTimes();
function sampleCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const val of Object.values(cpu.times)) total += val;
    idle += cpu.times.idle;
  }
  return { idle, total };
}

function readCpuUsagePercent() {
  const curr = sampleCpuTimes();
  const totalDelta = curr.total - prevCpuTimes.total;
  const idleDelta = curr.idle - prevCpuTimes.idle;
  prevCpuTimes = curr;
  if (totalDelta <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - idleDelta / totalDelta) * 100)));
}

/** What the relay is told of the owner's pause. */
const pauseState = (cfg) => ({ acceptingJobs: !cfg.pause, state: { drain: 'draining', now: 'paused' }[cfg.pause] || 'active' });

let cachedResources = null;
let cachedResourcesAt = 0;

function getResources(cfg) {
  const now = Date.now();
  if (cachedResources && now - cachedResourcesAt < TELEMETRY_INTERVAL_MS) {
    return {
      ...cachedResources,
      ...pauseState(cfg),
      cpu: { ...cachedResources.cpu, configuredCapPercent: cfg.maxCpuPercent ?? null },
      memory: { ...cachedResources.memory, configuredCapMb: cfg.maxRamMb ?? null },
      mode: cfg.maxCpuPercent || cfg.maxRamMb || cachedResources.memory.cgroupLimited ? 'limited' : 'unlimited',
    };
  }
  const cpus = os.cpus();
  const totalMemMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
  const usedMemMb = Math.max(0, totalMemMb - freeMemMb);
  const cgroupMemLimitMb = readCgroupMemoryLimitMb();
  const effectiveMemTotalMb = cgroupMemLimitMb ? Math.min(totalMemMb, cgroupMemLimitMb) : totalMemMb;
  const load = os.loadavg();

  cachedResources = {
    capturedAt: new Date(now).toISOString(),
    intervalSec: Math.round(TELEMETRY_INTERVAL_MS / 1000),
    hostname: os.hostname(),
    platform: [os.platform(), os.release(), process.env.RCT_ENGINE].filter(Boolean).join(' '),
    arch: os.arch(),
    cpu: {
      cores: os.availableParallelism(), // respects a container's --cpus
      model: cpus[0]?.model || 'unknown',
      usedPercent: readCpuUsagePercent(),
      loadAvg1m: Math.round(load[0] * 100) / 100,
      loadAvg5m: Math.round(load[1] * 100) / 100,
      loadAvg15m: Math.round(load[2] * 100) / 100,
      configuredCapPercent: cfg.maxCpuPercent ?? null,
    },
    memory: {
      totalMb: effectiveMemTotalMb,
      hostTotalMb: totalMemMb,
      usedMb: usedMemMb,
      freeMb: Math.max(0, effectiveMemTotalMb - usedMemMb),
      usedPercent: effectiveMemTotalMb > 0 ? Math.round((usedMemMb / effectiveMemTotalMb) * 100) : 0,
      cgroupLimited: cgroupMemLimitMb !== null,
      configuredCapMb: cfg.maxRamMb ?? null,
    },
    disk: diskStats(),
    mode: cfg.maxCpuPercent || cfg.maxRamMb || cgroupMemLimitMb ? 'limited' : 'unlimited',
  };
  cachedResourcesAt = now;
  return { ...cachedResources, ...pauseState(cfg) };
}

// Looked up once: the tools live in the image and change only with it.
const found = new Map();
function commandExists(bin) {
  if (!found.has(bin)) found.set(bin, (process.env.PATH || '').split(':').some((dir) => fs.existsSync(path.join(dir, bin))));
  return found.get(bin);
}

function fileExists(...parts) {
  try {
    return fs.existsSync(path.join(DATA_DIR, ...parts));
  } catch {
    return false;
  }
}

function getSubscriptions() {
  const providers = [
    {
      id: 'claude',
      name: 'Claude Code',
      bin: 'claude',
      installed: commandExists('claude'),
      signedIn: fileExists('.claude', '.credentials.json') || Boolean(process.env.ANTHROPIC_API_KEY),
      loginHint: 'docker exec -it -u 1000 rct-node claude',
      optional: true,
    },
    {
      id: 'codex',
      name: 'OpenAI Codex',
      bin: 'codex',
      installed: commandExists('codex'),
      signedIn: fileExists('.codex', 'auth.json') || Boolean(process.env.OPENAI_API_KEY),
      loginHint: 'docker exec -it -u 1000 rct-node codex login',
      optional: true,
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      bin: 'opencode',
      installed: commandExists('opencode'),
      signedIn: fileExists('.local', 'share', 'opencode', 'auth.json'),
      loginHint: 'docker exec -it -u 1000 rct-node opencode auth login',
      optional: true,
    },
    {
      id: 'agy',
      name: 'Antigravity (agy)',
      bin: 'agy',
      installed: commandExists('agy'),
      signedIn: false,
      loginHint: 'curl -fsSL https://antigravity.google/cli/install.sh | bash && agy',
      optional: true,
    },
  ];
  return providers;
}

// Asked once, in the background: the CLIs live in the image and change only with it.
const cliVersions = {};
for (const bin of ['claude', 'codex', 'opencode', 'agy']) {
  run(bin, ['--version'], 20_000).then((out) => {
    const version = out.match(/\d+\.\d+[\w.-]*/)?.[0];
    if (version) cliVersions[bin] = version;
  });
}
function getVersions() {
  return { image: process.env.RCT_IMAGE_VERSION || '', node: process.versions.node, clis: cliVersions };
}

// What the HOST computer is doing, sent by the one-line command its owner runs
// (the container alone sees only its own sandbox or Docker's virtual machine).
// Numbers only, and only from this computer (isLocalRequest).
const HOST_STATS_FILE = path.join(DATA_DIR, 'host-stats.json');
const HOST_STATS_FRESH_MS = 60_000;
let hostStats = null;

export function parseHostStats(body) {
  const n = (v, max) => (v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.min(Number(v), max) : null);
  const cores = Math.round(n(body?.cores, 4096) || 0);
  const totalMb = Math.round(n(body?.totalMb, 1e9) || 0);
  if (!cores || !totalMb) return null;
  const percent = n(body.cpuPercent, 100);
  const load = n(body.load, 1e5);
  const busy = percent !== null ? (percent / 100) * cores : Math.min(load || 0, cores);
  const name = (v) => String(v || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 120);
  return { model: name(body.model), gpu: name(body.gpu), cores, totalMb, freeMb: Math.min(Math.round(n(body.freeMb, 1e9) || 0), totalMb), busyCores: Math.round(busy * 10) / 10, diskFreeGb: n(body.diskFreeGb, 1e6), diskTotalGb: n(body.diskTotalGb, 1e6) };
}

// Measured once per start, in separate processes, before jobs have arrived.
let bench = null;
if (process.env.RCT_BENCH !== '0') setTimeout(() => benchmark().then((r) => { bench = r; }).catch(() => {}), 1000);

// RCT_STOP_WITH_WINDOW=1 (in the invite's command): the lender's window sends the
// figures above, so when it is closed they stop and so does the container. Counted
// in ticks, not by the clock: a computer that slept has not closed its window.
export function windowWatch(limit, onClosed) {
  let missed = 0;
  return { beat: () => { missed = 0; }, tick: () => { if (++missed === limit) onClosed(); } };
}
let onBeat = () => {};
if (process.env.RCT_STOP_WITH_WINDOW === '1') {
  const watch = windowWatch(12, () => {
    console.log('[rct-node] The window that started this node is closed: stopping');
    process.exit(0); // the entrypoint ends with it, and so the container
  });
  onBeat = watch.beat;
  setInterval(watch.tick, 5000);
}

const freshHost = () => (hostStats && Date.now() - hostStats.at < HOST_STATS_FRESH_MS ? hostStats : null);

// ── The jobs, the owner's choices for them, and the charts ──────────────────

const jobs = createJobs({
  workspace: WORKSPACE_DIR,
  choices: () => {
    const cfg = readConfig();
    return { pause: cfg.pause || '', cores: cfg.maxCpuPercent ? coresFor(os.availableParallelism(), cfg.maxCpuPercent) : 0 };
  },
});
const history = createHistory(path.join(DATA_DIR, 'history.json'));

/** CPU seconds this container has used: its own account, else (no cgroup) the whole system's. */
function usedSeconds() {
  try {
    const usec = Number(fs.readFileSync('/sys/fs/cgroup/cpu.stat', 'utf8').match(/usage_usec (\d+)/)[1]);
    return usec / 1e6;
  } catch {
    return os.cpus().reduce((sum, { times }) => sum + times.user + times.nice + times.sys + times.irq, 0) / 1000;
  }
}

/** Memory in use by programs, without the cache the system gives back when asked. */
function memoryUsedMb() {
  try {
    const field = (name) => Number(fs.readFileSync('/proc/meminfo', 'utf8').match(new RegExp(`^${name}:\\s+(\\d+)`, 'm'))[1]);
    return Math.round((field('MemTotal') - field('MemAvailable')) / 1024);
  } catch {
    return Math.round((os.totalmem() - os.freemem()) / 1048576);
  }
}

let coreLoad = []; // 0–1 per core, for the picture at the top of the page
let coreTimes = os.cpus().map((c) => c.times);
let sampledAt = Date.now();
let usedBefore = usedSeconds();
let live = { ours: 0, memoryMb: memoryUsedMb() };

function takeSample() {
  const now = Date.now();
  const used = usedSeconds();
  const seconds = Math.max(0, used - usedBefore);
  const ours = Math.min(os.availableParallelism(), seconds / Math.max(0.001, (now - sampledAt) / 1000));
  const times = os.cpus().map((c) => c.times);
  coreLoad = times.map((t, i) => {
    const before = coreTimes[i] || t;
    const total = Object.keys(t).reduce((sum, k) => sum + t[k] - before[k], 0);
    return total > 0 ? Math.round((1 - (t.idle - before.idle) / total) * 100) / 100 : 0;
  });
  coreTimes = times;
  sampledAt = now;
  usedBefore = used;
  const host = freshHost();
  live = { ours: Math.round(ours * 100) / 100, memoryMb: memoryUsedMb() };
  history.add({ t: now, ...live, host: host ? host.busyCores : null, jobs: jobs.list().length }, seconds);
}

const attempt = (what) => () => { try { what(); } catch (err) { console.warn(`[rct-node] ${err.message}`); } };
setInterval(attempt(jobs.scan), 1000);
setInterval(attempt(takeSample), 3000);

function getSupervisorStatus() {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'agent', 'supervisor-status.json'), 'utf8'));
  } catch {
    return { current: null, previous: null, lastGood: null, badVersionsCount: 0, lastStatus: 'not_started', lastError: '' };
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 64 * 1024) {
        req.destroy();
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLocalRequest(req) {
  const host = String(req.headers.host || '').replace(/:\d+$/, '');
  if (!LOCAL_HOSTS.has(host)) return false;
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const origin = req.headers.origin;
  if (origin && origin !== `http://${req.headers.host}`) return false;
  return String(req.headers['content-type'] || '').startsWith('application/json');
}

const PAGE_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/font.woff2': ['fonts/PlusJakartaSans.woff2', 'font/woff2'],
};

const server = http.createServer(async (req, res) => {
  // This page has no sign-in, so it answers only to a browser that addressed it
  // as this machine (no DNS rebinding) and takes changes only from itself: a
  // JSON content type cannot be sent cross-site without a preflight we refuse.
  if (!isLocalRequest(req)) return sendJson(res, 403, { error: 'Open this page as http://localhost' });
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/api/status') {
    const cfg = readConfig();
    return sendJson(res, 200, {
      config: safePublicConfig(cfg),
      resources: { ...getResources(cfg), host: freshHost(), bench },
      subscriptions: getSubscriptions(),
      supervisor: getSupervisorStatus(),
      versions: getVersions(),
      live: { ...live, cores: coreLoad },
      jobs: jobs.list(),
      totals: history.totals(),
      stopsWithWindow: process.env.RCT_STOP_WITH_WINDOW === '1',
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/host-commands') {
    return sendJson(res, 200, JSON.parse(fs.readFileSync(path.join(__dirname, 'host-commands.json'), 'utf8')));
  }

  if (req.method === 'GET' && url.pathname === '/api/resources') {
    const cfg = readConfig();
    return sendJson(res, 200, getResources(cfg));
  }

  if (req.method === 'POST' && url.pathname === '/api/host-stats') {
    try {
      const stats = parseHostStats(JSON.parse((await readBody(req)) || '{}'));
      if (!stats) return sendJson(res, 400, { ok: false, error: 'cores and totalMb are needed' });
      hostStats = { ...stats, at: Date.now() };
      onBeat();
      fs.writeFileSync(HOST_STATS_FILE, JSON.stringify(hostStats));
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'GET' && url.pathname === '/api/history') {
    return sendJson(res, 200, { points: history.points(url.searchParams.get('range')) });
  }

  // The buttons and sliders: a pause and the ceilings, in force at once.
  if (req.method === 'POST' && url.pathname === '/api/control') {
    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      const cfg = readConfig();
      const next = { ...cfg };
      if (body.pause !== undefined) {
        if (!['', 'drain', 'now'].includes(body.pause)) throw new Error('pause is "", "drain" or "now"');
        next.pause = body.pause;
      }
      const cores = os.availableParallelism();
      if (body.cores !== undefined) {
        const n = Math.round(Number(body.cores));
        next.maxCpuPercent = n >= 1 && n < cores ? Math.ceil((n / cores) * 100) : null;
      }
      if (body.memoryMb !== undefined) {
        const n = Math.round(Number(body.memoryMb));
        next.maxRamMb = n >= 256 && n < getResources(cfg).memory.totalMb ? n : null;
      }
      const saved = writeConfig(next);
      jobs.scan();
      return sendJson(res, 200, { ok: true, config: safePublicConfig(saved) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/config') {
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw || '{}');
      const current = readConfig();
      const joined = body.joinToken ? decodeJoinToken(body.joinToken) : null;
      if (body.joinToken && !joined) {
        return sendJson(res, 400, { ok: false, error: 'Invalid rctswarm_ join token.' });
      }
      const updated = writeConfig({
        serverUrl: joined?.serverUrl ?? body.serverUrl ?? current.serverUrl,
        token: joined?.token ?? current.token,
        label: joined?.label || (body.label ?? current.label),
        pause: current.pause,
        maxCpuPercent: body.maxCpuPercent === undefined ? current.maxCpuPercent : body.maxCpuPercent,
        maxRamMb: body.maxRamMb === undefined ? current.maxRamMb : body.maxRamMb,
      });
      return sendJson(res, 200, { ok: true, config: safePublicConfig(updated) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  const file = req.method === 'GET' && PAGE_FILES[url.pathname];
  if (file) {
    res.writeHead(200, {
      'content-type': file[1],
      'cache-control': 'no-cache',
      // Nothing from outside: the page works for a lender who trusts only this computer.
      'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    });
    return res.end(fs.readFileSync(path.join(__dirname, file[0])));
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`[rct-node] Config UI listening on http://${HOST}:${PORT}`);
});
