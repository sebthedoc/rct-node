// The lender's page. Everything on it comes from this computer's own node
// (/api/status, /api/history). Words from the relay are only ever set as text.
const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';

/** An element: el('p', { class: 'x', text: 'words' }, child, …). Never HTML from data. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'text') node.textContent = v;
    else if (v !== undefined && v !== '') node.setAttribute(k, v);
  }
  node.append(...children.filter(Boolean));
  return node;
}
function svg(tag, props = {}, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}

// ── Words for figures ───────────────────────────────────────────────────────
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
const gb = (mb) => (mb >= 10_240 ? `${Math.round(mb / 1024)} GB` : mb >= 1000 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`);
const short = (n) => new Intl.NumberFormat('en', { notation: n >= 10_000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n);
const cores = (n) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);
function span(seconds) {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  const h = seconds / 3600;
  return h < 100 ? `${h.toFixed(1)} h` : `${Math.round(h).toLocaleString('en')} h`;
}
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const facts = (list) => list.filter(([, v]) => v).map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v })));

/** Redraw only what changed, so an open row stays open and a selection stays. */
const drawn = new Map();
function changed(key, value) {
  const now = JSON.stringify(value);
  if (drawn.get(key) === now) return false;
  drawn.set(key, now);
  return true;
}

// ── The picture: a floating plane per core ──────────────────────────────────
function drawField(load) {
  const max = 64;
  // More cores than planes: each plane stands for a few.
  const group = Math.ceil(load.length / max);
  const cells = Array.from({ length: Math.ceil(load.length / group) }, (_, i) => {
    const part = load.slice(i * group, (i + 1) * group);
    return part.reduce((a, b) => a + b, 0) / part.length;
  });
  const field = $('field');
  const side = Math.ceil(Math.sqrt(cells.length));
  const rows = Math.ceil(cells.length / side);
  const a = 60;
  const rise = 34;
  if (changed('field', cells.length)) {
    const left = -(rows - 1) * a - a;
    const width = (side + rows) * a;
    field.setAttribute('viewBox', `${left - 6} ${-a / 2 - rise - 14} ${width + 12} ${((side + rows - (cells.length <= side * rows - side / 2 ? 1 : 0)) * a) / 2 + rise + 16}`);
    const shape = `M0 ${-a / 2 + 5}L${a - 10} 0 0 ${a / 2 - 5} ${-a + 10} 0Z`;
    field.replaceChildren(
      svg('defs', {}, svg('linearGradient', { id: 'plane', x1: 0, y1: 0, x2: 0.5, y2: 1 },
        svg('stop', { 'stop-color': '#f4fdff' }), svg('stop', { offset: 0.48, 'stop-color': '#a6dbff' }), svg('stop', { offset: 1, 'stop-color': '#6c82ff' }))),
      ...cells.map((_, i) => {
        const r = Math.floor(i / side);
        const c = i % side;
        return svg('g', { transform: `translate(${(c - r) * a} ${((c + r) * a) / 2})` },
          svg('path', { d: shape, fill: '#1d0040', opacity: 0.28 }),
          svg('g', { class: 'plane' },
            svg('path', { d: shape, fill: '#8f5cc9', 'fill-opacity': 0.42, stroke: '#b99ae0', 'stroke-opacity': 0.6, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }),
            svg('path', { class: 'lit', d: shape, fill: 'url(#plane)', stroke: '#8de5ff', 'stroke-width': 2, 'stroke-linejoin': 'round' })));
      }),
    );
  }
  field.querySelectorAll('.plane').forEach((plane, i) => {
    plane.style.transform = `translateY(${-cells[i] * rise}px)`;
    plane.querySelector('.lit').style.opacity = Math.min(1, cells[i] * 1.15).toFixed(2);
  });
}

// ── Charts ──────────────────────────────────────────────────────────────────
const HOUR = 3_600_000;
let range = 'hour';

function chart(id, points, { title, series, top, unit, step }) {
  const figure = $(id);
  const span = range === 'day' ? 24 * HOUR : HOUR;
  const now = points.at(-1)?.t || Date.now();
  // A young node fills its chart; an hour or a day is the most it shows.
  const from = Math.max(now - span, Math.min(points[0]?.t ?? now, now - 5 * 60_000));
  const width = Math.max(260, figure.clientWidth);
  const height = figure.classList.contains('wide') ? 190 : 130;
  const bottom = height - 24;
  const peak = top ?? Math.max(4, ...points.flatMap((p) => series.map((s) => p[s.key] ?? 0)));
  const x = (t) => ((t - from) / (now - from || 1)) * width;
  const y = (v) => bottom - (Math.min(v, peak) / peak) * (bottom - 14);

  const caption = el('figcaption', {}, el('b', { text: title }), ...(series.length > 1 ? series.map((s) => el('span', { class: 'key', style: `--c:${s.color}`, text: s.label })) : []));
  const pic = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `${title}, ${range === 'day' ? 'last day' : 'last hour'}` });
  for (const share of [0, 0.5, 1]) {
    pic.append(svg('line', { x1: 0, x2: width, y1: y(peak * share), y2: y(peak * share), stroke: '#e4e2ec' }));
  }
  // A gap (the node was off) breaks the line instead of being drawn over.
  const gap = range === 'day' ? 5 * 60_000 : 30_000;
  for (const s of series) {
    const runs = [];
    let before = 0;
    for (const p of points) {
      if (p.t < from || p[s.key] == null) continue;
      if (!runs.length || p.t - before > gap) runs.push([]);
      runs.at(-1).push(p);
      before = p.t;
    }
    for (const run of runs) {
      let path = '';
      run.forEach((p, i) => {
        if (step && i) path += `H${x(p.t).toFixed(1)}`;
        path += `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p[s.key]).toFixed(1)}`;
      });
      if (s.fill) pic.append(svg('path', { d: `${path}L${x(run.at(-1).t).toFixed(1)} ${bottom}L${x(run[0].t).toFixed(1)} ${bottom}Z`, fill: s.color, opacity: 0.14 }));
      pic.append(svg('path', { d: path, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    }
  }
  const label = (text, at, y0, anchor) => pic.append(Object.assign(svg('text', { x: at, y: y0, 'text-anchor': anchor }), { textContent: text }));
  label(unit(peak), 0, 10, 'start');
  label(clock(from), 0, height - 6, 'start');
  label('Now', width, height - 6, 'end');
  const cursor = svg('line', { y1: 14, y2: bottom, stroke: '#6b1fb0', 'stroke-dasharray': '3 3', visibility: 'hidden' });
  pic.append(cursor);

  const plot = el('div', { class: 'plot' }, pic);
  if (points.length < 2) plot.append(el('div', { class: 'nothing', text: range === 'day' ? 'The first points come in a few minutes' : 'Measuring' }));
  plot.addEventListener('pointermove', (e) => {
    const box = plot.getBoundingClientRect();
    const t = from + ((e.clientX - box.left) / box.width) * (now - from);
    const near = points.reduce((best, p) => (!best || Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best), null);
    if (!near) return;
    cursor.setAttribute('x1', x(near.t));
    cursor.setAttribute('x2', x(near.t));
    cursor.setAttribute('visibility', 'visible');
    const tip = $('tip');
    tip.textContent = [clock(near.t), ...series.filter((s) => near[s.key] != null).map((s) => `${s.label}: ${unit(near[s.key])}`)].join('\n');
    tip.hidden = false;
    tip.style.left = `${Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 10)}px`;
    tip.style.top = `${box.top + 8}px`;
  });
  plot.addEventListener('pointerleave', () => { $('tip').hidden = true; cursor.setAttribute('visibility', 'hidden'); });
  figure.replaceChildren(caption, plot);
}

let latest = null;
async function drawCharts() {
  if (!latest || document.querySelector('.plot:hover')) return;
  const { points } = await ask(`/api/history?range=${range}`);
  const r = latest.resources;
  const hostKnown = points.some((p) => p.host != null);
  chart('cpuChart', points, {
    title: 'Processor cores in use', top: r.host?.cores || r.cpu.cores, unit: (v) => plural(cores(v), 'core'),
    series: [...(hostKnown ? [{ key: 'host', label: 'Whole computer', color: '#0369a1' }] : []), { key: 'ours', label: 'This work', color: '#6b1fb0', fill: true }],
  });
  chart('memoryChart', points, { title: 'Memory in use', top: r.memory.totalMb, unit: gb, series: [{ key: 'memoryMb', label: 'Memory', color: '#a07d12', fill: true }] });
  chart('jobsChart', points, { title: 'Jobs at the same time', unit: (v) => plural(Math.round(v * 10) / 10, 'job'), step: range === 'hour', series: [{ key: 'jobs', label: 'Running', color: '#6b1fb0', fill: true }] });
}

// ── The page ────────────────────────────────────────────────────────────────
async function ask(url, body) {
  const res = await fetch(url, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const out = await res.json();
  if (!res.ok) throw new Error(out.error || `The node answered ${res.status}`);
  return out;
}

function drawTop({ config, supervisor, jobs, resources, live }) {
  const projects = supervisor.work?.projects || [];
  const named = projects.find((p) => p.title);
  const { pause } = config;
  const joined = supervisor.enrollment === 'approved';
  const [tone, state, headline, subline] = !joined
    ? supervisor.enrollment === 'rejected'
      ? ['bad', 'Not in use', 'This computer is not in use', 'The person who invited you has not accepted it, or has removed it. Close the window where you pasted the command to stop.']
      : supervisor.enrollment === 'pending'
        ? ['wait', 'Waiting for approval', 'Almost there', 'The person who invited you still has to approve this computer. Nothing runs before that.']
        : ['wait', 'Not joined', 'Not connected yet', supervisor.lastError || 'Trying to reach Remote Unlimited.']
    : pause === 'now'
      ? ['wait', 'Paused', 'Everything is paused', jobs.length ? `${plural(jobs.length, 'job')} frozen. They keep their memory and go on from the same point when you resume.` : 'Nothing starts until you resume.']
      : pause === 'drain'
        ? ['wait', jobs.length ? 'Finishing' : 'Paused', jobs.length ? 'Finishing what is running' : 'No new work starts', jobs.length ? `${plural(jobs.length, 'job')} still running. Nothing new starts after ${jobs.length === 1 ? 'it' : 'them'}.` : 'Your computer is all yours until you resume.']
        : jobs.length
          ? ['ok', 'Working', 'Your computer is doing research', named ? `It is working for ${named.title}.` : `It is running ${plural(jobs.length, 'job')} at the moment. Thank you.`]
          : ['ok', 'Ready', 'Ready for the next job', named ? `It helps with ${named.title}. Work comes when there is some.` : 'Connected. Work comes when there is some.'];
  $('state').textContent = state;
  $('state').dataset.tone = tone;
  $('headline').textContent = headline;
  $('subline').textContent = subline;
  $('machine').textContent = config.label;
  $('codeBox').hidden = joined || !supervisor.code;
  $('code').textContent = supervisor.code || '';
  $('controls').hidden = !joined;
  $('drain').hidden = Boolean(pause);
  $('freeze').hidden = pause === 'now';
  $('resume').hidden = !pause;
  $('resumeHint').textContent = pause === 'now' ? 'Goes on where it stopped' : 'New work may start again';

  drawField(live.cores.length ? live.cores : Array(resources.cpu.cores).fill(0));
  $('fieldText').textContent = resources.host
    ? `This work uses ${cores(live.ours)} of ${plural(resources.host.cores, 'core')}. The whole computer uses ${cores(resources.host.busyCores)}.`
    : `This work uses ${cores(live.ours)} of ${plural(resources.cpu.cores, 'core')}.`;
}

function projectCard(p) {
  const here = p.here || {};
  const all = p.jobs || {};
  const waiting = all.queued + all.running;
  // The swarm's own measure when it has given one, else its jobs.
  const [done, total] = p.total ? [p.done, p.total] : [all.done, all.done + waiting];
  const percent = total ? Math.round((done / total) * 100) : 0;
  const text = el('div', { class: 'text' },
    el('h3', { text: p.title || 'A research project' }),
    el('p', { class: 'summary', text: p.summary || 'The research group has not written a description yet.' }),
    p.now && el('p', { class: 'now' }, el('b', { text: 'Now' }), p.now));
  const links = el('p', { class: 'links' });
  if (/^https:\/\//.test(p.url)) links.append(el('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', text: 'Read about the research' }));
  if (p.contact) links.append(el('span', { text: `Contact: ${p.contact}` }));
  if (links.childNodes.length) text.append(links);
  return el('article', { class: 'project' }, text,
    el('dl', { class: 'numbers' }, ...facts([
      ['Jobs done here', short(here.done || 0)],
      ['Time on this computer', span((here.jobMs || 0) / 1000)],
      ['Time on all computers', span((all.jobMs || 0) / 1000)],
      ['Jobs waiting', short(all.queued || 0)],
      ['AI tokens used by the research', p.tokens ? short(p.tokens) : ''],
    ])),
    total > 0 && el('div', { class: 'progress' },
      el('span', {}, el('span', { text: p.total ? 'Progress of this stage' : 'Jobs finished' }), el('span', { text: `${done.toLocaleString('en')} of ${total.toLocaleString('en')} (${percent}%)` })),
      el('div', { class: 'track', role: 'progressbar', 'aria-valuenow': percent, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Progress' }, el('i', { style: `width:${percent}%` }))));
}

function drawProjects({ supervisor }) {
  const projects = supervisor.work?.projects || [];
  if (!changed('projects', [supervisor.enrollment, projects])) return;
  $('projects').replaceChildren(...(projects.length ? projects.map(projectCard) : [el('p', {
    class: 'empty',
    text: supervisor.enrollment === 'approved'
      ? 'No project has been given this computer yet. When one is, you see here what it studies and how it is going.'
      : 'Once this computer is approved, you see here what research it helps with and how that is going.',
  })]));
}

function drawJobs({ jobs, supervisor }) {
  if (!changed('jobs', jobs)) return;
  const open = new Set([...document.querySelectorAll('.job[open]')].map((d) => d.dataset.id));
  $('jobs').replaceChildren(...(jobs.length ? jobs.map((j) => {
    const first = j.command.split('\n').find((l) => l.trim() && !l.startsWith('#')) || j.command;
    const row = el('details', { class: 'job', 'data-id': j.id },
      el('summary', {}, el('code', { text: first }),
        el('span', { text: j.frozen ? 'Frozen' : span((Date.now() - j.startedAt) / 1000) }, ),
        el('span', { text: `${span(j.cpuSeconds)} CPU` }),
        el('span', { text: gb(j.memoryMb) })),
      el('pre', { text: j.command }));
    row.open = open.has(j.id);
    return row;
  }) : [el('p', { class: 'empty', text: supervisor.enrollment === 'approved' ? 'Nothing at the moment. Each job appears here with the exact command it runs.' : 'Nothing runs before this computer is approved.' })]));
}

const paint = (input) => input.style.setProperty('--fill', `${((input.value - input.min) / (input.max - input.min || 1)) * 100}%`);
const coresLabel = () => { const { value, max } = $('cores'); $('coresText').textContent = value === max ? `All ${plural(Number(max), 'core')}` : `At most ${value} of ${plural(Number(max), 'core')}`; paint($('cores')); };
const memoryLabel = () => { const { value, max } = $('memory'); $('memoryText').textContent = value === max ? `All ${max} GB` : `At most ${value} of ${max} GB`; paint($('memory')); };

function drawLimits({ config, resources }) {
  const active = document.activeElement;
  const n = resources.cpu.cores;
  if (active !== $('cores')) {
    $('cores').max = n;
    $('cores').value = config.maxCpuPercent ? Math.max(1, Math.floor((n * config.maxCpuPercent) / 100)) : n;
    coresLabel();
  }
  if (active !== $('memory')) {
    const total = Math.max(1, Math.floor(resources.memory.totalMb / 1024));
    $('memory').max = total;
    $('memory').value = config.maxRamMb ? Math.round(config.maxRamMb / 1024) : total;
    memoryLabel();
  }
}

function drawFacts({ resources: r, totals, config, supervisor, subscriptions, versions, stopsWithWindow }) {
  const { host, bench, disk } = r;
  $('facts').replaceChildren(...facts([
    ['Processor', host?.model || (r.cpu.model !== 'unknown' && r.cpu.model) || r.arch],
    ['Graphics', host?.gpu],
    ['Cores we can use', String(r.cpu.cores)],
    ['Memory we can use', host ? `${gb(r.memory.totalMb)} of ${gb(host.totalMb)}` : gb(r.memory.totalMb)],
    ['Disk used by this', disk ? gb(disk.ourUsedMb) : ''],
    ['Measured speed', bench?.gflops ? `${Math.round(bench.gflops)} GFLOPS` : 'Measuring'],
  ]));
  const here = supervisor.work?.here;
  $('given').replaceChildren(...facts([
    ['Processor time given', span(totals.coreSeconds)],
    ['Jobs done', here ? short(here.done) : ''],
    ['Helping since', new Date(totals.since).toLocaleDateString([], { day: 'numeric', month: 'long' })],
  ]));
  $('stopText').textContent = stopsWithWindow
    ? 'Close the window where you pasted the command. Everything ends within about a minute. To go on another day, paste the same command again.'
    : 'Pause above whenever you like. To end it for good, stop the container named rct-node.';
  $('join').textContent = supervisor.code ? `Connected to ${config.serverUrl}. This machine's code is ${supervisor.code}.${supervisor.lastError ? ` Last problem: ${supervisor.lastError}` : ''}` : '';
  $('versions').textContent = `Image ${versions.image.slice(0, 12) || 'local'}, agent ${supervisor.current?.slice(0, 12) || 'none yet'}, Node ${versions.node}.`;
  if (changed('subs', subscriptions)) {
    $('subs').replaceChildren(...subscriptions.map((s) => el('li', {}, `${s.name}: ${!s.installed ? 'not installed' : s.signedIn ? 'signed in' : 'not signed in'}`, s.installed && !s.signedIn && el('code', { text: s.loginHint }))));
  }
  if (!$('serverUrl').value) {
    $('serverUrl').value = config.serverUrl;
    $('label').value = config.label;
  }
  $('hostHelp').hidden = Boolean(host);
}

async function refresh() {
  try {
    latest = await ask('/api/status');
    drawTop(latest);
    drawProjects(latest);
    drawJobs(latest);
    drawLimits(latest);
    drawFacts(latest);
  } catch (err) {
    if (!(err instanceof TypeError)) console.error(err);
    $('state').textContent = 'Stopped';
    $('state').dataset.tone = 'bad';
    $('headline').textContent = 'The node has stopped';
    $('subline').textContent = 'Nothing is running on this computer any more. To start again, paste the invite\'s command.';
    $('controls').hidden = true;
    $('codeBox').hidden = true;
  }
}

// ── What the lender does ────────────────────────────────────────────────────
async function control(body) {
  $('controlError').textContent = '';
  try {
    await ask('/api/control', body);
  } catch (err) {
    $('controlError').textContent = `That did not go through: ${err.message}`;
  }
  await refresh();
}
for (const [id, pause] of [['drain', 'drain'], ['freeze', 'now'], ['resume', '']]) {
  $(id).addEventListener('click', async () => {
    const buttons = document.querySelectorAll('.controls button');
    buttons.forEach((b) => { b.disabled = true; });
    await control({ pause });
    buttons.forEach((b) => { b.disabled = false; });
  });
}
$('cores').addEventListener('input', coresLabel);
$('memory').addEventListener('input', memoryLabel);
$('cores').addEventListener('change', (e) => { const n = Number(e.target.value); e.target.blur(); control({ cores: n }); });
$('memory').addEventListener('change', (e) => { const { value, max } = e.target; e.target.blur(); control({ memoryMb: value === max ? 1e9 : value * 1024 }); });

for (const tab of document.querySelectorAll('[data-range]')) {
  tab.addEventListener('click', () => {
    range = tab.dataset.range;
    document.querySelectorAll('[data-range]').forEach((t) => t.setAttribute('aria-pressed', String(t === tab)));
    drawCharts().catch(() => {});
  });
}

$('settings').addEventListener('submit', async (e) => {
  e.preventDefault();
  const said = $('saved');
  try {
    await ask('/api/config', { joinToken: $('joinToken').value.trim(), serverUrl: $('serverUrl').value, label: $('label').value });
    $('joinToken').value = '';
    delete said.dataset.bad;
    said.textContent = 'Settings saved';
  } catch (err) {
    said.dataset.bad = '1';
    said.textContent = err.message;
  }
  refresh();
});

ask('/api/host-commands').then((commands) => {
  $('hostCommands').append(...commands.flatMap((c) => [el('h3', { text: c.label }), el('pre', { text: c.command })]));
}).catch(() => {});

await refresh();
drawCharts().catch(() => {});
setInterval(refresh, 3000);
setInterval(() => drawCharts().catch(() => {}), 6000);
addEventListener('resize', () => drawCharts().catch(() => {}));
