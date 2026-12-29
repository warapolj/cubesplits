// Loads the extension in the installed Google Chrome with a throwaway profile and
// checks it against the real https://cstimer.net. Needs a network connection.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { formatMean, formatTime } from '../../extension/js/format.js';
import { overview, parseData, phaseCount, splits } from '../../extension/js/stats.js';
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
    const count = phaseCount(session, 5);
    const s = splits(session, count);
    if (s) {
      // Known difference: csTimer counts the whole time of an unsplit solve as
      // phase 1, so a session split only partway through gets a slow phase 1.
      const unsplit = session.solves.some((x) => !x.dnf && x.phases.length === 1);
      s.phases.forEach((ms, i) => {
        const same = formatMean(ms, settings) === theirs.by[i + 1];
        assert.equal(same, !(unsplit && i === 0), `${session.name} phase ${i + 1}: ${formatMean(ms, settings)} / ${theirs.by[i + 1]}`);
      });
      shown.push(`phases ${s.phases.map((ms) => formatMean(ms, settings)).join(' ')}`);
    }
    passed(`${session.name}: ${solves} best ${formatTime(o.best, settings)} mean ${average} ${shown.join(' | ')}`);

    if (!dash) continue;
    // And the page really displays those numbers.
    await dash.bringToFront();
    await dash.waitForTimeout(500); // it reads again when it becomes visible
    await dash.locator('select[name="session"]').selectOption(String(id));
    const text = await dash.locator('.stats').innerText();
    for (const v of [formatTime(o.best, settings), formatMean(o.mean, settings), ...o.averages.filter((a) => a.current !== null).flatMap((a) => [formatMean(a.current, settings), formatMean(a.best, settings)])]) {
      assert.ok(text.includes(v), `${session.name}: ${v} on the dashboard`);
    }
  }
}

await withChrome(async (chrome) => {
  const { context } = chrome;

  let dash = await openDashboard(chrome);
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
  await dash.bringToFront();
  await dash.reload();
  await dash.locator('.stats').waitFor();
  passed('fresh csTimer without solves: dashboard opens');

  await timer.bringToFront();
  await importSample(timer, sampleExport());
  const before = await dump(timer);
  await dash.bringToFront();
  await dash.reload();
  await dash.locator('.split-table').first().waitFor();
  for (const id of sampleIds) await dash.locator('select[name="session"]').selectOption(String(id));
  for (const v of ['12', '50', '0']) await dash.locator(`input[name="window"][value="${v}"]`).check();
  await dash.getByRole('button', { name: 'อ่านข้อมูลใหม่' }).click();
  await dash.getByRole('button', { name: 'คัดลอกสรุป' }).click();
  await dash.waitForTimeout(500);
  assert.equal(await dump(timer), before);
  passed('csTimer data is identical after using the dashboard');

  await dash.locator('select[name="session"]').selectOption('2');
  await dash.getByRole('button', { name: 'คัดลอกสรุป' }).click();
  await dash.getByText('คัดลอกสรุปแล้ว').waitFor();
  // Only this test reads the clipboard, and it does so from the csTimer page.
  await context.grantPermissions(['clipboard-read'], { origin: 'https://cstimer.net' });
  await timer.bringToFront();
  const summary = await timer.evaluate(() => navigator.clipboard.readText());
  await dash.bringToFront();
  assert.match(summary, /ห่างเป้าที่สุด: Centers 4/);
  writeFileSync(join(output, 'summary.txt'), summary);
  passed('summary copied');

  // Targets: edit, keep after reload, invalid input refused.
  await dash.getByRole('button', { name: 'แก้เป้า' }).click();
  await dash.getByLabel('เป้าเฉลี่ย 2', { exact: true }).fill('1:00');
  await dash.screenshot({ path: join(output, 'editor.png') });
  await dash.getByLabel('เป้าเฉลี่ย 4', { exact: true }).fill('x');
  await dash.getByRole('button', { name: 'บันทึกเป้า' }).click();
  await dash.getByText('กรอกชื่อและเวลาให้ครบ').waitFor();
  await dash.getByLabel('เป้าเฉลี่ย 4', { exact: true }).fill('16');
  await dash.getByRole('button', { name: 'บันทึกเป้า' }).click();
  await dash.reload();
  await dash.locator('.split-table').first().waitFor();
  assert.match(await dash.locator('.split-table').first().innerText(), /1:00/);
  await dash.getByRole('button', { name: 'แก้เป้า' }).click();
  await dash.getByRole('button', { name: 'คืนค่าเริ่มต้น' }).click();
  await dash.getByRole('button', { name: 'บันทึกเป้า' }).click();
  passed('targets can be edited, are kept, and refuse bad input');

  await dash.waitForTimeout(4200);
  await dash.screenshot({ path: join(output, 'dashboard.png'), fullPage: true });
  await dash.screenshot({ path: join(output, 'dashboard-top.png') });
  await dash.emulateMedia({ colorScheme: 'dark' });
  await dash.screenshot({ path: join(output, 'dashboard-dark.png'), fullPage: true });
  await dash.emulateMedia({ colorScheme: 'light' });
  await dash.locator('select[name="session"]').selectOption('3');
  await dash.screenshot({ path: join(output, 'dashboard-3x3.png'), fullPage: true });
  await dash.locator('select[name="session"]').selectOption('4');
  await dash.screenshot({ path: join(output, 'dashboard-3phase.png'), fullPage: true });
  await dash.setViewportSize({ width: 420, height: 900 });
  await dash.locator('select[name="session"]').selectOption('2');
  await dash.waitForTimeout(200);
  await dash.screenshot({ path: join(output, 'dashboard-narrow.png'), fullPage: true });
  await dash.setViewportSize({ width: 1360, height: 900 });

  await compareNumbers(timer, dash);
  passed('numbers match csTimer with its default settings');

  await timer.bringToFront();
  await importSample(timer, sampleExport({ useMilli: true, timeFormat: 'm', trim: 'p10', trimr: '1' }));
  await dash.bringToFront();
  await dash.reload();
  await dash.locator('.stats').waitFor();
  await compareNumbers(timer, dash);
  passed('numbers match csTimer with milliseconds, mm:ss and another trim');

  // Real solves in five phases, timed by csTimer itself.
  await timer.bringToFront();
  await timer.locator('#stats select').first().selectOption('10');
  await timer.locator('.mybutton.c1').click();
  const options = timer.locator('.dialogoption');
  await options.locator('.tab', { hasText: 'timer' }).click();
  for (let i = 0; i < 4; i++) await options.locator('input[name="phases"][value="+"]').click();
  await timer.screenshot({ path: join(output, 'cstimer-multiphase.png') });
  await options.getByText('OK', { exact: true }).or(options.locator('input[value="OK"]')).first().click();
  await timer.waitForTimeout(500);
  const waits = [900, 600, 300, 1200, 500];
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
  const live = parseData(await timer.evaluate(readCsTimer)).sessions.find((s) => s.id === 10);
  assert.equal(live.solves.length, 1);
  assert.equal(live.solves[0].phases.length, 5);
  live.solves[0].phases.forEach((ms, i) => assert.ok(ms >= waits[i] - 50 && ms < waits[i] + 400, `phase ${i + 1}: ${ms}`));
  passed(`a real 5-phase solve is read in order: ${live.solves[0].phases.join(' ')}`);

  const requests = [];
  dash.on('request', (r) => { if (!r.url().startsWith('chrome-extension://')) requests.push(r.url()); });
  await dash.bringToFront();
  await dash.reload();
  await dash.locator('.stats').waitFor();
  assert.deepEqual(requests, []);
  dash.removeAllListeners('console'); // the blocked request is logged as an error
  await assert.rejects(dash.evaluate(() => fetch('https://example.com')));
  passed('the dashboard sends nothing and is blocked from the network');
});
