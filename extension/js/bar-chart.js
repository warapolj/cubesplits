import { h, svg } from './dom.js';
import { t } from './i18n.js';

const HEIGHT = 190;
const PAD = { top: 24, right: 4, bottom: 26, left: 40 };
const STEPS = [0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 3000, 6000];

// bars: [{ value, label, tick, text }], where `tick` may be empty to skip a label.
export function drawBars(box, { title, bars, format }) {
  const width = Math.max(box.clientWidth, 260);
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const base = PAD.top + plotH;
  const max = Math.max(...bars.map((b) => b.value));
  const step = STEPS.find((s) => max / s <= 4) || Math.ceil(max / 4);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => Math.round(i * step * 10) / 10);
  const y = (v) => base - (v / top) * plotH;
  const slot = plotW / bars.length;
  const barW = Math.min(36, slot - 2);
  const mid = (i) => PAD.left + slot * (i + 0.5);

  const shape = (b, i) => {
    const x = mid(i) - barW / 2;
    const height = Math.max(base - y(b.value), 1);
    const r = Math.min(4, height, barW / 2);
    return svg('path', { class: 'column', d: `M${x} ${base}v${r - height}q0 ${-r} ${r} ${-r}h${barW - 2 * r}q${r} 0 ${r} ${r}v${height - r}z` });
  };
  const columns = bars.map((b, i) => (b.value > 0 ? shape(b, i) : null));
  const peak = bars.findIndex((b) => b.value === max);

  const chart = svg('svg', { width, height: HEIGHT, role: 'img', tabindex: 0, 'aria-label': t('barsLabel', { title }) },
    ticks.map((v) => [
      svg('line', { class: v === 0 ? 'axis' : 'grid', x1: PAD.left, x2: width - PAD.right, y1: y(v), y2: y(v) }),
      svg('text', { class: 'tick', x: PAD.left - 8, y: y(v) + 4, 'text-anchor': 'end' }, String(v)),
    ]),
    columns,
    max > 0 && svg('text', { class: 'peak', x: mid(peak), y: y(max) - 6, 'text-anchor': 'middle' }, format(max)),
    // The last label ends at the edge when its bar is too narrow to centre it.
    bars.map((b, i) => b.tick && svg('text', i === bars.length - 1 && slot < 50
      ? { class: 'tick', x: width - PAD.right, y: base + 19, 'text-anchor': 'end' }
      : { class: 'tick', x: mid(i), y: base + 19, 'text-anchor': 'middle' }, b.tick)));

  const tip = h('div', { class: 'tooltip', hidden: true, role: 'status' });
  let index = -1;
  const mark = (i, on) => columns[i]?.classList.toggle('active', on);
  const show = (i) => {
    mark(index, false);
    index = Math.max(0, Math.min(bars.length - 1, i));
    mark(index, true);
    tip.replaceChildren(h('strong', {}, bars[index].text), h('span', {}, bars[index].label));
    tip.hidden = false;
    tip.style.left = `${Math.max(0, Math.min(width - tip.offsetWidth, mid(index) - tip.offsetWidth / 2))}px`;
  };
  const hide = () => {
    mark(index, false);
    index = -1;
    tip.hidden = true;
  };
  chart.addEventListener('pointermove', (e) => show(Math.floor((e.clientX - chart.getBoundingClientRect().left - PAD.left) / slot)));
  chart.addEventListener('pointerleave', hide);
  chart.addEventListener('blur', hide);
  chart.addEventListener('focus', () => {
    if (index < 0 && chart.matches(':focus-visible')) show(bars.length - 1);
  });
  chart.addEventListener('keydown', (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    show(index < 0 ? bars.length - 1 : index + move);
  });
  box.replaceChildren(chart, tip);
}
