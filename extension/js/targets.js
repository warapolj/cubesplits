// The user's targets per session: { avg, best } in milliseconds, either may be
// null. Kept in this extension's own localStorage, away from csTimer's, and by
// session name because csTimer renumbers sessions when one is deleted.
const KEY = 'cubesplits.targets';
const DEFAULT_666 = { avg: 150000, best: 135000 };
const NONE = { avg: null, best: null };

export function loadTargets(storage = localStorage) {
  try {
    return JSON.parse(storage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

export function saveTargets(targets, storage = localStorage) {
  storage.setItem(KEY, JSON.stringify(targets));
}

export function targetFor(session, targets) {
  if (Object.hasOwn(targets, session.name)) return targets[session.name];
  const is666 = /^666/.test(session.scramble) || /6\s*[x×*]\s*6|666/i.test(session.name);
  return is666 ? DEFAULT_666 : NONE;
}
