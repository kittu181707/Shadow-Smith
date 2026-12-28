export type Settings = { quality: number; sensitivity: number; invert: boolean; sound: number; music: number; calm: boolean; follow: boolean; keys: boolean };
export type Run = { time: number; captures: number; flawless: number; steals: number; date: string };
export type Save = {
  chapter: number;
  clock: number;
  finished: boolean;
  runs: Run[];
  daily: Record<string, number>;
  settings: Settings;
};
const KEY = 'shadow-smith/1';
const fresh = (): Save => ({
  chapter: 0, clock: 0, finished: false, runs: [], daily: {},
  settings: { quality: -1, sensitivity: 1, invert: false, sound: 0.85, music: 0.6, calm: false, follow: true, keys: true },
});
/** Storage can be blocked (private windows, embeds). The game must not care. */
export function load(): Save {
  const base = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>;
    return { ...base, ...raw, settings: { ...base.settings, ...raw.settings } };
  } catch {
    return base;
  }
}
export function store(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* play on without saving */
  }
}
export const clock = (s: number) => {
  const m = Math.floor(s / 60);
  return m + ':' + (s % 60).toFixed(1).padStart(4, '0');
};
export const today = (now = new Date()) => Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000);
/** Days in a row, counting back from today (or yesterday, if tonight is still to come). */
export function streak(daily: Record<string, number>, day = today()) {
  let d = daily[day] === undefined ? day - 1 : day,
    n = 0;
  while (daily[d--] !== undefined) n++;
  return n;
}
