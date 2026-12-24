import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.RCT_DATA_DIR || path.join(os.homedir(), '.rct-node');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const PORT = Number(process.env.RCT_CONFIG_PORT || 4190);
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
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(safe, null, 2), { mode: 0o600 });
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

const TELEMETRY_INTERVAL_MS = Number(process.env.RCT_TELEMETRY_INTERVAL_MS || 60_000);
const WORKSPACE_DIR = process.env.RCT_WORKSPACE || '/workspace';

function readDirSizeMb(targetPath) {
  try {
    if (!fs.existsSync(targetPath)) return 0;
    const out = execFileSync('du', ['-sk', targetPath], { encoding: 'utf8', timeout: 3000 });
    const kb = Number(out.trim().split(/\s+/)[0]) || 0;
    return Math.round((kb / 1024) * 10) / 10;
  } catch {
    return 0;
  }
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

let cachedResources = null;
let cachedResourcesAt = 0;

function getResources(cfg) {
  const now = Date.now();
  // Sample at most once per minute to keep container overhead negligible.
  if (cachedResources && now - cachedResourcesAt < TELEMETRY_INTERVAL_MS) {
    return {
      ...cachedResources,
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
    platform: `${os.platform()} ${os.release()}`,
    arch: os.arch(),
    cpu: {
      cores: cpus.length,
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
    disk: readDiskStats('/'),
    mode: cfg.maxCpuPercent || cfg.maxRamMb || cgroupMemLimitMb ? 'limited' : 'unlimited',
  };
  cachedResourcesAt = now;
  return cachedResources;
}

function commandExists(bin) {
  try {
    execFileSync('which', [bin], { stdio: 'ignore', timeout: 1000 });
    return true;
  } catch {
    return false;
  }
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
      loginHint: 'docker exec -it rct-node claude',
      optional: true,
    },
    {
      id: 'codex',
      name: 'OpenAI Codex',
      bin: 'codex',
      installed: commandExists('codex'),
      signedIn: fileExists('.codex', 'auth.json') || Boolean(process.env.OPENAI_API_KEY),
      loginHint: 'docker exec -it rct-node codex login',
      optional: true,
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      bin: 'opencode',
      installed: commandExists('opencode'),
      signedIn: fileExists('.local', 'share', 'opencode', 'auth.json'),
      loginHint: 'docker exec -it rct-node opencode auth login',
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

// Asked once: the CLIs live in the image and change only with it.
let cliVersions = null;
function getVersions() {
  if (!cliVersions) {
    cliVersions = {};
    for (const bin of ['claude', 'codex', 'opencode', 'agy']) {
      try {
        const out = execFileSync(bin, ['--version'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
        const version = out.match(/\d+\.\d+[\w.-]*/)?.[0];
        if (version) cliVersions[bin] = version;
      } catch { /* not installed */ }
    }
  }
  return { image: process.env.RCT_IMAGE_VERSION || '', node: process.versions.node, clis: cliVersions };
}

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
      resources: getResources(cfg),
      subscriptions: getSubscriptions(),
      supervisor: getSupervisorStatus(),
      versions: getVersions(),
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/resources') {
    const cfg = readConfig();
    return sendJson(res, 200, getResources(cfg));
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
        maxCpuPercent: body.maxCpuPercent === undefined ? current.maxCpuPercent : body.maxCpuPercent,
        maxRamMb: body.maxRamMb === undefined ? current.maxRamMb : body.maxRamMb,
      });
      return sendJson(res, 200, { ok: true, config: safePublicConfig(updated) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(html);
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`[rct-node] Config UI listening on http://${HOST}:${PORT}`);
});
