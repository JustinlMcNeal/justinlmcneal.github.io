/**
 * Performance tab row logic (brain/57-scores-tab-upgrade phase 2).
 * Pure module: no DOM, no network, so it can be selftested offline.
 * Platform focus, worst-first sort, SKU search and the Show excluded filter.
 * Never invents scores: a platform with no score rows stays disabled.
 */

/** Platform focus chips. `always` = enabled even with no rows; `pod` = disabled until scored. */
export const PLATFORMS = [
  { key: "overall", label: "Overall", always: true },
  { key: "ebay", label: "eBay", always: true },
  { key: "site", label: "Site", always: true },
  { key: "amazon", label: "Amazon" },
  { key: "walmart", label: "Walmart", pod: true },
  { key: "tiktok", label: "TikTok", pod: true },
];

export const SORTS = [
  { key: "worst", label: "Worst score first" },
  { key: "best", label: "Best score first" },
  { key: "sku", label: "SKU A-Z" },
];

export const DEFAULT_VIEW = Object.freeze({ focus: "overall", sort: "worst", q: "", showExcluded: false });

function num(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** { score, state, delta, excludedReason } for the focused platform. */
export function focusScore(row, focus) {
  const k = focus || "overall";
  return {
    score: num(row?.[k + "_score"]),
    state: row?.[k + "_state"] ?? null,
    delta: num(row?.[k + "_delta_7d"]),
    excludedReason: row?.[k + "_excluded_reason"] ?? null,
  };
}

/** Excluded or unscored on the focused platform (hidden until Show excluded is on). */
export function isHiddenByDefault(row, focus) {
  const f = focusScore(row, focus);
  return f.state === "excluded" || f.score == null;
}

/** Which focus chips are clickable. Pods (Walmart/TikTok) stay off until a scored column exists. */
export function platformAvailability(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const out = {};
  for (const p of PLATFORMS) {
    const hasScore = list.some((r) => num(r?.[p.key + "_score"]) != null);
    out[p.key] = p.always ? true : hasScore;
  }
  return out;
}

function skuCmp(a, b) {
  return String(a?.sku || "").localeCompare(String(b?.sku || ""), "en", { numeric: true, sensitivity: "base" });
}

/** Filter + sort for the list. Unscored rows always sink to the bottom on score sorts. */
export function filterSortRows(rows, view = DEFAULT_VIEW) {
  const v = { ...DEFAULT_VIEW, ...(view || {}) };
  const q = String(v.q || "").trim().toLowerCase();
  const list = (Array.isArray(rows) ? rows : []).filter((r) => {
    if (!v.showExcluded && isHiddenByDefault(r, v.focus)) return false;
    if (!q) return true;
    return String(r?.sku || "").toLowerCase().includes(q) ||
      String(r?.product_name || "").toLowerCase().includes(q);
  });
  if (v.sort === "sku") return list.sort(skuCmp);
  const dir = v.sort === "best" ? -1 : 1;
  return list.sort((a, b) => {
    const sa = focusScore(a, v.focus).score;
    const sb = focusScore(b, v.focus).score;
    if (sa == null && sb == null) return skuCmp(a, b);
    if (sa == null) return 1;
    if (sb == null) return -1;
    return sa === sb ? skuCmp(a, b) : (sa - sb) * dir;
  });
}

/** Count of rows the Show excluded toggle would reveal on this focus. */
export function hiddenCount(rows, focus) {
  return (Array.isArray(rows) ? rows : []).filter((r) => isHiddenByDefault(r, focus)).length;
}

/** Same fallback as the site api.js: primary image, else catalog image, else null (placeholder). */
export function thumbUrl(product) {
  const u = product?.primary_image_url || product?.catalog_image_url || "";
  return /^https?:\/\//i.test(String(u)) ? String(u) : null;
}

/** sku -> short testing cue from open experiments ("testing price"); first open one wins. */
export function testingBySku(experiments) {
  const map = new Map();
  for (const e of Array.isArray(experiments) ? experiments : []) {
    const sku = e?.sku;
    if (!sku || map.has(sku)) continue;
    const lever = String(e.lever || "").replace(/_/g, " ").trim();
    map.set(sku, { lever, daysLeft: num(e.days_left), platform: e.platform || null });
  }
  return map;
}
