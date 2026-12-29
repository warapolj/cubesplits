// Made-up solves in csTimer's own export format. The times are seeded, so every
// run gives the same ones; the dates count back from now.
let seed = 20261230;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const around = (sec, spread) => Math.round((sec + (rnd() + rnd() + rnd() - 1.5) * spread) * 1000);

const midnight = new Date().setHours(0, 0, 0, 0) / 1000;

// `days` lists how many days ago each sitting was; the solves are spread over them.
// More than one phase gives multi-phase solves.
function solves({ n, phases, from = 1, to = 1, days, dnf = [], plus2 = [] }) {
  return Array.from({ length: n }, (_, i) => {
    const pace = from + ((to - from) * i) / Math.max(1, n - 1);
    let end = 0;
    const ends = phases.map((sec) => (end += around(sec * pace, sec * 0.22)));
    const penalty = dnf.includes(i) ? -1 : plus2.includes(i) ? 2000 : 0;
    const day = days[Math.floor((i / n) * days.length)];
    return [[penalty, ...ends.reverse()], "R U R' U'", '', midnight - day * 86400 + i * 240];
  });
}

const old = solves({ n: 46, phases: [27, 17, 56, 31, 24, 27], from: 1.08, to: 0.98, days: [44, 43, 40, 38, 37, 33, 31], dnf: [7, 30], plus2: [12] });
const fresh = solves({ n: 38, phases: [168], from: 1.06, to: 0.92, days: [19, 16, 13, 12, 9, 8, 6, 5, 3, 1], dnf: [20], plus2: [4, 33] });
const three = solves({ n: 237, phases: [19], from: 1.15, to: 0.9, days: [50, 41, 36, 30, 27, 22, 18, 13, 11, 10, 7, 6, 4, 3, 2, 1], dnf: [40, 41, 180, 236], plus2: [3, 99, 100, 200] });
const four = solves({ n: 9, phases: [22, 20, 18], days: [4] });
const allDnf = solves({ n: 6, phases: [12], days: [2], dnf: [0, 1, 2, 3, 4, 5] });
// Multi-phase switched on halfway through a session.
const mixed = [
  ...solves({ n: 7, phases: [190], days: [70] }),
  ...solves({ n: 8, phases: [45, 58, 34, 22, 29], days: [62], dnf: [2] }),
];

const meta = [
  ['6x6 Yau วิธีเดิม', '666wca', 6, old],
  ['6x6 Yau last 4 edges ใหม่', '666wca', 1, fresh],
  ['3x3', '333', 1, three],
  ['4x4 จับสามช่วง', '444wca', 3, four],
  ['DNF ล้วน', '222so', 1, allDnf],
  ['6x6 เริ่มแยกช่วงกลางทาง', '666wca', 5, mixed],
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
  out.properties = { sessionData: JSON.stringify(sessionData), sessionN: 15, session: 2, scrType: '666wca', ...extraProps };
  return out;
}
export const sampleIds = meta.map((_, i) => i + 1);
