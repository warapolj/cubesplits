import test from 'node:test';
import assert from 'node:assert/strict';
import { DNF, PERIODS, averageOf, latestPbs, overview, parseData, parseSolve, practice, rollingAverage, trimFor } from '../extension/js/stats.js';
import { formatDuration, formatMean, formatShort, formatTime, parseTime } from '../extension/js/format.js';
import { targetFor } from '../extension/js/targets.js';

const S = { unit: 10, format: 'h', trim: 'p5', trimr: 'a' };
const session = (list, extra = {}) => ({ id: 1, name: 'x', scramble: '', solves: list.map((t) => parseSolve(t, 0, 10)), ...extra });

test('the total of a multi-phase solve is the first time', () => {
  const s = parseSolve([0, 150009, 127000, 111000, 82000, 37005], 0, 10);
  assert.equal(s.time, 150000);
  assert.equal(s.raw, 150000);
});

test('+2 and DNF change the result, not the time on the clock', () => {
  const plus = parseSolve([2000, 10000, 4000], 0, 10);
  assert.deepEqual([plus.time, plus.raw, plus.dnf], [12000, 10000, false]);
  const dnf = parseSolve([-1, 10000], 0, 10);
  assert.deepEqual([dnf.time, dnf.raw, dnf.dnf], [DNF, 10000, true]);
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

test('practice counts local days and compares with the period before', () => {
  const now = new Date(2026, 11, 30, 15);
  const at = (day, hour = 12, min = 0) => new Date(2026, 11, day, hour, min).getTime() / 1000;
  const make = (name, list) => ({ name, solves: list.map(([date, t]) => parseSolve(t, date, 10)) });
  const a = make('a', [
    [at(16, 23, 59), [0, 99000]], // before both periods
    [at(17, 0, 0), [0, 30000]], [at(23, 23, 59), [0, 20000]], // the period before
    [at(24, 0, 0), [0, 10000]], [at(30, 14), [2000, 10000]], [at(30, 14), [-1, 5000]], // this period
  ]);
  const b = make('b', [[at(25), [0, 60000]], [0, [0, 7000]]]);
  const p = practice([a, b], PERIODS[0], now);
  assert.deepEqual(p.current, { count: 4, spent: 85000, mean: (10000 + 12000 + 60000) / 3 });
  assert.deepEqual([p.previous.count, p.previous.spent, p.previous.mean], [2, 50000, 25000]);
  assert.deepEqual(p.buckets.map((x) => x.count), [1, 1, 0, 0, 0, 0, 2]);
  assert.equal(p.undated, 1);
  assert.deepEqual(p.sessions.map((x) => [x.session.name, x.current.mean, x.previous.mean]), [['b', 60000, null], ['a', 11000, 25000]]);
  for (const period of PERIODS) {
    const q = practice([a, b], period, now);
    assert.equal(q.buckets.reduce((n, x) => n + x.count, 0), q.current.count);
    assert.equal(q.buckets.length, period.days / period.bucket);
  }
});

test('latest PBs keep the standing one with what it beat', () => {
  const s = { name: 's', solves: [50, 40, 45, DNF, 40, 30, 35].map((x, i) => parseSolve(x === DNF ? [-1, 10000] : [0, x * 1000], 100 + i, 10)) };
  const one = { name: 'one', solves: [parseSolve([0, 1000], 999, 10)] };
  const pbs = latestPbs([s, one], S);
  assert.deepEqual(pbs.map((p) => [p.n, p.value, p.previous, p.date]), [[5, 40000, 125000 / 3, 106], [1, 30000, 40000, 105]].sort((x, y) => y[3] - x[3]));
});

test('targets: 6x6 has a default, others none, the user decides', () => {
  assert.deepEqual(targetFor({ name: 'a', scramble: '666wca' }, {}), { avg: 150000, best: 135000 });
  assert.deepEqual(targetFor({ name: '3x3', scramble: '333' }, {}), { avg: null, best: null });
  assert.deepEqual(targetFor({ name: 'a', scramble: '666wca' }, { a: { avg: null, best: null } }), { avg: null, best: null });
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
  assert.equal(formatDuration(45400), '45 วินาที');
  assert.equal(formatDuration(-35 * 60000), '35 นาที');
  assert.equal(formatDuration(3599000), '1 ชม.');
  assert.equal(formatDuration(8100000), '2 ชม. 15 นาที');
  assert.equal(parseTime('2:30'), 150000);
  assert.equal(parseTime('37.5'), 37500);
  for (const bad of ['', 'abc', '2:75', '0', '-3']) assert.equal(parseTime(bad), null);
});
