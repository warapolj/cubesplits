// Times are integers in milliseconds. DNF is -1, as in csTimer.
export const DNF = -1;

const isTime = (t) => typeof t === 'number' && t >= 0;

export function parseData(raw) {
  const p = raw.props || {};
  const settings = {
    unit: p.useMilli ? 1 : 10,
    format: p.timeFormat || 'h',
    trim: String(p.trim ?? 'p5'),
    trimr: String(p.trimr ?? 'a'),
  };
  let meta = {};
  try {
    meta = (typeof p.sessionData === 'string' ? JSON.parse(p.sessionData) : p.sessionData) || {};
  } catch {
    // Names are lost, the times are still there.
  }
  const ids = Object.keys(raw.sessions).map(Number);
  const count = Number(p.sessionN) || Math.max(15, ...ids);
  const sessions = [];
  for (let id = 1; id <= count; id++) {
    const m = meta[id] || {};
    sessions.push({
      id,
      name: String(m.name ?? id),
      rank: m.rank || id,
      scramble: m.opt?.scrType || m.scr || '',
      solves: (raw.sessions[id] || []).map(([t, date]) => parseSolve(t, date, settings.unit)),
    });
  }
  sessions.sort((a, b) => a.rank - b.rank || a.id - b.id);
  return { settings, sessions, currentId: Number(p.session) || 1 };
}

// csTimer stores [penalty, total time, ...phase times] and drops the digits it
// does not display before averaging.
export function parseSolve([penalty, end = 0], date, unit) {
  const cut = (ms) => Math.trunc(ms / unit) * unit;
  const dnf = penalty === -1;
  return {
    date, // seconds, 0 when csTimer has none
    dnf,
    penalty: dnf ? 0 : penalty,
    raw: cut(end), // time on the clock, also for a DNF
    time: dnf ? DNF : cut(penalty + end),
  };
}

function trimCount(n, rule) {
  if (rule[0] === 'p') return Math.ceil((n / 100) * Number(rule.slice(1)));
  if (rule === 'm') return n >> 1;
  return Math.trunc(Number(rule)) || 0;
}

export function trimFor(n, { trim, trimr }) {
  const left = trimCount(n, trim);
  const right = trimCount(n, trimr === 'a' ? trim : trimr);
  if (left + right === n) return [Math.max(left - 1, 0), Math.max(right - 1, 0)];
  return [left, right];
}

export function mean(values) {
  const ok = values.filter(isTime);
  return ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null;
}

// One entry per solve: null until there are n solves, DNF when more solves are
// DNF than the trim allows.
export function rollingAverage(times, n, settings) {
  const [left, right] = trimFor(n, settings);
  const keep = n - left - right;
  const key = (t) => (isTime(t) ? t : Infinity);
  const sorted = [];
  const indexOf = (k) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < k) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return times.map((t, i) => {
    if (i >= n) sorted.splice(indexOf(key(times[i - n])), 1);
    sorted.splice(indexOf(key(t)), 0, key(t));
    if (i < n - 1) return null;
    let sum = 0;
    for (let j = left; j < n - right; j++) sum += sorted[j];
    return keep > 0 && Number.isFinite(sum) ? sum / keep : DNF;
  });
}

export function averageOf(times, n, settings) {
  const all = rollingAverage(times, n, settings);
  const reached = all.filter((v) => v !== null);
  const good = reached.filter(isTime);
  return {
    n,
    all,
    current: reached.length ? reached.at(-1) : null,
    best: good.length ? good.reduce((a, b) => Math.min(a, b)) : reached.length ? DNF : null,
  };
}

export function overview(session, settings) {
  const times = session.solves.map((s) => s.time);
  const ok = times.filter(isTime);
  return {
    count: times.length,
    dnf: times.length - ok.length,
    plus2: session.solves.filter((s) => s.penalty > 0).length,
    best: ok.length ? ok.reduce((a, b) => Math.min(a, b)) : times.length ? DNF : null,
    mean: ok.length ? mean(ok) : times.length ? DNF : null,
    averages: [5, 12, 100].map((n) => averageOf(times, n, settings)),
  };
}

// Practice periods, in days, and how many days each bar covers.
export const PERIODS = [
  { days: 7, bucket: 1 },
  { days: 28, bucket: 1 },
  { days: 84, bucket: 7 },
];

// Solves and time on the clock over the last `days` days including today, next to
// the same number of days before that. Days follow the computer's time zone.
export function practice(sessions, { days, bucket }, now = new Date()) {
  const midnight = (back) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).getTime();
  const end = midnight(-1);
  const start = midnight(days - 1);
  const before = midnight(2 * days - 1);
  const within = (solves, from, to) => solves.filter((s) => s.date * 1000 >= from && s.date * 1000 < to);
  const sum = (solves) => ({
    count: solves.length,
    spent: solves.reduce((a, s) => a + s.raw, 0),
    mean: mean(solves.map((s) => s.time)),
  });

  const all = sessions.flatMap((s) => s.solves);
  const recent = within(all, start, end);
  const buckets = [];
  for (let back = days; back > 0; back -= bucket) {
    const from = midnight(back - 1);
    const to = midnight(back - 1 - bucket);
    const { count, spent } = sum(within(recent, from, to));
    buckets.push({ from, to, count, spent });
  }
  return {
    current: sum(recent),
    previous: sum(within(all, before, start)),
    buckets,
    undated: all.filter((s) => !s.date).length,
    last: all.reduce((a, s) => Math.max(a, s.date), 0),
    sessions: sessions
      .map((session) => ({
        session,
        current: sum(within(session.solves, start, end)),
        previous: sum(within(session.solves, before, start)),
      }))
      .filter((x) => x.current.count)
      .sort((a, b) => b.current.spent - a.current.spent),
  };
}

// The standing PB of every session for single, Ao5, Ao12 and Ao100, newest first.
// A PB needs an earlier result to beat, so a first solve does not count.
export function latestPbs(sessions, settings) {
  const found = [];
  for (const session of sessions) {
    const times = session.solves.map((s) => s.time);
    for (const n of [1, 5, 12, 100]) {
      const values = n === 1 ? times : rollingAverage(times, n, settings);
      let best = null;
      let previous = null;
      let at = -1;
      values.forEach((v, i) => {
        if (!isTime(v) || (best !== null && v >= best)) return;
        previous = best;
        best = v;
        at = i;
      });
      if (previous !== null) found.push({ session, n, value: best, previous, date: session.solves[at].date });
    }
  }
  return found.sort((a, b) => b.date - a.date || a.n - b.n);
}
