import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { cpuList, coresFor, createJobs, parseStat } from './jobs.mjs';
import { createHistory, DAY_MS } from './history.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('cores under a ceiling, and the lists Linux writes', () => {
  assert.deepEqual(cpuList('0-2,5'), [0, 1, 2, 5]);
  assert.equal(coresFor(8, null), 8);
  // What the page saves for "n cores" must come back as n, on any size.
  for (const cores of [2, 6, 14, 64]) {
    for (let n = 1; n < cores; n += 1) assert.equal(coresFor(cores, Math.ceil((n / cores) * 100)), n);
  }
  const stat = parseStat(`12 (a) b) R 1 12 12 0 -1 0 0 0 0 0 70 30 0 0 20 0 1 0 999 0 256`);
  assert.deepEqual(stat, { state: 'R', session: 12, ticks: 100, started: '999', rssMb: 1 });
});

test('the history keeps an hour, a day by minutes, and the total over a restart', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rct-hist-')), 'h.json');
  const h = createHistory(file);
  const start = 1_800_000_000_000;
  for (let i = 0; i < 60 * 26; i += 1) h.add({ t: start + i * 60_000, ours: 2, host: null, memoryMb: 100, jobs: 1 }, 120);
  assert.equal(h.points('hour').length, 61);
  assert.ok(h.points('day').length <= DAY_MS / 60_000 + 1);
  assert.deepEqual(h.points('day').at(-1).ours, 2);
  assert.equal(h.points('day').at(-1).host, null);
  assert.ok(createHistory(file).totals().coreSeconds >= 120 * (60 * 26 - 1));
});

test('jobs freeze, resume and keep to their cores', { skip: process.platform !== 'linux' || os.availableParallelism() < 2 }, async () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'rct-jobs-'));
  const dir = path.join(workspace, 'jobs', 'j1');
  fs.mkdirSync(dir, { recursive: true });
  const command = 'while :; do :; done & while :; do :; done & wait';
  fs.writeFileSync(path.join(dir, 'command.sh'), command);
  const child = spawn('bash', [path.join(dir, 'command.sh')], { detached: true, stdio: 'ignore' });
  const deadline = Date.now() + 60_000;
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ pid: child.pid, tick: parseStat(fs.readFileSync(`/proc/${child.pid}/stat`, 'utf8')).started, deadline }));
  const want = { pause: '', cores: 0 };
  const jobs = createJobs({ workspace, choices: () => want });
  const time = () => jobs.scan()[0].cpuSeconds;
  const allowed = () => fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p)).filter((p) => { try { return parseStat(fs.readFileSync(`/proc/${p}/stat`, 'utf8')).session === child.pid; } catch { return false; } })
    .map((p) => cpuList(fs.readFileSync(`/proc/${p}/status`, 'utf8').match(/^Cpus_allowed_list:\s*(\S+)/m)[1]).length);
  try {
    await sleep(1500);
    const [before] = allowed();
    const [job] = jobs.scan();
    assert.equal(job.command, command);
    assert.equal(job.processes, 3);
    assert.ok(job.cpuSeconds >= 1);

    want.pause = 'now';
    jobs.scan();
    await sleep(300);
    const at = time();
    await sleep(1500);
    assert.equal(time(), at, 'a frozen job uses no processor time');
    assert.equal(jobs.list()[0].frozen, true);
    assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')).deadline > deadline + 1000, 'its time limit stands still');

    want.pause = '';
    want.cores = 1;
    jobs.scan();
    await sleep(1500);
    assert.ok(time() > at, 'it goes on when resumed');
    assert.deepEqual(new Set(allowed()), new Set([1]));

    want.cores = 0;
    jobs.scan();
    await sleep(300);
    assert.deepEqual(new Set(allowed()), new Set([before]));
  } finally {
    process.kill(-child.pid, 'SIGKILL');
  }
});
