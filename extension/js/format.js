import { locale, t } from './i18n.js';
import { DNF } from './stats.js';

// A single time, cut (not rounded) to the digits csTimer shows.
export function formatTime(ms, { unit = 10, format = 'h' } = {}) {
  if (ms === null || ms === undefined) return '-';
  if (ms === DNF) return 'DNF';
  const digits = unit === 1 ? 3 : 2;
  const units = Math.floor(ms / unit);
  const perSec = 1000 / unit;
  const total = Math.floor(units / perSec);
  const frac = String(units % perSec).padStart(digits, '0');
  if (format === 's') return `${total}.${frac}`;
  const s = total % 60;
  const h = format === 'h' ? Math.floor(total / 3600) : 0;
  const m = Math.floor(total / 60) - h * 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h) return `${h}:${pad(m)}:${pad(s)}.${frac}`;
  if (m) return `${m}:${pad(s)}.${frac}`;
  return `${s}.${frac}`;
}

// A mean or an average, rounded.
export function formatMean(ms, settings = {}) {
  const unit = settings.unit || 10;
  return formatTime(ms > 0 ? Math.round(ms / unit) * unit : ms, settings);
}

export function formatSolve(solve, settings) {
  return formatTime(solve.time, settings) + (solve.penalty > 0 ? '+' : '');
}

// Targets and axis ticks: "37", "37.5", "2:30".
export function formatShort(ms) {
  const sec = Math.round(ms / 10) / 100;
  if (sec < 60) return String(sec);
  const m = Math.floor(sec / 60);
  const s = Math.round((sec - m * 60) * 100) / 100;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const formatGap = (ms) => (Math.abs(ms) / 1000).toFixed(2);

// "150", "37.5" or "2:30" to milliseconds; null when it is not a time.
export function parseTime(text) {
  const m = /^\s*(?:(\d+):(?=[0-5]?\d(?:\.|\s*$)))?(\d+(?:\.\d+)?)\s*$/.exec(text);
  if (!m) return null;
  const ms = Math.round((Number(m[1] || 0) * 60 + Number(m[2])) * 1000);
  return ms > 0 ? ms : null;
}

export const formatDate = (sec) =>
  sec ? new Date(sec * 1000).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' }) : '-';

export const formatDay = (ms) => new Date(ms).toLocaleDateString(locale, { month: 'short', day: 'numeric' });

// Time spent: "2 ชม. 15 นาที". Never negative; callers say which way it went.
export function formatDuration(ms) {
  const sec = Math.round(Math.abs(ms) / 1000);
  if (sec < 60) return t('seconds', { s: sec });
  const min = Math.round(sec / 60);
  if (min < 60) return t('minutes', { m: min });
  const h = Math.floor(min / 60);
  return min % 60 ? t('hoursMinutes', { h, m: min % 60 }) : t('hours', { h });
}
