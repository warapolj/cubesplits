// Runs inside the cstimer.net tab through chrome.scripting.executeScript, so it
// must stay self-contained: no imports and no outside variables.
// Read only. It never writes to IndexedDB or localStorage.
export async function readCsTimer() {
  const DB = 'cstimer';
  const STORE = 'sessions';

  // Opening a missing database would create an empty one without the `sessions`
  // store, and csTimer could then never create it. So check first, and abort the
  // upgrade in case the database disappears between the check and the open.
  async function openExisting() {
    if (!window.indexedDB) return null;
    if (indexedDB.databases) {
      const list = await indexedDB.databases();
      if (!list.some((d) => d.name === DB)) return null;
    }
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB);
      let missing = false;
      req.onupgradeneeded = () => {
        missing = true;
        req.transaction.abort();
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = (e) => {
        e.preventDefault();
        if (missing) resolve(null);
        else reject(req.error);
      };
    });
  }

  function readStore(db) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const store = tx.objectStore(STORE);
      const keys = store.getAllKeys();
      const values = store.getAll();
      tx.oncomplete = () => resolve(keys.result.map((k, i) => [k, values.result[i]]));
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  }

  // Keep only [penalty, total time] and the date. In a multi-phase solve the total
  // comes first and the phase times follow, so the same two entries are right.
  const slim = (solves) =>
    (Array.isArray(solves) ? solves : [])
      .filter((s) => Array.isArray(s) && Array.isArray(s[0]))
      .map((s) => [s[0].slice(0, 2), s[3] || 0]);

  try {
    let props = {};
    try {
      props = JSON.parse(localStorage.getItem('properties')) || {};
    } catch {
      // Unreadable settings: fall back to csTimer's defaults.
    }

    const sessions = {};
    let found = false;
    const db = await openExisting();
    if (db) {
      db.onversionchange = () => db.close();
      try {
        if (db.objectStoreNames.contains(STORE)) {
          found = true;
          const chunks = [];
          for (const [key, value] of await readStore(db)) {
            // session_<len><session>_<len><chunk>, <len> being one character.
            const m = /^session_.(\d+)_.(\d+)$/.exec(key);
            if (m) chunks.push([Number(m[1]), Number(m[2]), value]);
          }
          chunks.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
          for (const [id, , value] of chunks) {
            sessions[id] = (sessions[id] || []).concat(slim(value));
          }
        }
      } finally {
        db.close();
      }
    }
    if (!found) {
      // csTimer's own fallback when IndexedDB is not available.
      for (let i = 0; i < localStorage.length; i++) {
        const m = /^session(\d+)$/.exec(localStorage.key(i));
        if (!m) continue;
        try {
          sessions[m[1]] = slim(JSON.parse(localStorage.getItem(m[0])));
          found = true;
        } catch {
          // Not a list of solves.
        }
      }
    }
    if (!found) return { status: 'empty' };

    const { session, sessionN, sessionData, useMilli, timeFormat, trim, trimr } = props;
    return {
      status: 'ok',
      props: { session, sessionN, sessionData, useMilli, timeFormat, trim, trimr },
      sessions,
    };
  } catch (e) {
    return { status: 'error', message: String((e && e.message) || e) };
  }
}
