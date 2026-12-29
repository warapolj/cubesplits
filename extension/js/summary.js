import { compareSessions, comparable, gapOf, gapText, phaseNames } from './compare.js';
import { formatMean, formatShort, formatSolve, formatTime } from './format.js';
import { locale, t } from './i18n.js';
import { overview, splits, worstPhase } from './stats.js';
import { phasePlan, totalOf } from './targets.js';

const RECENT = 12;

export const formatDate = (sec) =>
  sec ? new Date(sec * 1000).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' }) : '-';

// Plain text meant to be pasted into a chat with the coach.
export function buildSummary({ session, other, settings, targets, limit }) {
  const o = overview(session, settings);
  const plan = phasePlan(session, targets);
  const avg = (ms) => formatMean(ms, settings);
  const time = (ms) => formatTime(ms, settings);
  const breakdown = (s) => s.phases.map(time).join(' + ');

  const head = [t('sumTitle'), t('sumSession', { name: session.name })];
  if (session.scramble) head.push(t('sumScramble', { type: session.scramble }));
  if (o.count) {
    head.push(t('sumDates', { from: formatDate(session.solves[0].date), to: formatDate(session.solves.at(-1).date) }));
  }
  head.push(t('sumCount', { n: o.count, dnf: o.dnf, plus2: o.plus2 }));
  const blocks = [head];
  if (!o.count) return blocks.flat().join('\n');

  head.push(t('sumBestMean', { best: time(o.best), mean: avg(o.mean) }));
  for (const a of o.averages) {
    if (a.current !== null) head.push(t('sumAverage', { n: a.n, current: avg(a.current), best: avg(a.best) }));
  }
  if (plan.set) {
    const total = totalOf(plan.set);
    head.push(t('sumTarget', { name: plan.set.name, avg: formatShort(total.avg), best: formatShort(total.best) }));
  }

  const s = splits(session, plan.count, limit);
  if (s) {
    const names = phaseNames(plan);
    const window = limit ? t('windowLast', { n: limit }) : t('windowAll');
    const block = [t('sumSplits', { used: s.used, window })];
    s.phases.forEach((ms, i) => {
      const row = { n: i + 1, name: names[i], mean: avg(ms) };
      const target = plan.matches && plan.set.phases[i].avg;
      block.push(target
        ? t('sumPhaseTarget', { ...row, target: formatShort(target), gap: gapText(gapOf(ms, target)) })
        : t('sumPhase', row));
    });
    if (plan.matches) {
      const goals = plan.set.phases.map((p) => p.avg);
      const w = worstPhase(s.phases, goals);
      if (s.phases[w] > goals[w]) block.push(t('sumWorst', { phase: names[w], gap: gapText(gapOf(s.phases[w], goals[w])) }));
    }
    block.push(t('sumBestSolve', { time: formatSolve(s.best, settings), phases: breakdown(s.best) }));
    if (plan.matches) {
      block.push(t('sumBestTarget', { phases: plan.set.phases.map((p) => formatShort(p.best)).join(' + ') }));
    }
    blocks.push(block);
  }

  const recent = session.solves.slice(-RECENT);
  blocks.push([
    t('sumRecent', { n: recent.length }),
    ...recent.map((x) => formatSolve(x, settings) + (x.phases.length > 1 ? ` = ${breakdown(x)}` : '')),
  ]);

  if (other) {
    const c = compareSessions(session, other, targets, settings, limit);
    const rows = [...(c.phases?.rows || []), ...c.totals].filter(comparable);
    if (rows.length) {
      blocks.push([
        t('sumCompare', { name: other.name }),
        ...rows.map((r) => t('sumCompareRow', { label: r.label, a: avg(r.a), b: avg(r.b), gap: gapText(gapOf(r.a, r.b)) })),
      ]);
    }
  }
  return blocks.map((b) => b.join('\n')).join('\n\n');
}
