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

// csTimer stores [penalty, end of last phase, ..., end of first phase], all
// cumulative, and drops the digits it does not display before averaging.
export function parseSolve(t, date, unit) {
  const cut = (ms) => Math.trunc(ms / unit) * unit;
  const [penalty, ...ends] = t;
  ends.reverse();
  const end = ends.at(-1) || 0;
  const dnf = penalty === -1;
  return {
    date,
    dnf,
    penalty: dnf ? 0 : penalty,
    raw: cut(end),
    time: dnf ? DNF : cut(penalty + end),
    phases: ends.map((e, i) => cut(e - (ends[i - 1] || 0))),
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

// How many phases this session is split into: the wanted number if any solve has
// it, otherwise the most common number of phases. 0 means it is not split.
export function phaseCount(session, wanted = 0) {
  const seen = new Map();
  for (const s of session.solves) {
    const n = s.phases.length;
    if (n > 1) seen.set(n, (seen.get(n) || 0) + 1);
  }
  if (seen.has(wanted)) return wanted;
  return [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
}

export const lastSolves = (solves, limit) => (limit ? solves.slice(-limit) : solves);

// Phase times leave out DNF solves and do not include +2, like csTimer.
export function splits(session, count, limit = 0) {
  if (!count) return null;
  const pool = lastSolves(session.solves, limit);
  const used = pool.filter((s) => !s.dnf && s.phases.length === count);
  if (!used.length) return null;
  return {
    count,
    used: used.length,
    pool: pool.length,
    plus2: used.some((s) => s.penalty > 0),
    phases: Array.from({ length: count }, (_, i) => mean(used.map((s) => s.phases[i]))),
    total: mean(used.map((s) => s.raw)),
    best: used.reduce((a, b) => (b.time < a.time ? b : a)),
  };
}

// Index of the phase furthest over its target, or closest to it when every phase
// is already on target.
export function worstPhase(phases, targets) {
  let worst = 0;
  phases.forEach((ms, i) => {
    if (ms - targets[i] > phases[worst] - targets[worst]) worst = i;
  });
  return worst;
}
