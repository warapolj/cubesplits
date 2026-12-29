import { formatGap } from './format.js';
import { t } from './i18n.js';
import { averageOf, lastSolves, mean, overview, splits } from './stats.js';
import { phasePlan } from './targets.js';

// Difference of two times as displayed, so it adds up with the numbers beside it.
export const gapOf = (a, b) => (Math.round(a / 10) - Math.round(b / 10)) * 10;

export function gapText(ms) {
  if (ms === 0) return t('same');
  return t(ms > 0 ? 'slower' : 'faster', { gap: formatGap(ms) });
}

export const phaseNames = (plan) =>
  Array.from({ length: plan.count }, (_, i) => (plan.matches ? plan.set.phases[i].name : t('phaseN', { n: i + 1 })));

// Rows of { label, a, b }; phases only when both sessions have the same number.
export function compareSessions(a, b, targets, settings, limit) {
  const planA = phasePlan(a, targets);
  const planB = phasePlan(b, targets);
  let phases = null;
  if (planA.count && planA.count === planB.count) {
    const sa = splits(a, planA.count, limit);
    const sb = splits(b, planB.count, limit);
    if (sa && sb) {
      const names = phaseNames(planA.matches ? planA : planB);
      phases = {
        usedA: sa.used,
        usedB: sb.used,
        rows: names.map((label, i) => ({ label, a: sa.phases[i], b: sb.phases[i] })),
      };
    }
  }
  const windowMean = (s) => mean(lastSolves(s.solves, limit).map((x) => x.time));
  const bestAo = (s, n) => averageOf(s.solves.map((x) => x.time), n, settings).best;
  const totals = [
    { label: t('mean'), a: windowMean(a), b: windowMean(b) },
    { label: t('best'), a: overview(a, settings).best, b: overview(b, settings).best },
    ...[5, 12].map((n) => ({ label: t('bestAo', { n }), a: bestAo(a, n), b: bestAo(b, n) })),
  ];
  return { phases, totals };
}

export const comparable = ({ a, b }) => a > 0 && b > 0;
