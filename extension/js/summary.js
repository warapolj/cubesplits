import { compareSessions, comparable, gapOf, gapText, targetStanding } from './compare.js';
import { formatDate, formatDuration, formatMean, formatShort, formatSolve, formatTime } from './format.js';
import { t } from './i18n.js';
import { latestPbs, overview, practice } from './stats.js';
import { targetFor } from './targets.js';

const RECENT = 12;
export const PB_SHOWN = 6;

export const pbLabel = (n) => (n === 1 ? t('single') : `Ao${n}`);

// Plain text meant to be pasted into a chat with the coach.
export function buildSummary({ sessions, session, other, settings, targets, period, now }) {
  const avg = (ms) => formatMean(ms, settings);
  const time = (ms) => formatTime(ms, settings);
  const p = practice(sessions, period, now);
  const days = period.days;

  const blocks = [[
    t('sumTitle'),
    t('sumPractice', { days, n: p.current.count, spent: formatDuration(p.current.spent) }),
    t('sumBefore', { days, n: p.previous.count, spent: formatDuration(p.previous.spent) }),
  ]];
  if (p.sessions.length) {
    blocks.push([
      t('sumSessions', { days }),
      ...p.sessions.map(({ session: s, current: c, previous: b }) => {
        const row = { name: s.name, n: c.count, spent: formatDuration(c.spent), mean: c.mean === null ? 'DNF' : avg(c.mean) };
        return c.mean !== null && b.mean !== null
          ? t('sumSessionTrend', { ...row, before: avg(b.mean), beforeN: b.count, gap: gapText(gapOf(c.mean, b.mean), 'trend') })
          : t('sumSessionRow', row);
      }),
    ]);
  }
  const pbs = latestPbs(sessions, settings).slice(0, PB_SHOWN);
  if (pbs.length) {
    blocks.push([
      t('pbTitle'),
      ...pbs.map((x) => t('sumPb', {
        date: formatDate(x.date), name: x.session.name, kind: pbLabel(x.n), time: avg(x.value), previous: avg(x.previous),
      })),
    ]);
  }

  const o = overview(session, settings);
  if (o.count) {
    const target = targetFor(session, targets);
    const block = [
      t('sumSession', { name: session.name }),
      t('sumDates', { from: formatDate(session.solves[0].date), to: formatDate(session.solves.at(-1).date) }),
      t('sumCount', { n: o.count, dnf: o.dnf, plus2: o.plus2 }),
      t('sumBestMean', { best: time(o.best), mean: avg(o.mean) }),
    ];
    for (const a of o.averages) {
      if (a.current !== null) block.push(t('sumAverage', { n: a.n, current: avg(a.current), best: avg(a.best) }));
    }
    if (target.avg) block.push(t('sumTargetAvg', { time: formatShort(target.avg) }));
    if (target.best) block.push(t('sumTargetBest', { time: formatShort(target.best) }));
    const standing = targetStanding(o, target);
    if (standing) block.push(t('sumStanding', { label: standing.label, gap: gapText(standing.gap) }));
    const recent = session.solves.slice(-RECENT);
    block.push(t('sumRecent', { n: recent.length, times: recent.map((s) => formatSolve(s, settings)).join(', ') }));
    blocks.push(block);
  }

  if (other && o.count) {
    const rows = compareSessions(session, other, settings).filter(comparable);
    if (rows.length) {
      blocks.push([
        t('sumCompare', { a: session.name, b: other.name }),
        ...rows.map((r) => t('sumCompareRow', { label: r.label, a: avg(r.a), b: avg(r.b), gap: gapText(gapOf(r.a, r.b)) })),
      ]);
    }
  }
  return blocks.map((b) => b.join('\n')).join('\n\n');
}
