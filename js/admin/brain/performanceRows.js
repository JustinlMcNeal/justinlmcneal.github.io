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

function centsMoney(v) {
  const n = num(v);
  if (n == null) return null;
  return "$" + (n / 100).toFixed(2);
}

function patchValue(patch, keys) {
  if (!patch || typeof patch !== "object") return null;
  for (const k of keys) {
    if (patch[k] != null && patch[k] !== "") return patch[k];
  }
  return null;
}

/**
 * Plain-English what an open experiment changed (or that it has not applied yet).
 * Prefers change_text; else before_patch → after_patch; else proposed/holding note.
 */
export function experimentChangeSummary(e) {
  const status = String(e?.status || "").toLowerCase();
  const flags = e?.policy_flags && typeof e.policy_flags === "object" ? e.policy_flags : {};
  const proposeOnly = flags.propose_only === true || flags.proposeOnly === true;
  const text = String(e?.change_text || "").trim();
  if (text) return text;

  const before = e?.before_patch;
  const after = e?.after_patch;
  const bCents = patchValue(before, ["price_cents", "ebay_price_cents", "site_price_cents"]);
  const aCents = patchValue(after, ["price_cents", "ebay_price_cents", "site_price_cents"]);
  const bMoney = centsMoney(bCents);
  const aMoney = centsMoney(aCents);
  if (bMoney && aMoney) return bMoney + " \u2192 " + aMoney;

  const bAd = patchValue(before, ["ad_pct", "ebay_ad_rate_pct"]);
  const aAd = patchValue(after, ["ad_pct", "ebay_ad_rate_pct"]);
  if (bAd != null && aAd != null) return String(bAd) + "% ads \u2192 " + String(aAd) + "%";

  if (status === "proposed" || proposeOnly) {
    return proposeOnly ? "holding a slot \u2014 no live change yet" : "proposed \u2014 not applied yet";
  }
  return "";
}

/** sku -> short testing cue from open experiments; first open one wins. */
export function testingBySku(experiments) {
  const map = new Map();
  for (const e of Array.isArray(experiments) ? experiments : []) {
    const sku = e?.sku;
    if (!sku || map.has(sku)) continue;
    const lever = String(e.lever || "").replace(/_/g, " ").trim();
    const status = String(e.status || "").toLowerCase() || null;
    const change = experimentChangeSummary(e);
    map.set(sku, {
      lever,
      daysLeft: num(e.days_left),
      platform: e.platform || null,
      status,
      change,
    });
  }
  return map;
}

const DIAG_REVIEW = { pending: "pending review", confirmed: "confirmed", changed: "changed", skipped: "review skipped" };

/**
 * sku -> today's listing diagnosis cue (brain/66-listing-diagnosis-agent phase 16).
 * Reviewed lever/rank win only when review_status is confirmed or changed (same rule as the consumers).
 */
export function diagnosisBySku(rows) {
  const map = new Map();
  for (const d of Array.isArray(rows) ? rows : []) {
    const sku = d?.sku;
    if (!sku || map.has(sku)) continue;
    const status = String(d.review_status || "pending").toLowerCase();
    const reviewed = status === "confirmed" || status === "changed";
    const lever = reviewed && d.reviewed_lever ? d.reviewed_lever : d.lever;
    map.set(sku, {
      cause: String(d.cause || "").replace(/_/g, " "),
      lever: lever ? String(lever).replace(/_/g, " ") : null,
      rank: num(reviewed && d.reviewed_rank != null ? d.reviewed_rank : d.rank),
      review: DIAG_REVIEW[status] || status,
      reviewStatus: status,
      by: d.reviewed_by || null,
      reason: d.review_reason || null,
      hold: d.hold_reason || null,
    });
  }
  return map;
}

/** Active eBay listing on the scores row (one row per listing or variation group). */
export function isActiveEbay(row) {
  return String(row?.ebay_status || "").toLowerCase() === "active";
}
