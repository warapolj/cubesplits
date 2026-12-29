import { h, svg } from './dom.js';
import { formatMean, formatShort, formatSolve } from './format.js';
import { t } from './i18n.js';
import { formatDate } from './summary.js';

const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600].map((s) => s * 1000);
const HEIGHT = 300;
const PAD = { top: 16, right: 116, bottom: 44, left: 52 };

function yScale(values) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const spread = Math.max(hi - lo, hi * 0.1, 100);
  const step = STEPS.find((s) => spread / s <= 6) || STEPS.at(-1);
  const from = Math.max(0, Math.floor((lo - spread * 0.05) / step) * step);
  const to = Math.ceil((hi + spread * 0.05) / step) * step;
  const ticks = [];
  for (let v = from; v <= to; v += step) ticks.push(v);
  return { from, to, ticks };
}

function xTicks(n, width) {
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((s) => (n / s) * 56 <= width) || 10000;
  const ticks = [1];
  for (let v = step; v <= n; v += step) if (v - 1 >= step * 0.6) ticks.push(v);
  return ticks;
}

// Draws into `box` for its current width.
export function drawProgress(box, { solves, average, target, settings }) {
  const width = Math.max(box.clientWidth, 320);
  const right = target ? PAD.right : 20;
  const plotW = width - PAD.left - right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const goals = target
    ? [['avg', 'targetAvgLine'], ['best', 'targetBestLine']].filter(([k]) => target[k]).map(([k, key]) => ({ k, ms: target[k], text: t(key, { time: formatShort(target[k]) }) }))
    : [];

  const times = solves.map((s) => (s.dnf ? null : s.time));
  const shown = times.filter((v) => v !== null);
  let values = shown.reduce((a, v) => [Math.min(a[0], v), Math.max(a[1], v)], [Infinity, -Infinity]);
  if (!shown.length) values = goals.length ? [] : [0, 10000];
  const { from, to, ticks } = yScale([...values, ...goals.map((g) => g.ms)]);
  const x = (i) => PAD.left + (solves.length === 1 ? plotW / 2 : (i / (solves.length - 1)) * plotW);
  const y = (ms) => PAD.top + plotH - ((ms - from) / (to - from)) * plotH;
  const base = PAD.top + plotH;

  let line = '';
  let pen = false;
  average.all.forEach((v, i) => {
    if (v === null || v < 0) {
      pen = false;
      return;
    }
    line += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    // A lone point between two DNF averages still shows as a dot.
    if (!pen) line += 'h0';
    pen = true;
  });
  const dots = times.map((v, i) => (v === null ? '' : `M${x(i).toFixed(1)} ${y(v).toFixed(1)}h0`)).join('');
  const crosses = times.map((v, i) => (v === null ? `M${(x(i) - 3).toFixed(1)} ${base - 9}l6 6m0 -6l-6 6` : '')).join('');

  // Keep the two target labels apart when the lines are close.
  const labels = goals.map((g) => ({ ...g, ly: y(g.ms) }));
  if (labels.length === 2 && labels[1].ly - labels[0].ly < 16) {
    const mid = (labels[0].ly + labels[1].ly) / 2;
    const upper = labels[0].ly <= labels[1].ly ? 0 : 1;
    labels[upper].ly = mid - 8;
    labels[1 - upper].ly = mid + 8;
  }

  const cursor = svg('g', { class: 'cursor', visibility: 'hidden' },
    svg('line', { y1: PAD.top, y2: base }),
    svg('circle', { r: 5 }));
  const chart = svg('svg', { width, height: HEIGHT, role: 'img', tabindex: 0, 'aria-label': t('chartLabel', { n: solves.length }) },
    ticks.map((v) => [
      svg('line', { class: v === from ? 'axis' : 'grid', x1: PAD.left, x2: width - right, y1: y(v), y2: y(v) }),
      svg('text', { class: 'tick', x: PAD.left - 10, y: y(v) + 4, 'text-anchor': 'end' }, formatShort(v)),
    ]),
    xTicks(solves.length, plotW).map((n) => svg('text', { class: 'tick', x: x(n - 1), y: base + 20, 'text-anchor': 'middle' }, String(n))),
    svg('text', { class: 'tick', x: PAD.left + plotW / 2, y: HEIGHT - 4, 'text-anchor': 'middle' }, 'Solve'),
    labels.map((g) => [
      svg('line', { class: `goal ${g.k}`, x1: PAD.left, x2: width - right, y1: y(g.ms), y2: y(g.ms) }),
      svg('text', { class: 'goal-label', x: width - right + 8, y: g.ly + 4 }, g.text),
    ]),
    svg('path', { class: 'dots', d: dots, 'stroke-width': solves.length > 400 ? 4 : 7 }),
    svg('path', { class: 'dnf', d: crosses }),
    svg('path', { class: 'average', d: line }),
    cursor);

  const tip = h('div', { class: 'tooltip', hidden: true, role: 'status' });
  let index = -1;
  const show = (i) => {
    index = Math.max(0, Math.min(solves.length - 1, i));
    const s = solves[index];
    const avg = average.all[index];
    cursor.setAttribute('visibility', 'visible');
    cursor.firstChild.setAttribute('x1', x(index));
    cursor.firstChild.setAttribute('x2', x(index));
    cursor.lastChild.setAttribute('cx', x(index));
    cursor.lastChild.setAttribute('cy', s.dnf ? base - 6 : y(s.time));
    const lines = [t('solveN', { n: index + 1 }), formatDate(s.date)];
    if (avg !== null) lines.unshift(`${t('legendAverage', { n: average.n })} ${formatMean(avg, settings)}`);
    tip.replaceChildren(h('strong', {}, formatSolve(s, settings)), ...lines.map((l) => h('span', {}, l)));
    tip.hidden = false;
    const left = x(index) + 14 + tip.offsetWidth > width ? x(index) - 14 - tip.offsetWidth : x(index) + 14;
    tip.style.left = `${left}px`;
  };
  const hide = () => {
    index = -1;
    tip.hidden = true;
    cursor.setAttribute('visibility', 'hidden');
  };
  chart.addEventListener('pointermove', (e) => {
    const px = e.clientX - chart.getBoundingClientRect().left;
    show(solves.length === 1 ? 0 : Math.round(((px - PAD.left) / plotW) * (solves.length - 1)));
  });
  chart.addEventListener('pointerleave', hide);
  chart.addEventListener('blur', hide);
  chart.addEventListener('focus', () => {
    if (index < 0 && chart.matches(':focus-visible')) show(solves.length - 1);
  });
  chart.addEventListener('keydown', (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    show(index < 0 ? solves.length - 1 : index + move);
  });
  box.replaceChildren(chart, tip);
}
