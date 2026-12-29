import { drawBars } from './bar-chart.js';
import { compareSessions, comparable, gapOf, gapText, targetStanding } from './compare.js';
import { h, segmented } from './dom.js';
import { formatDate, formatDay, formatDuration, formatGap, formatMean, formatShort, formatSolve, formatTime, parseTime } from './format.js';
import { locale, t } from './i18n.js';
import { drawProgress } from './progress-chart.js';
import { loadFromCsTimer, openCsTimer } from './source.js';
import { PERIODS, latestPbs, overview, parseData, practice } from './stats.js';
import { PB_SHOWN, buildSummary, pbLabel } from './summary.js';
import { loadTargets, saveTargets, targetFor } from './targets.js';

const main = document.getElementById('main');
const controls = document.getElementById('controls');
const toast = document.getElementById('toast');

const state = {
  data: null,
  seen: '',
  readAt: null,
  sessionId: null,
  otherId: undefined, // undefined: suggest one, null: the user chose none
  period: null, // null: the shortest period with a solve in it
  averageSize: null, // null: Ao12 when the session is long enough
  showEmpty: false,
  tableOpen: false,
  barsOpen: false,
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
  state.readAt = new Date();
  // Leave the page alone when nothing changed: the user may be mid-click.
  const seen = JSON.stringify(result);
  if (seen === state.seen) return;
  state.seen = seen;
  state.data = parseData(result);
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

// Charts need their width, so they are drawn once the page is in place.
let charts = [];
const drawCharts = () => charts.forEach((draw) => draw());

function render() {
  const session = byId(state.sessionId);
  const others = sessions().filter((s) => s !== session && hasSolves(s));
  let other = others.find((s) => s.id === state.otherId) || null;
  if (state.otherId === undefined) {
    // Suggest the last used session of the same puzzle.
    const same = others.filter((s) => session.scramble && s.scramble === session.scramble);
    other = same.length ? same.reduce((a, b) => (b.solves.at(-1).date > a.solves.at(-1).date ? b : a)) : null;
  }
  const now = new Date();
  const period = PERIODS.find((p) => p.days === state.period)
    || PERIODS.find((p) => practice(sessions(), p, now).current.count)
    || PERIODS[0];

  charts = [];
  controls.hidden = false;
  controls.replaceChildren(
    h('button', { type: 'button', onclick: refresh }, t('refresh')),
    h('button', { type: 'button', class: 'primary', onclick: () => copySummary({ session, other, period }) }, t('copy')));
  main.replaceChildren(
    practiceSection(period, now),
    sessionSection(session),
    compareSection(session, others, other),
    sessionsSection(session));
  drawCharts();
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

function sessionLink(s) {
  return h('button', {
    type: 'button',
    class: 'link',
    onclick: () => {
      pickSession(s.id);
      document.getElementById('session').scrollIntoView();
    },
  }, s.name);
}

async function copySummary({ session, other, period }) {
  try {
    await navigator.clipboard.writeText(buildSummary({
      sessions: sessions(), session, other, period, settings: state.data.settings, targets: state.targets,
    }));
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

function gapCell(ms, words) {
  const tone = ms === 0 ? '' : ms > 0 ? 'over' : 'under';
  return h('td', { class: `gap ${tone}` }, gapText(ms, words));
}

/* Practice across all sessions */

const periodName = ({ days, bucket }) => (bucket === 1 && days < 28 ? t('days', { n: days }) : t('weeks', { n: days / 7 }));

function practiceSection(period, now) {
  const p = practice(sessions(), period, now);
  const name = periodName(period);
  const { current, previous } = p;

  let head;
  let lead;
  if (!current.count) {
    head = t('notPlayed', { period: name });
    lead = p.last ? t('lastPlayed', { date: formatDate(p.last) }) : t('neverPlayed');
  } else {
    head = t('played', { period: name, n: current.count, spent: formatDuration(current.spent) });
    const more = current.count - previous.count;
    const longer = current.spent - previous.spent;
    lead = previous.count
      ? t('versusBefore', {
        period: name,
        count: t(more > 0 ? 'moreSolves' : more < 0 ? 'fewerSolves' : 'sameSolves', { n: Math.abs(more) }),
        spent: t(longer > 0 ? 'moreTime' : longer < 0 ? 'lessTime' : 'sameTime', { time: formatDuration(longer) }),
      })
      : t('noneBefore', { period: name });
  }

  return h('section', { class: 'practice', 'aria-label': t('practiceTitle') },
    h('div', { class: 'section-head' },
      h('div', {}, h('h1', {}, head), h('p', { class: 'lead' }, lead)),
      segmented({
        name: 'period',
        label: t('period'),
        value: period.days,
        options: PERIODS.map((x) => [x.days, periodName(x)]),
        onpick: (days) => update({ period: days }),
      })),
    current.count > 0 && practiceBars(period, p),
    h('div', { class: 'columns' },
      current.count > 0 && trendTable(p),
      pbList()),
    current.count > 0 && h('p', { class: 'note' }, t('spentNote')),
    p.undated > 0 && h('p', { class: 'note' }, t('undatedNote', { n: p.undated })));
}

function practiceBars({ bucket }, p) {
  const weekly = bucket > 1;
  const count = p.buckets.length;
  const labelled = (i) => count <= 7 || (count - 1 - i) % (weekly ? 3 : 7) === 0;
  const label = (b) => (weekly ? t('weekRange', { from: formatDay(b.from), to: formatDay(b.to - 1) }) : formatDay(b.from));
  const bars = (value, text) => p.buckets.map((b, i) => ({
    value: value(b), text: text(b), label: label(b), tick: labelled(i) ? formatDay(b.from) : '',
  }));
  const chart = (title, data, format) => {
    const box = h('div', { class: 'chart' });
    charts.push(() => drawBars(box, { title, bars: data, format }));
    return h('figure', {}, h('figcaption', {}, title), box);
  };
  const solvesText = (b) => t('nSolves', { n: b.count });
  const spentText = (b) => formatDuration(b.spent);
  return [
    h('div', { class: 'columns even' },
      chart(t(weekly ? 'solvesPerWeek' : 'solvesPerDay'), bars((b) => b.count, solvesText), String),
      chart(t(weekly ? 'timePerWeek' : 'timePerDay'), bars((b) => b.spent / 60000, spentText), (v) => String(Math.round(v * 10) / 10))),
    h('details', { open: state.barsOpen, ontoggle: (e) => { state.barsOpen = e.target.open; } },
      h('summary', {}, t('showBarsTable')),
      h('div', { class: 'scroll tall', tabindex: 0 }, h('table', {},
        h('thead', {}, h('tr', {}, [t('colDate'), t('solves'), t('colTime')].map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, p.buckets.map((b) => h('tr', {}, h('td', {}, label(b)), h('td', {}, String(b.count)), h('td', {}, spentText(b)))).reverse())))),
  ];
}

function trendTable(p) {
  return h('div', {},
    h('h2', {}, t('trendTitle')),
    h('div', { class: 'scroll' }, h('table', { class: 'ruled trend' },
      h('thead', {}, h('tr', {},
        [t('session'), t('colPlayed'), t('colMeanNow'), t('colMeanBefore'), t('colTrend')].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, p.sessions.map(({ session, current, previous }) => h('tr', {},
        h('th', { scope: 'row' }, sessionLink(session)),
        h('td', {}, t('nSolves', { n: current.count }), h('small', {}, formatDuration(current.spent))),
        h('td', { class: 'mean' }, current.mean === null ? 'DNF' : mean(current.mean)),
        h('td', {}, previous.count === 0 ? '-' : previous.mean === null ? 'DNF' : mean(previous.mean),
          previous.count > 0 && h('small', {}, t('fromSolves', { n: previous.count }))),
        current.mean !== null && previous.mean !== null
          ? gapCell(gapOf(current.mean, previous.mean), 'trend')
          : h('td', { class: 'quiet' }, previous.count ? '-' : t('noBefore'))))))));
}

function pbList() {
  const pbs = latestPbs(sessions(), state.data.settings).slice(0, PB_SHOWN);
  return h('div', {},
    h('h2', {}, t('pbTitle')),
    pbs.length === 0
      ? h('p', { class: 'note' }, t('pbEmpty'))
      : h('ol', { class: 'pbs' }, pbs.map((x) => h('li', {},
        h('div', {}, h('strong', {}, `${pbLabel(x.n)} ${mean(x.value)}`), h('span', {}, x.session.name)),
        h('div', { class: 'side' }, h('span', {}, formatDate(x.date)), h('span', {}, t('pbBeat', { time: mean(x.previous) })))))));
}

/* One session */

const sessionOption = (s, selected) =>
  h('option', { value: s.id, selected }, hasSolves(s) ? s.name : t('emptyOption', { name: s.name }));

function targetFields(session) {
  const target = targetFor(session, state.targets);
  const error = h('p', { class: 'form-error', role: 'alert' });
  const field = (key, label) => h('label', { class: 'field' }, h('span', {}, label),
    h('input', {
      type: 'text',
      name: `target-${key}`,
      value: target[key] ? formatShort(target[key]) : '',
      title: t('targetHint'),
      autocomplete: 'off',
      onchange: (e) => {
        const text = e.target.value.trim();
        const ms = parseTime(text);
        if (text && !ms) {
          e.target.setAttribute('aria-invalid', 'true');
          error.textContent = t('targetInvalid');
          return;
        }
        const targets = { ...state.targets, [session.name]: { ...target, [key]: ms } };
        saveTargets(targets);
        update({ targets });
      },
    }));
  return h('div', { class: 'targets' },
    h('div', { class: 'target-fields' }, field('avg', t('targetAvg')), field('best', t('targetBest'))),
    error);
}

function sessionSection(session) {
  const { settings } = state.data;
  const o = overview(session, settings);
  const target = targetFor(session, state.targets);
  const standing = targetStanding(o, target);
  const item = (label, value, note) => h('div', {}, h('dt', {}, label), h('dd', {}, value), h('dd', { class: 'sub' }, note));
  return h('section', { id: 'session' },
    h('div', { class: 'section-head' },
      h('h2', {}, t('sessionTitle')),
      h('label', { class: 'field' }, h('span', {}, t('session')),
        h('select', { name: 'session', onchange: (e) => pickSession(Number(e.target.value)) },
          sessions().map((s) => sessionOption(s, s === session))))),
    h('dl', { class: 'stats' },
      item(t('solves'), String(o.count), o.dnf ? t('dnfCount', { n: o.dnf }) : t('noDnf')),
      item(t('best'), time(o.best), ''),
      item(t('mean'), mean(o.mean), o.dnf ? t('meanNote') : ''),
      o.averages.map((a) => item(`Ao${a.n}`, mean(a.current),
        a.current === null ? t('needSolves', { n: a.n }) : t('bestIs', { time: mean(a.best) })))),
    targetFields(session),
    standing && h('p', { class: 'lead' }, standing.gap === 0
      ? t('standingSame', { label: standing.label, time: mean(standing.value) })
      : t(standing.gap > 0 ? 'standingSlower' : 'standingFaster', { label: standing.label, time: mean(standing.value), gap: formatGap(standing.gap), target: formatShort(target.avg) })),
    o.count ? progress(session, o, target) : h('p', { class: 'note' }, t('sessionEmpty')));
}

function progress(session, o, target) {
  const { settings } = state.data;
  const size = state.averageSize || (o.count >= 12 ? 12 : 5);
  const average = o.averages.find((a) => a.n === size);
  const box = h('div', { class: 'chart' });
  charts.push(() => drawProgress(box, { solves: session.solves, average, target, settings }));

  const details = h('details', { open: state.tableOpen }, h('summary', {}, t('showTable')));
  const fill = () => {
    state.tableOpen = details.open;
    if (details.open && details.childElementCount === 1) details.append(solveTable(session));
  };
  details.addEventListener('toggle', fill);
  if (state.tableOpen) fill();

  return [
    h('div', { class: 'section-head' },
      h('ul', { class: 'legend' },
        h('li', { class: 'k-dot' }, t('legendSolve')),
        average.current !== null && h('li', { class: 'k-line' }, t('legendAverage', { n: size })),
        o.dnf > 0 && h('li', { class: 'k-dnf' }, 'DNF')),
      segmented({
        name: 'average',
        label: t('averageLine'),
        value: size,
        options: o.averages.map((a) => [a.n, `Ao${a.n}`, o.count < a.n]),
        onpick: (averageSize) => update({ averageSize }),
      })),
    box,
    details,
  ];
}

function solveTable(session) {
  return h('div', { class: 'scroll tall', tabindex: 0 }, h('table', {},
    h('thead', {}, h('tr', {}, [t('colNumber'), t('colTime'), t('colDate')].map((c) => h('th', { scope: 'col' }, c)))),
    h('tbody', {}, session.solves.map((s, i) => h('tr', {},
      h('td', {}, String(i + 1)),
      h('td', { class: 'mean' }, formatSolve(s, state.data.settings)),
      h('td', {}, formatDate(s.date)))).reverse())));
}

/* Comparison */

function compareSection(session, others, other) {
  const title = h('h2', {}, t('compareTitle'));
  if (!others.length || !hasSolves(session)) {
    return h('section', {}, title, h('p', { class: 'note' }, t('compareEmpty')));
  }
  const head = h('div', { class: 'section-head' }, title,
    h('label', { class: 'field' }, h('span', {}, t('comparePick', { name: session.name })),
      h('select', { name: 'other', onchange: (e) => update({ otherId: Number(e.target.value) || null }) },
        h('option', { value: '', selected: !other }, t('compareNone')),
        others.map((s) => sessionOption(s, s === other)))));
  if (!other) return h('section', {}, head, h('p', { class: 'note' }, t('compareHint')));

  const rows = compareSessions(session, other, state.data.settings);
  const gap = comparable(rows[0]) ? gapOf(rows[0].a, rows[0].b) : null;
  return h('section', {}, head,
    gap !== null && h('p', { class: 'lead' }, gap === 0
      ? t('compareLeadSame')
      : t(gap > 0 ? 'compareSlower' : 'compareFaster', { a: session.name, b: other.name, gap: formatGap(gap) })),
    h('div', { class: 'scroll' }, h('table', { class: 'ruled compare' },
      h('thead', {}, h('tr', {}, [t('colStat'), session.name, other.name, t('colDiff')].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, rows.map((r) => h('tr', {},
        h('th', { scope: 'row' }, r.label),
        h('td', { class: 'mean' }, mean(r.a)),
        h('td', { class: 'mean' }, mean(r.b)),
        comparable(r) ? gapCell(gapOf(r.a, r.b)) : h('td', { class: 'quiet' }, '-')))))));
}

/* All sessions */

function sessionsSection(session) {
  const { settings } = state.data;
  const empty = sessions().filter((s) => !hasSolves(s)).length;
  const list = sessions().filter((s) => state.showEmpty || hasSolves(s));
  return h('section', {},
    h('h2', {}, t('sessionsTitle')),
    h('p', { class: 'note' }, t('sessionsNote')),
    h('div', { class: 'scroll' }, h('table', { class: 'ruled sessions' },
      h('thead', {}, h('tr', {},
        [t('session'), t('solves'), t('best'), t('mean'), 'Ao5', 'Ao12', 'Ao100'].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, list.map((s) => {
        const o = overview(s, settings);
        return h('tr', { class: s === session && 'current' },
          h('th', { scope: 'row' }, sessionLink(s)),
          h('td', {}, String(o.count), o.dnf > 0 && h('small', {}, t('dnfCount', { n: o.dnf }))),
          h('td', {}, time(o.best)),
          h('td', {}, mean(o.mean)),
          o.averages.map((a) => h('td', {}, mean(a.current), a.best !== null && h('small', {}, mean(a.best)))));
      })))),
    empty > 0 && h('button', { type: 'button', name: 'empty', onclick: () => update({ showEmpty: !state.showEmpty }) },
      state.showEmpty ? t('hideEmpty') : t('showEmpty', { n: empty })));
}

/* Start */

document.getElementById('footer').textContent = t('footer');
main.replaceChildren(h('p', { class: 'message' }, t('loading')));
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  drawCharts();
});
// New solves show up when the user comes back from the csTimer tab or window.
window.addEventListener('focus', refresh);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});
refresh();
