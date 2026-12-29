import { phaseCount } from './stats.js';

// Settings of this extension, kept in its own localStorage, away from csTimer's.
const KEY = 'cubesplits.targets.v1';
export const DEFAULT_ID = 'yau666';
export const MAX_PHASES = 10; // csTimer's own limit

const phase = (name, avg, best) => ({ name, avg: avg * 1000, best: best * 1000 });

export function defaultSet() {
  return {
    id: DEFAULT_ID,
    name: '6x6 Yau',
    phases: [
      phase('Centers 2 + cross 3', 37, 33),
      phase('Centers 4 + cross ตัวสุดท้าย', 45, 40),
      phase('จับคู่จนครบ 8 edges', 29, 26),
      phase('Last 4 edges', 16, 14),
      phase('3x3 + parity', 23, 22),
    ],
    total: { avg: 150000, best: 135000 },
  };
}

// With phases the total is always their sum, so the two cannot disagree.
export function totalOf(set) {
  if (!set.phases.length) return set.total;
  const sum = (k) => set.phases.reduce((a, p) => a + p[k], 0);
  return { avg: sum('avg'), best: sum('best') };
}

export function loadTargets(storage = localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(KEY));
    if (Array.isArray(saved?.sets) && saved.sets.length) {
      return { sets: saved.sets, assign: saved.assign || {} };
    }
  } catch {
    // Broken settings: start from the defaults.
  }
  return { sets: [defaultSet()], assign: {} };
}

export function saveTargets(targets, storage = localStorage) {
  storage.setItem(KEY, JSON.stringify(targets));
}

// The set picked by the user, or the 6x6 one for 6x6 sessions. Picks are stored by
// session name because csTimer renumbers sessions when one is deleted.
export function targetFor(session, targets) {
  const picked = targets.assign[session.name];
  if (picked === 'none') return null;
  const byId = (id) => targets.sets.find((s) => s.id === id) || null;
  if (picked && byId(picked)) return byId(picked);
  const is666 = /^666/.test(session.scramble) || /6\s*[x×*]\s*6|666/i.test(session.name);
  return is666 ? byId(DEFAULT_ID) : null;
}

// Target, phase count and phase names that belong together for one session.
export function phasePlan(session, targets) {
  const set = targetFor(session, targets);
  const count = phaseCount(session, set?.phases.length);
  const matches = Boolean(set && count && set.phases.length === count);
  return { set, count, matches };
}
