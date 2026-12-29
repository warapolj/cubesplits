import { compareSessions, comparable, gapOf, gapText, phaseNames } from './compare.js';
import { h, segmented } from './dom.js';
import { formatGap, formatMean, formatShort, formatSolve, formatTime } from './format.js';
import { locale, t } from './i18n.js';
import { drawProgress } from './progress-chart.js';
import { loadFromCsTimer, openCsTimer } from './source.js';
import { overview, parseData, splits, worstPhase } from './stats.js';
import { buildSummary, formatDate } from './summary.js';
import { openTargetEditor } from './target-editor.js';
import { loadTargets, phasePlan, saveTargets, targetFor, totalOf } from './targets.js';

const main = document.getElementById('main');
const controls = document.getElementById('controls');
const toast = document.getElementById('toast');

const state = {
  data: null,
  readAt: null,
  sessionId: null,
  otherId: undefined, // undefined: suggest one, null: the user chose none
  limit: 0,
  averageSize: null, // null: Ao12 when the session is long enough
  showEmpty: false,
  tableOpen: false,
  targets: loadTargets(),
};

const mean = (ms) => formatMean(ms, state.data.settings);
const time = (ms) => formatTime(ms, state.data.settings);
const sessions = () => state.data.sessions;
const byId = (id) => sessions().find((s) => s.id === id) || null;
const hasSolves = (s) => s.solves.length > 0;

/* Reading */

let reading = false;
async function refresh() {
  if (reading) return;
  reading = true;
  main.setAttribute('aria-busy', 'true');
  const result = await loadFromCsTimer();
  reading = false;
  main.removeAttribute('aria-busy');
  if (result.status !== 'ok') {
    if (state.data) showBanner(t('stale', { time: state.readAt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) }));
    else renderMessage(result);
    return;
  }
  showBanner('');
  state.data = parseData(result);
  state.readAt = new Date();
  if (!byId(state.sessionId)) {
    const current = byId(state.data.currentId);
    state.sessionId = (current && hasSolves(current) ? current : sessions().find(hasSolves) || current || sessions()[0]).id;
  }
  update({});
}

function showBanner(text) {
  const banner = document.getElementById('banner');
  banner.textContent = text;
  banner.hidden = !text;
}

function renderMessage({ status, message }) {
  controls.hidden = true;
  const [title, body] = {
    'no-tab': [t('noTabTitle'), t('noTabBody')],
    empty: [t('noDataTitle'), t('noDataBody')],
    error: [t('errorTitle'), t('errorBody', { message })],
  }[status];
  main.replaceChildren(h('section', { class: 'message' },
    h('h1', {}, title),
    h('p', {}, body),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'primary', onclick: openCsTimer }, t('openCsTimer')),
      status !== 'no-tab' && h('button', { type: 'button', onclick: refresh }, t('refresh')))));
}

/* Rendering */

function render() {
  const session = byId(state.sessionId);
  const others = sessions().filter((s) => s !== session && hasSolves(s));
  if (state.otherId === undefined) {
    const { count } = phasePlan(session, state.targets);
    const match = count && others.filter((s) => phasePlan(s, state.targets).count === count);
    state.suggested = match?.length ? match.reduce((a, b) => (b.solves.at(-1).date > a.solves.at(-1).date ? b : a)) : null;
  }
  const other = state.otherId === undefined ? state.suggested : others.find((s) => s.id === state.otherId) || null;

  controls.hidden = false;
  renderControls(session, other);
  main.replaceChildren(
    splitsSection(session),
    overviewSection(session),
    progressSection(session),
    compareSection(session, others, other),
    sessionsSection(session));
  drawChart();
}

// Re-rendering replaces the control the user just used, so give focus back.
function update(change) {
  const active = document.activeElement;
  const key = active?.name && `[name="${active.name}"]${active.type === 'radio' ? `[value="${active.value}"]` : ''}`;
  const { scrollX, scrollY } = window;
  Object.assign(state, change);
  render();
  window.scrollTo(scrollX, scrollY);
  if (key) document.querySelector(key)?.focus({ preventScroll: true });
}

const pickSession = (id) => update({ sessionId: id, otherId: undefined, averageSize: null });

const sessionOption = (s, selected) =>
  h('option', { value: s.id, selected }, hasSolves(s) ? s.name : t('emptyOption', { name: s.name }));

function renderControls(session, other) {
  controls.replaceChildren(
    h('label', { class: 'field' }, h('span', {}, t('session')),
      h('select', { name: 'session', onchange: (e) => pickSession(Number(e.target.value)) },
        sessions().map((s) => sessionOption(s, s === session)))),
    segmented({
      name: 'window',
      label: t('windowLabel'),
      value: state.limit,
      options: [[12, t('windowLast', { n: 12 })], [50, t('windowLast', { n: 50 })], [0, t('windowAll')]],
      onpick: (limit) => update({ limit }),
    }),
    h('div', { class: 'actions' },
      h('button', { type: 'button', onclick: refresh }, t('refresh')),
      h('button', { type: 'button', class: 'primary', onclick: () => copySummary(session, other) }, t('copy'))));
}

async function copySummary(session, other) {
  const { settings } = state.data;
  try {
    await navigator.clipboard.writeText(buildSummary({ session, other, settings, targets: state.targets, limit: state.limit }));
    showToast(t('copied'));
  } catch {
    showToast(t('copyFailed'));
  }
}

let toastTimer;
function showToast(text) {
  toast.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 4000);
}

function gapCell(ms) {
  if (ms === null) return h('td', { class: 'gap' }, '-');
  const tone = ms === 0 ? '' : ms > 0 ? 'over' : 'under';
  return h('td', { class: `gap ${tone}` }, gapText(ms));
}

/* Splits against the target */

function targetPicker(session) {
  const { sets, assign } = state.targets;
  const active = targetFor(session, state.targets);
  const setTargets = (targets) => {
    saveTargets(targets);
    update({ targets });
  };
  return h('div', { class: 'target-picker' },
    h('label', { class: 'field' }, h('span', {}, t('target')),
      h('select', { name: 'target', onchange: (e) => setTargets({ sets, assign: { ...assign, [session.name]: e.target.value } }) },
        h('option', { value: 'none', selected: !active }, t('targetNone')),
        sets.map((s) => h('option', { value: s.id, selected: s === active }, s.name)))),
    h('button', {
      type: 'button',
      onclick: () => openTargetEditor({
        sets,
        currentId: active?.id,
        onsave: (next) => setTargets({
          sets: next,
          // Drop picks that point to a deleted set.
          assign: Object.fromEntries(Object.entries(assign).filter(([, id]) => id === 'none' || next.some((s) => s.id === id))),
        }),
      }),
    }, t('editTargets')));
}

function splitsSection(session) {
  const plan = phasePlan(session, state.targets);
  const s = splits(session, plan.count, state.limit);
  const goals = plan.matches ? plan.set.phases : null;

  let head;
  let detail;
  let worst = -1;
  if (!plan.count) {
    [head, detail] = [t('notSplit'), t('notSplitDetail')];
  } else if (!s) {
    [head, detail] = [t('noUsable', { count: plan.count }), t('noUsableDetail')];
  } else if (!goals) {
    head = t('noTargetHead');
    detail = plan.set?.phases.length
      ? t('phaseMismatch', { count: plan.count, set: plan.set.name, want: plan.set.phases.length })
      : t('noTargetDetail');
  } else {
    const w = worstPhase(s.phases, goals.map((g) => g.avg));
    const gap = gapOf(s.phases[w], goals[w].avg);
    if (gap > 0) {
      worst = w;
      head = t('worstOver', { phase: goals[w].name });
      detail = t('worstOverDetail', { mean: mean(s.phases[w]), target: formatShort(goals[w].avg), gap: formatGap(gap) });
    } else {
      head = t('allOnTarget');
      detail = t('allOnTargetDetail', { phase: goals[w].name, gap: formatGap(gap) });
    }
  }

  return h('section', { class: 'splits', 'aria-label': t('splitsTitle') },
    h('div', { class: 'section-head' },
      h('div', {}, h('h1', {}, head), h('p', { class: 'lead' }, detail)),
      targetPicker(session)),
    s && splitsTable(plan, s, goals, worst),
    s && h('p', { class: 'note' }, t('basis', { used: s.used, count: plan.count }), s.plus2 && ` ${t('basisPlus2')}`));
}

function splitsTable(plan, s, goals, worst) {
  const names = phaseNames(plan);
  const max = Math.max(...s.phases, ...(goals || []).map((g) => g.avg));
  const total = goals && totalOf(plan.set);
  const pct = (ms) => `${(ms / max) * 100}%`;

  const bar = (ms, goal) => h('div', { class: 'bar', 'aria-hidden': 'true' },
    h('span', { class: 'fill', vars: { '--w': pct(goal ? Math.min(ms, goal) : ms) } }),
    goal && ms > goal && h('span', { class: 'excess', vars: { '--x': pct(goal), '--w': pct(ms - goal) } }),
    goal && h('span', { class: 'goal', vars: { '--x': pct(goal) } }));

  const cells = (ms, goal, best) => [
    h('td', { class: 'mean' }, mean(ms)),
    goals && h('td', {}, formatShort(goal.avg)),
    goals && gapCell(gapOf(ms, goal.avg)),
    h('td', { class: 'pb' }, time(best)),
    goals && h('td', {}, formatShort(goal.best)),
  ];

  return [
    goals && h('ul', { class: 'legend' },
      h('li', { class: 'k-fill' }, t('legendTime')),
      h('li', { class: 'k-excess' }, t('legendOver')),
      h('li', { class: 'k-goal' }, t('legendTarget'))),
    h('div', { class: 'scroll' }, h('table', { class: 'split-table' },
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, t('phase')),
        h('th', { class: 'bar-cell' }, h('span', { class: 'sr-only' }, t('legendTime'))),
        h('th', { scope: 'col' }, t('colMean')),
        goals && h('th', { scope: 'col' }, t('colTarget')),
        goals && h('th', { scope: 'col' }, t('colGap')),
        h('th', { scope: 'col', class: 'pb' }, t('colBestSolve')),
        goals && h('th', { scope: 'col' }, t('colBestTarget')))),
      h('tbody', {}, s.phases.map((ms, i) => h('tr', { class: i === worst && 'worst' },
        h('th', { scope: 'row' }, names[i]),
        h('td', { class: 'bar-cell' }, bar(ms, goals?.[i].avg)),
        cells(ms, goals?.[i], s.best.phases[i])))),
      h('tfoot', {}, h('tr', {},
        h('th', { scope: 'row' }, t('total')),
        h('td', { class: 'bar-cell' }),
        cells(s.total, total, s.best.raw))))),
  ];
}

/* Overview of the selected session */

function overviewSection(session) {
  const o = overview(session, state.data.settings);
  const item = (label, value, note) => h('div', {}, h('dt', {}, label), h('dd', {}, value), h('dd', { class: 'sub' }, note));
  return h('section', {},
    h('h2', {}, t('overviewTitle', { name: session.name })),
    h('dl', { class: 'stats' },
      item(t('solves'), String(o.count), o.dnf ? t('dnfCount', { n: o.dnf }) : t('noDnf')),
      item(t('best'), time(o.best), ''),
      item(t('mean'), mean(o.mean), o.dnf ? t('meanNote') : ''),
      o.averages.map((a) => item(`Ao${a.n}`, mean(a.current),
        a.current === null ? t('needSolves', { n: a.n }) : t('bestIs', { time: mean(a.best) })))));
}

/* Progress */

let drawChart = () => {};

function progressSection(session) {
  drawChart = () => {};
  if (!hasSolves(session)) {
    return h('section', {}, h('h2', {}, t('progressTitle')), h('p', { class: 'note' }, t('progressEmpty')));
  }
  const { settings } = state.data;
  const o = overview(session, settings);
  const size = state.averageSize || (o.count >= 12 ? 12 : 5);
  const average = o.averages.find((a) => a.n === size);
  const set = targetFor(session, state.targets);
  const box = h('div', { class: 'chart' });
  drawChart = () => drawProgress(box, { solves: session.solves, average, target: set && totalOf(set), settings });

  const details = h('details', { open: state.tableOpen }, h('summary', {}, t('showTable')));
  const fill = () => {
    state.tableOpen = details.open;
    if (details.open && details.childElementCount === 1) details.append(solveTable(session));
  };
  details.addEventListener('toggle', fill);
  if (state.tableOpen) fill();

  return h('section', {},
    h('div', { class: 'section-head' },
      h('h2', {}, t('progressTitle')),
      segmented({
        name: 'average',
        label: t('averageLine'),
        value: size,
        options: o.averages.map((a) => [a.n, `Ao${a.n}`, o.count < a.n]),
        onpick: (averageSize) => update({ averageSize }),
      })),
    h('ul', { class: 'legend' },
      h('li', { class: 'k-dot' }, t('legendSolve')),
      average.current !== null && h('li', { class: 'k-line' }, t('legendAverage', { n: size })),
      o.dnf > 0 && h('li', { class: 'k-dnf' }, 'DNF')),
    box,
    details);
}

function solveTable(session) {
  const plan = phasePlan(session, state.targets);
  const names = phaseNames(plan);
  return h('div', { class: 'scroll tall', tabindex: 0 }, h('table', {},
    h('thead', {}, h('tr', {},
      [t('colNumber'), t('colTime'), ...names, t('colDate')].map((c) => h('th', { scope: 'col' }, c)))),
    h('tbody', {}, session.solves.map((s, i) => h('tr', {},
      h('td', {}, String(i + 1)),
      h('td', { class: 'mean' }, formatSolve(s, state.data.settings)),
      names.map((_, p) => h('td', {}, s.phases.length === names.length ? time(s.phases[p]) : '-')),
      h('td', {}, formatDate(s.date)))).reverse())));
}

/* Comparison */

function compareSection(session, others, other) {
  const title = h('h2', {}, t('compareTitle'));
  if (!others.length || !hasSolves(session)) {
    return h('section', {}, title, h('p', { class: 'note' }, t('compareEmpty')));
  }
  const picker = h('label', { class: 'field' }, h('span', {}, t('comparePick', { name: session.name })),
    h('select', { name: 'other', onchange: (e) => update({ otherId: Number(e.target.value) || null }) },
      h('option', { value: '', selected: !other }, t('compareNone')),
      others.map((s) => sessionOption(s, s === other))));
  const head = h('div', { class: 'section-head' }, title, picker);
  if (!other) return h('section', {}, head, h('p', { class: 'note' }, t('compareHint')));

  const c = compareSessions(session, other, state.targets, state.data.settings, state.limit);
  const rows = c.phases?.rows || [];
  let lead = t('compareNoPhases');
  let top = null;
  if (rows.length) {
    top = rows.reduce((a, b) => (Math.abs(b.a - b.b) > Math.abs(a.a - a.b) ? b : a));
    const gap = gapOf(top.a, top.b);
    lead = gap === 0
      ? t('compareSame')
      : t(gap < 0 ? 'compareFaster' : 'compareSlower', { phase: top.label, name: session.name, gap: formatGap(gap) });
  }
  const max = Math.max(...rows.flatMap((r) => [r.a, r.b]));
  const pair = (r) => h('div', { class: 'pair', 'aria-hidden': 'true' },
    h('span', { class: 'a', vars: { '--w': `${(r.a / max) * 100}%` } }),
    h('span', { class: 'b', vars: { '--w': `${(r.b / max) * 100}%` } }));
  const line = (r, withBar) => h('tr', { class: r === top && 'worst' },
    h('th', { scope: 'row' }, r.label),
    h('td', { class: 'bar-cell' }, withBar && pair(r)),
    h('td', { class: 'mean' }, mean(r.a)),
    h('td', { class: 'mean' }, mean(r.b)),
    gapCell(comparable(r) ? gapOf(r.a, r.b) : null));

  return h('section', {}, head,
    h('p', { class: 'lead' }, lead),
    h('div', { class: 'scroll' }, h('table', { class: 'split-table compare' },
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, rows.length ? t('phase') : t('total')),
        h('th', { class: 'bar-cell' }),
        h('th', { scope: 'col', class: 'k-a' }, session.name),
        h('th', { scope: 'col', class: 'k-b' }, other.name),
        h('th', { scope: 'col' }, t('colDiff')))),
      h('tbody', {}, rows.map((r) => line(r, true))),
      h('tfoot', {}, c.totals.map((r) => line(r, false))))),
    c.phases && h('p', { class: 'note' }, t('compareBasis', {
      a: c.phases.usedA, nameA: session.name, b: c.phases.usedB, nameB: other.name,
    })),
    h('p', { class: 'note' }, t('compareScope')));
}

/* All sessions */

function sessionsSection(session) {
  const { settings } = state.data;
  const empty = sessions().filter((s) => !hasSolves(s)).length;
  const list = sessions().filter((s) => state.showEmpty || hasSolves(s) || s === session);
  return h('section', {},
    h('h2', {}, t('sessionsTitle')),
    h('p', { class: 'note' }, t('sessionsNote')),
    h('div', { class: 'scroll' }, h('table', { class: 'sessions' },
      h('thead', {}, h('tr', {},
        [t('session'), t('solves'), t('best'), t('mean'), 'Ao5', 'Ao12', 'Ao100'].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, list.map((s) => {
        const o = overview(s, settings);
        return h('tr', { class: s === session && 'current' },
          h('th', { scope: 'row' }, h('button', {
            type: 'button',
            class: 'link',
            'aria-current': s === session && 'true',
            onclick: () => { pickSession(s.id); window.scrollTo(0, 0); },
          }, s.name)),
          h('td', {}, String(o.count), o.dnf > 0 && h('small', {}, t('dnfCount', { n: o.dnf }))),
          h('td', {}, time(o.best)),
          h('td', {}, mean(o.mean)),
          o.averages.map((a) => h('td', {}, mean(a.current), a.best !== null && h('small', {}, mean(a.best)))));
      })))),
    empty > 0 && h('button', { type: 'button', onclick: () => update({ showEmpty: !state.showEmpty }) },
      state.showEmpty ? t('hideEmpty') : t('showEmpty', { n: empty })));
}

/* Start */

document.getElementById('footer').textContent = t('footer');
main.replaceChildren(h('p', { class: 'message' }, t('loading')));
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  drawChart();
});
// New solves show up when the user comes back from the csTimer tab. Not while
// editing targets, which would be drawn over.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !document.querySelector('dialog[open]')) refresh();
});
refresh();
