// The jobs on this node, and what its owner has chosen for them. All of it is
// carried out here, in the image, without asking the relay:
//
//   drain  no new job starts; the running ones finish
//   now    the running jobs are frozen on the spot too (SIGSTOP) and go on
//          where they were when resumed
//   cores  jobs run on at most this many cores, from this moment
//
// A job is a session of processes whose first pid is in <workspace>/jobs/<id>/meta.json
// (written by the agent). Reads /proc, so Linux only: elsewhere it finds nothing.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const TICKS = 100; // USER_HZ, the unit of /proc times
const PAGE_MB = 4096 / 1048576;

/** "0-2,5" → [0,1,2,5] */
export const cpuList = (text) => String(text).trim().split(',').filter(Boolean).flatMap((part) => {
  const [a, b = a] = part.split('-').map(Number);
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
});

/** Cores for jobs under a ceiling in percent: the same sum the relay does. */
export const coresFor = (cores, percent) => (percent ? Math.max(1, Math.floor((cores * percent) / 100)) : cores);

/** Fields of /proc/<pid>/stat after the name, which may hold spaces and brackets. */
export function parseStat(text) {
  const f = text.slice(text.lastIndexOf(')') + 2).split(' ');
  return { state: f[0], session: Number(f[3]), ticks: Number(f[11]) + Number(f[12]), started: f[19], rssMb: Number(f[21]) * PAGE_MB };
}

export function createJobs({ workspace, choices }) {
  const root = path.join(workspace, 'jobs');
  const allCores = cpuList(read('/proc/self/status').match(/^Cpus_allowed_list:\s*(\S+)/m)?.[1] || '');
  const spent = new Map(); // job id → CPU ticks of processes already gone, and those now
  const frozen = new Set(); // pids stopped by us
  let limitedTo = '';
  let list = [];
  let last = Date.now();

  function scan() {
    const now = Date.now();
    const passed = now - last;
    last = now;
    const { pause, cores } = choices();
    const jobs = new Map(); // first pid → job
    let ids = [];
    try { ids = fs.readdirSync(root); } catch { /* no job yet */ }
    for (const id of ids) {
      const dir = path.join(root, id);
      if (fs.existsSync(path.join(dir, 'exit'))) continue;
      let meta;
      try { meta = JSON.parse(read(path.join(dir, 'meta.json'))); } catch { continue; }
      if (pause === 'now' && meta.deadline) {
        // A frozen job's time limit stands still too.
        meta.deadline += passed;
        fs.writeFileSync(path.join(dir, 'meta.tmp'), JSON.stringify(meta));
        fs.renameSync(path.join(dir, 'meta.tmp'), path.join(dir, 'meta.json'));
      }
      jobs.set(meta.pid, { id, tick: meta.tick, dir, processes: 0, ticks: 0, memoryMb: 0, frozen: false });
    }

    const want = cores && cores < allCores.length ? allCores.slice(0, cores).join(',') : '';
    const lifted = limitedTo && limitedTo !== want ? limitedTo : '';
    const pids = jobs.size ? fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n)) : [];
    for (const pid of pids) {
      const text = read(`/proc/${pid}/stat`);
      if (!text) continue;
      const stat = parseStat(text);
      const job = jobs.get(stat.session);
      if (!job || stat.state === 'Z') continue;
      // A pid used again by something else is not the job.
      if (Number(pid) === stat.session && job.tick && stat.started !== job.tick) { jobs.delete(stat.session); continue; }
      job.processes += 1;
      job.ticks += stat.ticks;
      job.memoryMb += stat.rssMb;
      try {
        if (pause === 'now') {
          if (stat.state !== 'T') process.kill(Number(pid), 'SIGSTOP');
          frozen.add(pid);
          job.frozen = true;
        } else if (frozen.has(pid)) {
          process.kill(Number(pid), 'SIGCONT');
        }
      } catch { /* just ended */ }
      if (want || lifted) {
        const now = cpuList(read(`/proc/${pid}/status`).match(/^Cpus_allowed_list:\s*(\S+)/m)?.[1] || '');
        const allowed = new Set(cpuList(want));
        const outside = want && now.some((c) => !allowed.has(c));
        const ours = lifted && now.join(',') === lifted;
        if (outside || ours) execFile('taskset', ['-a', '-c', '-p', want || allCores.join(','), pid], () => {});
      }
    }
    limitedTo = want;
    if (pause !== 'now') frozen.clear();

    list = [...jobs.values()].filter((j) => j.processes).map((job) => {
      // Children that have ended take their time with them: never count backwards.
      const before = spent.get(job.id) || { gone: 0, now: 0 };
      const gone = job.ticks < before.now ? before.gone + before.now - job.ticks : before.gone;
      spent.set(job.id, { gone, now: job.ticks });
      return {
        id: job.id,
        command: read(path.join(job.dir, 'command.sh')).slice(0, 4000),
        startedAt: fs.statSync(path.join(job.dir, 'command.sh'), { throwIfNoEntry: false })?.mtimeMs || 0,
        processes: job.processes,
        cpuSeconds: Math.round((gone + job.ticks) / TICKS),
        memoryMb: Math.round(job.memoryMb),
        frozen: job.frozen,
      };
    }).sort((a, b) => a.startedAt - b.startedAt);
    for (const id of spent.keys()) if (!ids.includes(id)) spent.delete(id);
    return list;
  }

  return { scan, list: () => list };
}
