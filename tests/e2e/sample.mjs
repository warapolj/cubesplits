// Made-up solves in csTimer's own export format. The generator is seeded, so
// every run gives the same data.
let seed = 20261230;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const around = (sec, spread) => Math.round((sec + (rnd() + rnd() + rnd() - 1.5) * spread) * 1000);

function solves({ n, phases, from = 1, to = 1, start, dnf = [], plus2 = [] }) {
  return Array.from({ length: n }, (_, i) => {
    const pace = from + ((to - from) * i) / Math.max(1, n - 1);
    let end = 0;
    const ends = phases.map((sec) => (end += around(sec * pace, sec * 0.22)));
    const penalty = dnf.includes(i) ? -1 : plus2.includes(i) ? 2000 : 0;
    return [[penalty, ...ends.reverse()], "R U R' U'", '', start + i * 5400];
  });
}

const day = (d) => Math.floor(Date.UTC(2026, 10, d) / 1000);
const old = solves({ n: 46, phases: [44, 58, 33, 24, 27], from: 1.08, to: 0.98, start: day(1), dnf: [7, 30], plus2: [12] });
const fresh = solves({ n: 38, phases: [40, 56, 31, 18, 25], from: 1.06, to: 0.95, start: day(14), dnf: [20], plus2: [4, 33] });
const three = solves({ n: 237, phases: [19], from: 1.15, to: 0.9, start: day(2), dnf: [40, 41, 180, 236], plus2: [3, 99, 100, 200] });
const four = solves({ n: 9, phases: [22, 20, 18], start: day(5) });
const allDnf = solves({ n: 6, phases: [12], start: day(6), dnf: [0, 1, 2, 3, 4, 5] });
// Multi-phase switched on halfway through a session.
const mixed = [
  ...solves({ n: 7, phases: [170], start: day(7) }),
  ...solves({ n: 8, phases: [41, 52, 30, 19, 26], start: day(9), dnf: [2] }),
];

const meta = [
  ['6x6 Yau วิธีเดิม', '666wca', 5, old],
  ['6x6 Yau last 4 edges ใหม่', '666wca', 5, fresh],
  ['3x3', '333', 1, three],
  ['4x4 สามช่วง', '444wca', 3, four],
  ['DNF ล้วน', '222so', 1, allDnf],
  ['6x6 จับแยกช่วงทีหลัง', '666wca', 5, mixed],
  ['ว่าง <b>x</b>', '333', 1, []],
];

export function sampleExport(extraProps = {}) {
  const sessionData = {};
  const out = {};
  meta.forEach(([name, scrType, phases, list], i) => {
    sessionData[i + 1] = { name, opt: { scrType, phases }, rank: i + 1 };
    out[`session${i + 1}`] = list;
  });
  for (let i = meta.length + 1; i <= 15; i++) {
    sessionData[i] = { name: i, opt: {}, rank: i };
    out[`session${i}`] = [];
  }
  out.properties = { sessionData: JSON.stringify(sessionData), sessionN: 15, session: 2, phases: 5, scrType: '666wca', ...extraProps };
  return out;
}
export const sampleIds = meta.map((_, i) => i + 1);
