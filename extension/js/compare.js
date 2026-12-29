import { formatGap } from './format.js';
import { t } from './i18n.js';
import { overview } from './stats.js';

// Difference of two times as displayed, so it adds up with the numbers beside it.
export const gapOf = (a, b) => (Math.round(a / 10) - Math.round(b / 10)) * 10;

// `words` picks the wording: 'than' for another session or a target, 'trend' for
// the same session over time.
export function gapText(ms, words = 'than') {
  if (ms === 0) return t('same');
  const key = { than: ['slower', 'faster'], trend: ['gotSlower', 'gotFaster'] }[words][ms > 0 ? 0 : 1];
  return t(key, { gap: formatGap(ms) });
}

export const comparable = ({ a, b }) => a > 0 && b > 0;

export function compareSessions(a, b, settings) {
  const [x, y] = [overview(a, settings), overview(b, settings)];
  return [
    { label: t('mean'), a: x.mean, b: y.mean },
    { label: t('best'), a: x.best, b: y.best },
    ...['current', 'best'].flatMap((kind) => x.averages.map((avg, i) => ({
      label: t(kind === 'best' ? 'aoBest' : 'aoCurrent', { n: avg.n }), a: avg[kind], b: y.averages[i][kind],
    }))),
  ].filter((r) => r.a !== null || r.b !== null);
}

// How the latest average stands against the target average.
export function targetStanding(o, target) {
  if (!target.avg) return null;
  const avg = [...o.averages].reverse().find((a) => a.n <= 12 && a.current > 0);
  const [label, value] = avg ? [`Ao${avg.n}`, avg.current] : [t('mean'), o.mean];
  return value > 0 ? { label, value, gap: gapOf(value, target.avg) } : null;
}
