// How fast is this node really? A fixed workload, timed: the CPU's name says
// little once a virtual machine or a container limit is in between.
import { spawn, execFile } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const SECONDS = Number(process.env.RCT_BENCH_SECONDS || 2);

/** Millions of loop rounds (integer and floating point mixed) per second, on one core. */
function spin(seconds) {
  const end = Date.now() + seconds * 1000;
  let x = 0;
  let rounds = 0;
  while (Date.now() < end) {
    // No division or square root: hyper-threads share the one unit for those.
    for (let i = 1; i <= 100_000; i += 1) x = x * 0.999999 + (Math.imul(i, 2654435761) >>> 16) * 1.5;
    rounds += 100_000;
  }
  return x > 0 ? rounds / seconds / 1e6 : 0;
}

const run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { encoding: 'utf8', timeout: 90_000, killSignal: 'SIGKILL' }, (err, out) => resolve(err ? 0 : Number(out) || 0));
});

// Matrix multiplication, what much scientific code spends its time in.
const MATRIX = 'import numpy as n,time\na=n.random.rand(1500,1500)\nt=time.time()\nfor i in range(3): a@a\nprint(2*3*1500**3/(time.time()-t)/1e9)';

export async function benchmark() {
  const cores = os.availableParallelism();
  const one = () => run(process.execPath, [self, 'spin']);
  const single = await one();
  const total = (await Promise.all(Array.from({ length: cores }, one))).reduce((a, b) => a + b, 0);
  const gflops = await run('python3', ['-c', MATRIX]);
  const round = (v) => Math.round(v * 10) / 10;
  return { single: round(single), total: round(total), gflops: round(gflops), at: new Date().toISOString() };
}

if (process.argv[2] === 'spin' && process.argv[1] === self) console.log(spin(SECONDS));
