/**
 * Score change explainer (Performance chart). Pure helpers, no DOM, no network, no AI.
 * Compares two consecutive brain_sku_score_history rows and splits the point change into
 * factor contributions (subscore x weight after renormalization), a penalty/cap part, and a
 * formula-version note. Contributions always sum to the real score change.
 */

/** Must match WEIGHTS in supabase/functions/_shared/brainScoreCore.ts (bump both together). */
export const FACTORS = [
  { key: "profit", label: "Profit", weight: 40 },
  { key: "velocity", label: "Sales speed", weight: 25 },
  { key: "listing", label: "Listing quality", weight: 15 },
  { key: "stock", label: "Stock health", weight: 15 },
];
export const CROSS_WEIGHT = 5;
/** Smallest day-over-day change that gets a marker on the score line. */
export const MIN_MARKER_POINTS = 1;

const CHANNEL_LABELS = { ebay: "eBay", site: "Site", amazon: "Amazon", tiktok: "TikTok" };
const PENALTIES = [
  ["returns_drag", "Returns penalty"],
  ["negative_profit_bleed", "Losing-money cap (max 35)"],
  ["dead_90d_cap", "No sales in 90 days cap (max 40)"],
];

const num = (v) => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const obj = (v) => (v && typeof v === "object" ? v : {});
const r1 = (n) => Math.round(n * 10) / 10;

/** "+5.2" / "-0.4" / "0". */
export function fmtPoints(n) {
  const v = r1(Number(n) || 0);
  if (v === 0) return "0";
  return (v > 0 ? "+" : "") + v.toFixed(1).replace(/\.0$/, "");
}

const money = (c) => (num(c) == null ? "none" : "$" + (num(c) / 100).toFixed(2));
const plain = (v) => (num(v) == null ? "none" : String(r1(num(v))));

function moved(a, b, label, fmt = plain) {
  const x = num(a);
  const y = num(b);
  if (x === y || (x == null && y == null)) return "";
  return label + " " + fmt(a) + " \u2192 " + fmt(b);
}

function flipped(a, b, label) {
  if (!!a === !!b) return "";
  return label + (b ? " added" : " removed");
}

/** Plain-English facts behind one factor's movement (from the stored why JSON). */
export function factorDetail(key, w0, w1) {
  const a = obj(w0);
  const b = obj(w1);
  const fa = obj(a.flags);
  const fb = obj(b.flags);
  let parts = [];
  if (key === "profit") {
    parts = [
      moved(a.profit_orders_n, b.profit_orders_n, "profit orders"),
      moved(a.avg_unit_profit_cents, b.avg_unit_profit_cents, "avg profit/unit", money),
    ];
  } else if (key === "velocity") {
    parts = [moved(a.units_30d, b.units_30d, "units 30d"), moved(a.units_90d, b.units_90d, "units 90d")];
  } else if (key === "listing") {
    parts = [
      moved(a.gallery_count, b.gallery_count, "photos"),
      moved(a.title_length, b.title_length, "title length"),
      flipped(a.has_volume_promo, b.has_volume_promo, "volume promo"),
      typeof a.conv === "number" || typeof b.conv === "number"
        ? moved(a.conversion_score, b.conversion_score, "conversion score") : "",
    ];
  } else if (key === "stock") {
    parts = [
      moved(a.sellable, b.sellable, "sellable"),
      moved(a.days_of_cover, b.days_of_cover, "days of cover"),
      flipped(fa.stockout, fb.stockout, "stockout"),
      !fa.idle_stock && fb.idle_stock ? "no recent sales, idle stock scores 50" : "",
      flipped(fa.oversell_drift, fb.oversell_drift, "eBay qty above stock"),
    ];
  }
  return parts.filter(Boolean).join(", ");
}

/** Blend of the present factors; den = their total weight (missing factors are left out, not zero). */
function weightedBase(subs) {
  const s = obj(subs);
  let n = 0;
  let d = 0;
  for (const f of FACTORS) {
    const v = num(s[f.key]);
    if (v == null) continue;
    n += v * f.weight;
    d += f.weight;
  }
  return { base: d > 0 ? n / d : 50, den: d };
}

/** Why a factor joined or left the blend (its absence rescales the others). */
function presenceDetail(key, inCur, w0, w1) {
  if (inCur) return "now counted";
  const b = obj(w1);
  if (key === "velocity" && obj(b.flags).new_listing_grace) {
    const relisted = obj(w0).ebay_listing_created_at && b.ebay_listing_created_at && obj(w0).ebay_listing_created_at !== b.ebay_listing_created_at;
    return "left out during new-listing grace" + (relisted ? ", relisted" : "");
  }
  if (key === "stock" && b.stock_unknown) return "left out, stock unknown";
  return "left out, no data";
}

function penaltyLabel(w0, w1, adjust) {
  const fa = obj(obj(w0).flags);
  const fb = obj(obj(w1).flags);
  const bits = [];
  for (const [k, label] of PENALTIES) {
    if (!!fa[k] !== !!fb[k]) bits.push(label + (fb[k] ? " on" : " off"));
  }
  const d0 = num(obj(obj(w0).returns_90d).drag) || 0;
  const d1 = num(obj(obj(w1).returns_90d).drag) || 0;
  if (d0 && d1 && d0 !== d1) bits.push("returns penalty " + r1(d0) + " \u2192 " + r1(d1) + " pts");
  if (!bits.length) {
    const active = PENALTIES.filter(([k]) => fa[k] && fb[k]).map(([, label]) => label);
    if (active.length) bits.push(active.join(", ") + (adjust > 0 ? " is holding the score back less" : " is holding the score back more"));
  }
  return bits.join(", ");
}

/** Is this an overall row blended from 2+ channels (no own factor subscores)? */
function blended(row) {
  const ch = obj(row?.why).channels_scored;
  return Array.isArray(ch) && ch.length >= 2;
}

/**
 * Channel factors. A factor scored on both days gets (value change) x weight / today's present weights.
 * Whatever the blend moved beyond that comes from factors joining/leaving (renormalization) and is
 * credited to those factors. Then penalties/caps.
 */
function channelParts(prev, cur) {
  const p = weightedBase(prev.subscores);
  const c = weightedBase(cur.subscores);
  const s0 = obj(prev.subscores);
  const s1 = obj(cur.subscores);
  const parts = [];
  const flips = [];
  for (const f of FACTORS) {
    const a = num(s0[f.key]);
    const b = num(s1[f.key]);
    if (a == null && b == null) continue;
    const part = { key: f.key, label: f.label, points: 0, detail: factorDetail(f.key, prev.why, cur.why) };
    if (a != null && b != null) part.points = ((b - a) * f.weight) / c.den;
    else {
      flips.push(part);
      part.detail = presenceDetail(f.key, b != null, prev.why, cur.why) + (part.detail ? "; " + part.detail : "");
    }
    parts.push(part);
  }
  const rest = (c.base - p.base) - parts.reduce((s, x) => s + x.points, 0);
  for (const x of flips) x.points = rest / flips.length;
  const adjust = (num(cur.score) - c.base) - (num(prev.score) - p.base);
  parts.push({ key: "penalty", label: "Penalties / caps", points: adjust, detail: penaltyLabel(prev.why, cur.why, adjust) });
  return parts;
}

/** Overall = k × Σ(platform weight × channel score) + bonus. Single channel: k = 1, weight 1, no bonus. */
function overallTerms(row) {
  const why = obj(row.why);
  if (blended(row)) {
    return { k: (100 - CROSS_WEIGHT) / 100, w: obj(why.platform_weights), bonus: (CROSS_WEIGHT / 100) * (num(obj(row.subscores).cross) ?? 0) };
  }
  const ch = Array.isArray(why.channels_scored) && why.channels_scored[0] ? why.channels_scored[0] : "ebay";
  return { k: 1, w: { [ch]: 1 }, bonus: 0 };
}

/** Blended overall: each channel's move × its platform weight, plus the best-channel bonus. */
function blendedParts(prev, cur, channels) {
  const t0 = overallTerms(prev);
  const t1 = overallTerms(cur);
  const parts = [];
  for (const plat of new Set([...Object.keys(t0.w), ...Object.keys(t1.w)])) {
    const ch = channels?.[plat] || {};
    const in0 = plat in t0.w;
    const in1 = plat in t1.w;
    const w0 = num(t0.w[plat]) || 0;
    const w1 = num(t1.w[plat]) || 0;
    const name = CHANNEL_LABELS[plat] || plat;
    parts.push({
      key: plat,
      label: name + " score",
      points: t1.k * w1 * (num(ch.cur?.score) ?? 0) - t0.k * w0 * (num(ch.prev?.score) ?? 0),
      detail: [
        in0 && in1 ? moved(ch.prev?.score, ch.cur?.score, name) : "",
        !in1 ? name + " no longer scored" : !in0 ? name + " now scored" : "",
        in0 && in1 && w0 !== w1 ? "share " + Math.round(w0 * 100) + "% \u2192 " + Math.round(w1 * 100) + "%" : "",
      ].filter(Boolean).join(", "),
    });
  }
  parts.push({
    key: "cross", label: "Best-channel bonus", points: t1.bonus - t0.bonus,
    detail: !t1.bonus ? "off with one channel" : !t0.bonus ? "on with 2+ channels" : "",
  });
  const sum = parts.reduce((a, p) => a + p.points, 0);
  parts.push({ key: "penalty", label: "Rounding / caps", points: (num(cur.score) - num(prev.score)) - sum, detail: "" });
  return parts;
}

/**
 * Explain one score move. prev/cur = history rows { score, subscores, why, coefficients_version, score_date }.
 * channels (blended overall only) = { ebay: { prev, cur }, site: { prev, cur } }.
 * Returns { delta, from, to, parts: [{ key, label, points, detail }], versionChanged }.
 * Parts with |points| < 0.05 are dropped; the rest are sorted by size.
 */
export function explainScoreChange(prev, cur, channels) {
  const from = num(prev?.score);
  const to = num(cur?.score);
  if (from == null || to == null) return null;
  const mixed = blended(prev) || blended(cur);
  const raw = mixed ? blendedParts(prev, cur, channels) : channelParts(prev, cur);
  const parts = raw
    .filter((p) => Number.isFinite(p.points) && Math.abs(p.points) >= 0.05)
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  const v0 = prev.coefficients_version || null;
  const v1 = cur.coefficients_version || null;
  return { delta: to - from, from, to, parts, versionChanged: !!(v0 && v1 && v0 !== v1), versions: [v0, v1] };
}

/** One line per part, e.g. "Sales speed +3.8 (units 30d 3 → 5)". */
export function explainLines(ex) {
  if (!ex) return [];
  const lines = ex.parts.map((p) => p.label + " " + fmtPoints(p.points) + (p.detail ? " (" + p.detail + ")" : ""));
  if (ex.versionChanged) lines.push("Scoring formula updated (" + ex.versions[0] + " \u2192 " + ex.versions[1] + "), so part of this move is the formula, not the item");
  return lines;
}

/** Score row a platform's line is explained from: single-channel overall uses its channel row (it carries the facts). */
function explainRow(byDay, day, platform) {
  const row = byDay.get(platform + "|" + day);
  if (!row || platform !== "overall") return row;
  const ch = obj(row.why).channels_scored;
  if (Array.isArray(ch) && ch.length === 1) {
    const src = byDay.get(ch[0] + "|" + day);
    if (src && num(src.score) === num(row.score)) return { ...src, coefficients_version: row.coefficients_version };
  }
  return row;
}

/**
 * Day-over-day score moves for one platform, oldest first. A move on day D compares D with the previous
 * scored day (which may sit before the window start). Only moves with |delta| >= min are returned.
 * Each: { day, prevDay, delta, from, to, explain }.
 */
export function scoreMoves(history, platform, dayOf, start, min = MIN_MARKER_POINTS) {
  const p = String(platform || "overall").toLowerCase();
  const byDay = new Map();
  for (const h of Array.isArray(history) ? history : []) {
    const day = dayOf(h?.score_date);
    if (!day) continue;
    byDay.set(String(h.platform || "").toLowerCase() + "|" + day, h);
  }
  const days = [...byDay.keys()]
    .filter((k) => k.startsWith(p + "|") && num(byDay.get(k).score) != null)
    .map((k) => k.slice(p.length + 1))
    .sort();
  const out = [];
  for (let i = 1; i < days.length; i++) {
    const day = days[i];
    if (start && day < start) continue;
    const prevDay = days[i - 1];
    const prev = explainRow(byDay, prevDay, p);
    const cur = explainRow(byDay, day, p);
    const delta = num(byDay.get(p + "|" + day).score) - num(byDay.get(p + "|" + prevDay).score);
    if (Math.abs(delta) < min) continue;
    let channels;
    if (p === "overall" && (blended(prev) || blended(cur))) {
      channels = {};
      for (const plat of Object.keys(CHANNEL_LABELS)) {
        channels[plat] = { prev: byDay.get(plat + "|" + prevDay), cur: byDay.get(plat + "|" + day) };
      }
    }
    const explain = explainScoreChange(prev, cur, channels);
    if (explain) explain.delta = delta;
    out.push({ day, prevDay, delta, from: num(byDay.get(p + "|" + prevDay).score), to: num(byDay.get(p + "|" + day).score), explain });
  }
  return out;
}
