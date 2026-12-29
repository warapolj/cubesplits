import th from './strings/th.js';

// To add a language: create strings/<lang>.js with the same keys and pick it here.
const strings = th;
export const locale = 'th-TH';

export function t(key, params = {}) {
  const text = strings[key];
  if (text === undefined) throw new Error(`Missing string: ${key}`);
  return text.replace(/\{(\w+)\}/g, (_, name) => params[name]);
}
