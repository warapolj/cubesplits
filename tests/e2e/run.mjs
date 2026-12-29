// Loads the extension in the installed Google Chrome with a throwaway profile and
// checks it against the real https://cstimer.net. Needs a network connection.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { formatMean, formatTime } from '../../extension/js/format.js';
import { PERIODS, latestPbs, overview, parseData, practice } from '../../extension/js/stats.js';
import { readCsTimer } from '../../extension/js/reader.js';
import { sampleExport, sampleIds } from './sample.mjs';

const extension = fileURLToPath(new URL('../../extension', import.meta.url));
const output = fileURLToPath(new URL('./output', import.meta.url));
mkdirSync(output, { recursive: true });

const passed = (text) => console.log(`ok  ${text}`);

async function withChrome(run) {
  const profile = mkdtempSync(join(tmpdir(), 'cubesplits-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: true,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging'],
    viewport: { width: 1360, height: 900 },
    locale: 'en-US',
  });
  try {
    const cdp = await context.browser().newBrowserCDPSession();
    const [worker] = await Promise.all([
      context.waitForEvent('serviceworker'),
      cdp.send('Extensions.loadUnpacked', { path: extension }),
    ]);
    await run({ context, worker });
  } finally {
    await context.close();
    rmSync(profile, { recursive: true, force: true });
  }
}

// Same path as a click on the toolbar icon.
async function openDashboard({ context, worker }) {
  const opened = context.waitForEvent('page');
  await worker.evaluate(() => chrome.action.onClicked.dispatch({}));
  const page = await opened;
  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error') throw new Error(m.text()); });
  await page.waitForLoadState();
  return page;
}

async function openCsTimer(context) {
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  await page.goto('https://cstimer.net/');
  await page.waitForSelector('.sumtable tr', { state: 'attached' });
  await page.waitForTimeout(1500);
  return page;
}

async function importSample(page, data) {
  await page.locator('.mybutton.c2').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByText('Import from file', { exact: true }).click();
  const reloaded = page.waitForEvent('load');
  await (await chooser).setFiles({ name: 'sample.txt', mimeType: 'text/plain', buffer: Buffer.from(JSON.stringify(data)) });
  await reloaded;
  await page.waitForSelector('.sumtable tr', { state: 'attached' });
  await page.waitForTimeout(1500);
}

// Everything csTimer has stored: IndexedDB including keys, and its settings.
const dump = (page) => page.evaluate(async () => {
  const db = await new Promise((ok, no) => {
    const r = indexedDB.open('cstimer');
    r.onsuccess = () => ok(r.result);
    r.onerror = no;
  });
  const store = db.transaction('sessions').objectStore('sessions');
  const all = (r) => new Promise((ok) => { r.onsuccess = () => ok(r.result); });
  const [keys, values] = await Promise.all([all(store.getAllKeys()), all(store.getAll())]);
  const version = db.version;
  db.close();
  return JSON.stringify({ version, databases: await indexedDB.databases(), keys, values, properties: localStorage.properties });
});

// What csTimer shows for one session.
async function csTimerNumbers(page, id, count) {
  await page.bringToFront(); // csTimer pauses its updates in a background tab
  await page.locator('#stats select').first().selectOption(String(id));
  await page.getByText(new RegExp(`solve: \\d+/${count}(?!\\d)`)).first().waitFor();
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const rows = {};
    for (const tr of document.querySelectorAll('.sumtable tr')) {
      const c = [...tr.children].map((x) => x.textContent.trim());
      // The first label also holds a P.1, P.2... picker in split sessions.
      rows[c[0].startsWith('time') ? 'time' : c[0]] = c.slice(1);
    }
    const cells = [...document.querySelectorAll('#stats th.times')].filter((x) => x.hasAttribute('data'));
    const by = Object.fromEntries(cells.map((x) => [x.getAttribute('data'), x.innerText.trim()]));
    return { rows, by };
  });
}

async function compareNumbers(page, dash) {
  const raw = await page.evaluate(readCsTimer);
  const { sessions, settings } = parseData(raw);
  for (const id of sampleIds) {
    const session = sessions.find((s) => s.id === id);
    const theirs = await csTimerNumbers(page, id, session.solves.length);
    const o = overview(session, settings);
    const [, solves, average] = /solve: (\S+)\s+mean: (\S+)/.exec(theirs.by[0]);
    assert.equal(`${o.count - o.dnf}/${o.count}`, solves, session.name);
    assert.equal(formatMean(o.count ? o.mean : -1, settings), average, `${session.name} mean`);
    if (o.count) assert.equal(formatTime(o.best, settings), theirs.rows.time[1], `${session.name} best`);
    const shown = [];
    for (const a of o.averages) {
      const row = theirs.rows[`ao${a.n}`];
      assert.equal(Boolean(row), a.current !== null, `${session.name} ao${a.n} exists`);
      if (!row) continue;
      assert.deepEqual([formatMean(a.current, settings), formatMean(a.best, settings)], row, `${session.name} ao${a.n}`);
      shown.push(`ao${a.n} ${row.join('/')}`);
    }
    passed(`${session.name}: ${solves} best ${formatTime(o.best, settings)} mean ${average} ${shown.join(' | ')}`);

    if (!dash) continue;
    // And the page really displays those numbers.
    await dash.bringToFront();
    await dash.locator('select[name="session"]').selectOption(String(id));
    const text = await dash.locator('.stats').innerText();
    for (const v of [String(o.count), formatTime(o.best, settings), formatMean(o.mean, settings), ...o.averages.filter((a) => a.current !== null).flatMap((a) => [formatMean(a.current, settings), formatMean(a.best, settings)])]) {
      assert.ok(text.includes(v), `${session.name}: ${v} on the dashboard`);
    }
  }
}

await withChrome(async (chrome) => {
  const { context } = chrome;
  const dash = await openDashboard(chrome);
  const reopen = async () => {
    await dash.bringToFront();
    await dash.reload();
    await dash.locator('.stats').waitFor();
  };
  await dash.getByRole('heading', { name: 'เปิด csTimer ไว้ก่อน' }).waitFor();
  passed('no csTimer tab: asks to open it');

  // The cstimer.net origin without csTimer itself having run.
  const blank = await context.newPage();
  await blank.goto('https://cstimer.net/cstimer512x512.png');
  assert.deepEqual(await blank.evaluate(() => indexedDB.databases()), []);
  await dash.bringToFront();
  await dash.reload();
  await dash.getByRole('heading', { name: 'csTimer ในเบราว์เซอร์นี้ยังไม่มีข้อมูล' }).waitFor();
  assert.deepEqual(await blank.evaluate(() => indexedDB.databases()), []);
  // Again without the up-front check, so the abort in onupgradeneeded is used.
  await blank.evaluate(() => { Object.defineProperty(indexedDB, 'databases', { value: undefined, configurable: true }); });
  assert.deepEqual(await blank.evaluate(readCsTimer), { status: 'empty' });
  await blank.reload();
  assert.deepEqual(await blank.evaluate(() => indexedDB.databases()), []);
  await blank.close();
  passed('reading before csTimer has data leaves no database behind');

  const timer = await openCsTimer(context);
  await reopen();
  passed('fresh csTimer without solves: dashboard opens');

  await timer.bringToFront();
  await importSample(timer, sampleExport());
  const before = await dump(timer);
  await reopen();
  for (const id of sampleIds) await dash.locator('select[name="session"]').selectOption(String(id));
  for (const { days } of PERIODS) await dash.locator(`input[name="period"][value="${days}"]`).check();
  await dash.getByRole('button', { name: 'อ่านข้อมูลใหม่' }).click();
  await dash.getByRole('button', { name: 'คัดลอกสรุป' }).click();
  await dash.waitForTimeout(500);
  assert.equal(await dump(timer), before);
  passed('csTimer data is identical after using the dashboard');

  await dash.locator('select[name="session"]').selectOption('2');
  await dash.locator('input[name="period"][value="28"]').check();
  await dash.getByRole('button', { name: 'คัดลอกสรุป' }).click();
  await dash.getByText('คัดลอกสรุปแล้ว').waitFor();
  // Only this test reads the clipboard, and it does so from the csTimer page.
  await context.grantPermissions(['clipboard-read'], { origin: 'https://cstimer.net' });
  await timer.bringToFront();
  const summary = await timer.evaluate(() => navigator.clipboard.readText());
  await dash.bringToFront();
  writeFileSync(join(output, 'summary.txt'), summary);
  const own = parseData(await timer.evaluate(readCsTimer));
  assert.ok(summary.includes(`28 วันล่าสุด: ${practice(own.sessions, PERIODS[1]).current.count} solve`));
  passed('summary copied');

  const avg = dash.locator('input[name="target-avg"]');
  assert.equal(await avg.inputValue(), '2:30');
  assert.equal(await dash.locator('input[name="target-best"]').inputValue(), '2:15');
  await avg.fill('2:75');
  await avg.press('Enter');
  await dash.getByText('ใส่เวลาเป็นวินาที').waitFor();
  for (const value of ['2:40', '', '2:30']) {
    await avg.fill(value);
    await avg.press('Enter');
    await reopen();
    assert.equal(await avg.inputValue(), value);
    assert.equal(await dash.locator('.goal-label', { hasText: `เป้าเฉลี่ย ${value}` }).count(), value ? 1 : 0);
  }
  passed('targets can be set, cleared, are kept, and refuse bad input');

  // The overview on the page is the one computed from csTimer's data.
  const pbs = latestPbs(own.sessions, own.settings);
  assert.ok((await dash.locator('.pbs li').first().innerText()).includes(formatMean(pbs[0].value, own.settings)));
  for (const period of PERIODS) {
    await dash.locator(`input[name="period"][value="${period.days}"]`).check();
    const p = practice(own.sessions, period);
    assert.ok((await dash.locator('.practice h1').innerText()).includes(` ${p.current.count} solve`));
    assert.equal(await dash.locator('.trend tbody tr').count(), p.sessions.length);
    await dash.screenshot({ path: join(output, `dashboard-${period.days}.png`) });
  }
  passed('practice overview and latest PBs are on the page');

  await dash.locator('input[name="period"][value="28"]').check();
  await dash.waitForTimeout(4200); // the "copied" message goes away
  await dash.screenshot({ path: join(output, 'dashboard.png'), fullPage: true });
  await dash.locator('.practice .chart svg').first().hover();
  await dash.screenshot({ path: join(output, 'dashboard-hover.png') });
  await dash.emulateMedia({ colorScheme: 'dark' });
  await dash.screenshot({ path: join(output, 'dashboard-dark.png'), fullPage: true });
  await dash.emulateMedia({ colorScheme: 'light' });
  await dash.setViewportSize({ width: 420, height: 900 });
  await dash.waitForTimeout(200);
  await dash.screenshot({ path: join(output, 'dashboard-narrow.png'), fullPage: true });
  await dash.setViewportSize({ width: 1360, height: 900 });

  await compareNumbers(timer, dash);
  passed('numbers match csTimer with its default settings');

  await timer.bringToFront();
  await importSample(timer, sampleExport({ useMilli: true, timeFormat: 'm', trim: 'p10', trimr: '1' }));
  await reopen();
  await compareNumbers(timer, dash);
  passed('numbers match csTimer with milliseconds, mm:ss and another trim');

  // Solves timed by csTimer itself, a normal one and one in three phases.
  await timer.bringToFront();
  await timer.locator('#stats select').first().selectOption('10');
  const solve = async (waits) => {
    await timer.keyboard.down('Space');
    await timer.waitForTimeout(900);
    await timer.keyboard.up('Space');
    for (const ms of waits) {
      await timer.waitForTimeout(ms);
      await timer.keyboard.down('Space');
      await timer.waitForTimeout(40);
      await timer.keyboard.up('Space');
    }
    await timer.waitForTimeout(1500);
  };
  await solve([1500]);
  await timer.locator('.mybutton.c1').click();
  const options = timer.locator('.dialogoption');
  await options.locator('.tab', { hasText: 'timer' }).click();
  for (let i = 0; i < 2; i++) await options.locator('input[name="phases"][value="+"]').click();
  await options.locator('input[value="OK"]').dispatchEvent('click'); // an ad may cover it
  await timer.waitForTimeout(500);
  await solve([900, 600, 1200]);
  const today = parseData(await timer.evaluate(readCsTimer));
  const live = today.sessions.find((s) => s.id === 10).solves;
  assert.equal(live.length, 2);
  assert.ok(live[0].time >= 1450 && live[0].time < 1900, `normal: ${live[0].time}`);
  assert.ok(live[1].time >= 2700 && live[1].time < 3300, `three phases: ${live[1].time}`);
  assert.equal(practice(today.sessions, PERIODS[0]).buckets.at(-1).count, 2);
  await dash.bringToFront();
  // Headless Chrome does not report the switch between tabs.
  await dash.evaluate(() => window.dispatchEvent(new Event('focus')));
  await dash.waitForTimeout(700);
  await dash.locator('select[name="session"]').selectOption('10');
  assert.ok((await dash.locator('.stats').innerText()).includes(formatTime(live[0].time, today.settings)));
  passed(`new solves, also a multi-phase one, show up under today: ${live.map((s) => s.time).join(' ')}`);

  const requests = [];
  dash.on('request', (r) => { if (!r.url().startsWith('chrome-extension://')) requests.push(r.url()); });
  await reopen();
  assert.deepEqual(requests, []);
  dash.removeAllListeners('console'); // the blocked request is logged as an error
  await assert.rejects(dash.evaluate(() => fetch('https://example.com')));
  passed('the dashboard sends nothing and is blocked from the network');
});
