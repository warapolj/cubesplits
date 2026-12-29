import test from 'node:test';
import assert from 'node:assert/strict';
import { DNF, averageOf, overview, parseData, parseSolve, phaseCount, rollingAverage, splits, trimFor, worstPhase } from '../extension/js/stats.js';
import { formatMean, formatShort, formatTime, parseTime } from '../extension/js/format.js';
import { defaultSet, phasePlan, totalOf } from '../extension/js/targets.js';

const S = { unit: 10, format: 'h', trim: 'p5', trimr: 'a' };
const session = (list, extra = {}) => ({ id: 1, name: 'x', scramble: '', solves: list.map((t) => parseSolve(t, 0, 10)), ...extra });

test('phases are cumulative and stored last first', () => {
  const s = parseSolve([0, 150009, 127000, 111000, 82000, 37005], 0, 10);
  assert.deepEqual(s.phases, [37000, 44990, 29000, 16000, 23000]);
  assert.equal(s.time, 150000);
});

test('+2 counts in the time but not in the phases', () => {
  const s = parseSolve([2000, 10000, 4000], 0, 10);
  assert.equal(s.time, 12000);
  assert.deepEqual(s.phases, [4000, 6000]);
});

test('trim follows the csTimer settings', () => {
  assert.deepEqual(trimFor(5, S), [1, 1]);
  assert.deepEqual(trimFor(12, S), [1, 1]);
  assert.deepEqual(trimFor(100, S), [5, 5]);
  assert.deepEqual(trimFor(12, { trim: 'm', trimr: 'a' }), [5, 5]);
  assert.deepEqual(trimFor(5, { trim: '0', trimr: '1' }), [0, 1]);
});

test('one DNF is trimmed from Ao5, two make it DNF', () => {
  assert.deepEqual(rollingAverage([10, 20, 30, 40, DNF, DNF], 5, S), [null, null, null, null, 30, DNF]);
  assert.equal(averageOf([10, 20, 30, 40, DNF, DNF], 5, S).best, 30);
  assert.equal(averageOf([10, 20], 5, S).best, null);
});

test('rolling average equals a plain recomputation', () => {
  let x = 7;
  const times = Array.from({ length: 400 }, () => ((x = (x * 16807) % 2147483647) % 25 === 0 ? DNF : (x % 9000) * 10));
  for (const n of [5, 12, 100]) {
    const [l, r] = trimFor(n, S);
    const got = rollingAverage(times, n, S);
    for (let i = n - 1; i < times.length; i++) {
      const w = times.slice(i - n + 1, i + 1).map((t) => (t < 0 ? Infinity : t)).sort((a, b) => (a === b ? 0 : a - b)).slice(l, n - r);
      const sum = w.reduce((a, b) => a + b, 0);
      assert.equal(got[i], Number.isFinite(sum) ? sum / w.length : DNF);
    }
  }
});

test('overview of empty and all-DNF sessions', () => {
  const empty = overview(session([]), S);
  assert.deepEqual([empty.count, empty.best, empty.mean, empty.averages[0].current], [0, null, null, null]);
  const dnf = overview(session([[-1, 1000]]), S);
  assert.deepEqual([dnf.count, dnf.dnf, dnf.best, dnf.mean], [1, 1, DNF, DNF]);
});

test('splits skip DNF and solves with another number of phases', () => {
  const s = session([[0, 9000], [0, 10000, 4000], [-1, 90000, 50000], [2000, 12000, 6000]]);
  assert.equal(phaseCount(s, 5), 2);
  const r = splits(s, 2);
  assert.deepEqual([r.used, r.pool, r.phases, r.total, r.best.time], [2, 4, [5000, 6000], 11000, 10000]);
  assert.equal(phaseCount(session([[0, 9000]]), 5), 0);
  assert.equal(splits(session([[0, 9000]]), 0), null);
});

test('default targets add up and only match five phases', () => {
  assert.deepEqual(totalOf(defaultSet()), { avg: 150000, best: 135000 });
  const targets = { sets: [defaultSet()], assign: {} };
  assert.equal(phasePlan(session([[0, 5, 4, 3, 2, 1]], { scramble: '666wca' }), targets).matches, true);
  assert.equal(phasePlan(session([[0, 5, 4, 3, 2]], { scramble: '666wca' }), targets).matches, false);
  assert.equal(phasePlan(session([[0, 5000]], { scramble: '333' }), targets).set, null);
  assert.equal(worstPhase([40, 50, 10], [37, 45, 11]), 1);
});

test('session names, order and settings come from csTimer properties', () => {
  const d = parseData({
    props: { session: 2, sessionN: 3, sessionData: JSON.stringify({ 1: { name: 'B', rank: 2 }, 2: { name: 'A', rank: 1, opt: { scrType: '666wca' } } }) },
    sessions: { 1: [[[0, 1239], 5]] },
  });
  assert.deepEqual(d.sessions.map((s) => s.name), ['A', 'B', '3']);
  assert.equal(d.sessions[1].solves[0].time, 1230);
  assert.equal(d.currentId, 2);
});

test('time formats', () => {
  assert.equal(formatTime(150019), '2:30.01');
  assert.equal(formatMean(150016), '2:30.02');
  assert.equal(formatTime(3661230), '1:01:01.23');
  assert.equal(formatTime(3661230, { format: 'm' }), '61:01.23');
  assert.equal(formatTime(61234, { unit: 1, format: 's' }), '61.234');
  assert.equal(formatTime(DNF), 'DNF');
  assert.equal(formatShort(150000), '2:30');
  assert.equal(parseTime('2:30'), 150000);
  assert.equal(parseTime('37.5'), 37500);
  for (const bad of ['', 'abc', '2:75', '0', '-3']) assert.equal(parseTime(bad), null);
});
