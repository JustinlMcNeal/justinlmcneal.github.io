// KK Brain plan 32 phase 5 -- season math (pure: no network, no runtime globals, no URL or node imports).
// Seasons are brain_seasons rows; this module only answers which state a row is in on a date.

export const SHARE_MIN = 25;
export const SHARE_MAX = 50;
export const DEFAULT_SHARE = 25;
export const DEFAULT_LEAD_DAYS = 35;
export const POST_SEASON_DAYS = 14;

export type SeasonRow = {
  slug: string;
  name?: string | null;
  event_on?: string | null;
  window_start: string | null;
  window_end: string | null;
  lead_days?: number | null;
  post_season_days?: number | null;
  themed_share_pct?: number | null;
  active?: boolean | null;
};

export type SeasonState = {
  slug: string;
  in_window: boolean;
  in_lead: boolean;
  post_season: boolean;
  themed_share_pct: number;
};

const DAY_MS = 86400000;

/** Clamp a themed parcel share to 25..50 (non-numbers fall back to 25). */
export function clampShare(pct: unknown): number {
  const n = typeof pct === "number" ? pct : Number(pct);
  if (pct === null || pct === undefined || pct === "" || !Number.isFinite(n)) return DEFAULT_SHARE;
  return Math.min(SHARE_MAX, Math.max(SHARE_MIN, Math.round(n)));
}

/** Whole UTC day number for a YYYY-MM-DD string or Date; null when unparseable. */
export function dayNum(d: string | Date | null | undefined): number | null {
  if (d === null || d === undefined || d === "") return null;
  const iso = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const t = Date.parse(iso + "T00:00:00Z");
  return Number.isFinite(t) ? Math.floor(t / DAY_MS) : null;
}

/** YYYY-MM-DD plus n days. */
export function addDays(d: string | Date, n: number): string {
  const base = dayNum(d);
  if (base === null) throw new Error("bad_date");
  return new Date((base + n) * DAY_MS).toISOString().slice(0, 10);
}

function nonNegInt(v: unknown, dflt: number): number {
  const n = Number(v);
  return v === null || v === undefined || !Number.isFinite(n) || n < 0 ? dflt : Math.floor(n);
}

/** State of one row on a date. Inactive rows or null windows are never open. */
export function seasonState(row: SeasonRow, today: string | Date): SeasonState {
  const out: SeasonState = { slug: row.slug, in_window: false, in_lead: false, post_season: false, themed_share_pct: clampShare(row.themed_share_pct) };
  if (row.active === false) return out;
  const t = dayNum(today), s = dayNum(row.window_start), e = dayNum(row.window_end);
  if (t === null || s === null || e === null || e < s) return out;
  const lead = nonNegInt(row.lead_days, DEFAULT_LEAD_DAYS);
  const post = nonNegInt(row.post_season_days, POST_SEASON_DAYS);
  out.in_window = t >= s && t <= e;
  out.in_lead = t >= s - lead && t < s;
  out.post_season = t > e && t <= e + post;
  return out;
}

export const inWindow = (row: SeasonRow, today: string | Date) => seasonState(row, today).in_window;
export const inLead = (row: SeasonRow, today: string | Date) => seasonState(row, today).in_lead;
export const postSeason = (row: SeasonRow, today: string | Date) => seasonState(row, today).post_season;

/** Rows open in any state on the date (overlaps each listed). */
export function openSeasons(rows: SeasonRow[], today: string | Date): SeasonState[] {
  return (rows ?? []).map((r) => seasonState(r, today)).filter((x) => x.in_window || x.in_lead || x.post_season);
}

/** Themed share for a parcel: highest clamped share among in_window/in_lead rows, else null. */
export function themedShareFor(rows: SeasonRow[], today: string | Date): number | null {
  const live = openSeasons(rows, today).filter((x) => x.in_window || x.in_lead);
  return live.length ? Math.max(...live.map((x) => x.themed_share_pct)) : null;
}

/** Last post-season day (window_end + post days) or null. */
export function postSeasonEnd(row: SeasonRow): string | null {
  if (dayNum(row.window_end) === null) return null;
  return addDays(row.window_end as string, nonNegInt(row.post_season_days, POST_SEASON_DAYS));
}
