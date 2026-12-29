import { readCsTimer } from './reader.js';

const URLS = ['https://cstimer.net/*', 'https://www.cstimer.net/*'];
const TIMEOUT_MS = 10000;

async function findTabs() {
  const tabs = await chrome.tabs.query({ url: URLS });
  return tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
}

// Returns { status: 'ok' | 'empty' | 'no-tab' | 'error', ... }.
export async function loadFromCsTimer() {
  // A discarded tab has no page to run in until the user goes back to it.
  const tab = (await findTabs()).find((t) => !t.discarded);
  if (!tab) return { status: 'no-tab' };
  let timer;
  try {
    const [result] = await Promise.race([
      chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readCsTimer }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
      }),
    ]);
    return result?.result || { status: 'error', message: 'no result' };
  } catch (e) {
    return { status: 'error', message: e.message };
  } finally {
    clearTimeout(timer);
  }
}

export async function openCsTimer() {
  const [tab] = await findTabs();
  if (tab) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: 'https://cstimer.net/' });
  }
}
