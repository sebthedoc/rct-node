// What the charts draw: a point every few seconds for the last hour and one a
// minute for the last day, with the computing time given so far. The day and
// the total are kept in the data volume, so a restart does not empty them.
import fs from 'node:fs';

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
const FIELDS = ['ours', 'host', 'memoryMb', 'jobs'];

const mean = (points, key) => {
  const values = points.map((p) => p[key]).filter((v) => v !== null && v !== undefined);
  return values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100 : null;
};

export function createHistory(file) {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* the first start */ }
  let hour = [];
  let day = Array.isArray(saved.day) ? saved.day : [];
  let coreSeconds = Number(saved.coreSeconds) || 0;
  const since = Number(saved.since) || Date.now();
  let minute = [];

  return {
    /** `ours` and `host` are cores in use; `seconds` of computing time since the point before. */
    add(point, seconds) {
      coreSeconds += Math.max(0, seconds || 0);
      hour.push(point);
      hour = hour.filter((p) => point.t - p.t <= HOUR_MS);
      if (minute.length && Math.floor(minute[0].t / 60_000) !== Math.floor(point.t / 60_000)) {
        day.push({ t: Math.floor(minute[0].t / 60_000) * 60_000, ...Object.fromEntries(FIELDS.map((k) => [k, mean(minute, k)])) });
        day = day.filter((p) => point.t - p.t <= DAY_MS);
        minute = [];
        try {
          fs.writeFileSync(`${file}.tmp`, JSON.stringify({ since, coreSeconds, day }));
          fs.renameSync(`${file}.tmp`, file);
        } catch { /* a full disk must not stop the page */ }
      }
      minute.push(point);
    },
    points: (range) => (range === 'day' ? day : hour),
    totals: () => ({ since, coreSeconds: Math.round(coreSeconds) }),
  };
}
