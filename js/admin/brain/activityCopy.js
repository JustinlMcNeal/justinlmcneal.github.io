/**
 * KK Brain Activity — plain-English copy map (plan brain/56 phase 2).
 * Pure module: no DOM, no network. Turns a v_brain_activity row into
 * a human line (title + summary), actor label, department, color and
 * status chip. Phase 7: beforeAfterLines() for plain-English expand. Lever -> department mirrors v_brain_dept_scoreboard
 * (plan 38 ROUTING.md); the view computes the same map server-side.
 */

import { activityBucket, experimentTitle, experimentSummary } from "./activityBucket.js"; // plan 63 phase 1
import { activityExperimentLine } from "./experimentDataCopy.js"; // plan 67 phase 4
import { familyTransferTitle, familyTransferSummary } from "./familyTransferCopy.js"; // plan 64 phase 9
import { diagnosisCauseLine, diagnosisHoldInfo } from "./diagnosisActivityCopy.js"; // plan 66 phase 18
export { activityBucket };

const DEPT_BY_LEVER = {
  qty: "Inventory/Parcel", restock_parcel: "Inventory/Parcel", supplier: "Inventory/Parcel",
  listing: "Listings", title: "Listings", relist: "Listings", propose_end: "Listings",
  price: "Merch/Pricing", ebay_price: "Merch/Pricing", ads: "Merch/Pricing",
  ebay_ads: "Merch/Pricing", best_offer: "Merch/Pricing", bundle: "Merch/Pricing",
  promo: "Marketing", support: "Support", advisor: "Advisor", gates: "Advisor",
  health: "Pulse/Analytics", score: "Pulse/Analytics", learning: "Pulse/Analytics",
  settings: "Smojo", kill_switch: "Smojo", chat: "Smojo",
};

const LEVER_WORDS = {
  qty: "stock quantity", restock_parcel: "restock parcel", supplier: "supplier",
  listing: "listing", title: "listing title / text", relist: "relist / revive",
  propose_end: "ending a listing", price: "price", ebay_price: "eBay price",
  ads: "ad rate", ebay_ads: "eBay ad rate", best_offer: "Best Offer settings", ship_offer: "Best Offer settings",
  bundle: "bundle", promo: "promo", support: "support reply", advisor: "advice",
  gates: "safety gate", health: "health check", score: "SKU score",
  learning: "experiment learning", settings: "Brain settings",
  kill_switch: "kill switch", chat: "chat",
};

const ACT_WORDS = [
  [/undo|restore/, "Undid"],
  [/qty_lower/, "Lowered stock on"], [/qty_raise/, "Raised stock on"],
  [/listing_create/, "Created a listing for"], [/listing_text/, "Rewrote listing text for"],
  [/image/, "Updated photos for"], [/bundle/, "Set a bundle discount on"],
  [/best_offer/, "Tuned Best Offer on"], [/ads/, "Changed ad rate on"],
  [/price/, "Changed price on"],
];

const STATUS_CHIP = {
  applied: "ok", acted: "ok", sent: "ok", active: "ok", approved: "ok",
  failed: "failed", undone: "reverted", reverted: "reverted",
  dismissed: "denied", cancelled: "denied", denied: "denied",
  proposed: "pending", previewed: "pending", inconclusive: "pending",
};

/** Color key per action type (kind). UI maps keys to theme colors. */
const KIND_COLOR = {
  proposal: "amber", approval: "violet", write: "green", offer: "blue",
  experiment: "teal", revive: "orange", notice: "gray",
};

const lc = (v) => String(v ?? "").trim().toLowerCase();
const skuPart = (sku) => (sku ? " " + sku : "");
const money = (c) => (Number.isFinite(Number(c)) ? "$" + (Number(c) / 100).toFixed(2) : "");

export function departmentForLever(lever) {
  return DEPT_BY_LEVER[lc(lever)] || "Pulse/Analytics";
}

export function leverWords(lever) {
  return LEVER_WORDS[lc(lever)] || (lever ? String(lever).replace(/_/g, " ") : "something");
}

export function statusChip(status) {
  return STATUS_CHIP[lc(status)] || "info";
}

export function kindColor(kind) {
  return KIND_COLOR[lc(kind)] || "gray";
}

/** Justin when source is justin/confirm-by-user; else department (+ specialist). */
export function actorLabel(row) {
  const src = lc(row?.source);
  const dept = row?.department || departmentForLever(row?.lever);
  if (src === "justin") return "Justin";
  const who = row?.specialist ? dept + " · " + row.specialist : dept;
  return src === "cron" ? who + " (cron)" : who;
}

function actVerb(actionType) {
  const t = lc(actionType);
  for (const [re, verb] of ACT_WORDS) if (re.test(t)) return verb;
  return "Changed";
}

// ---- Hold vs choice (plan brain/56 phase 10) ----
// Plan 53 pack listing holds, health notes and propose_only notes are
// "on hold / needs fix" info rows, never an approve-to-publish choice.
const clean = (v) => String(v ?? "").replace(/_/g, " ").trim();

/** { type, title, summary, purpose } for hold / info rows, else null. */
export function holdInfo(row) {
  if (!row) return null;
  const b = parseMaybeJson(row.before_data) || {};
  const lever = lc(row.lever), at = lc(row.action_type), kind = lc(row.kind);
  const t = lc(row.title_raw), txt = t + " " + lc(row.detail_raw) + " " + lc(row.rationale);
  const sku = row.sku || b.item_id || "";
  const isBundle = lever === "bundle_listing_hold" || at === "bundle_listing_hold" || b.kind === "bundle_listing_hold" ||
    (lever === "new_bundle" && (b.plan === "brain/53" || /on hold|fix the missing piece/.test(txt))) ||
    /^bundle pack .* is on hold/.test(t);
  if (isBundle) {
    const miss = [clean(b.reason), clean(b.detail)].filter(Boolean).join(" (") + (b.reason && b.detail ? ")" : "");
    return {
      type: "bundle_hold",
      title: "Pack listing on hold" + (sku ? " for " + sku : ""),
      summary: "Needs fix: " + (miss || "a missing input (real photos, stock, category, weight or price)") +
        ". Nothing was listed; the 5:30 AM ET run retries once it's fixed.",
      purpose: "The Brain tried to auto-create this pack listing and stopped because an input is missing, so there is nothing to approve: fix the input (or dismiss it in the bell).",
    };
  }
  if (lever === "health" && (kind === "proposal" || kind === "notice")) {
    return {
      type: "health_note",
      title: "Health note" + (sku ? " for " + sku : "") + " (info)",
      summary: clip(row.detail_raw || row.title_raw || row.rationale || "A Brain check flagged something to look at.", 240),
      purpose: "A Brain self-check left this note for you to read; nothing changes from here and there is nothing to approve.",
    };
  }
  if (b.propose_only === true) {
    return {
      type: "info_only",
      title: "On hold: " + leverWords(lever) + " idea" + (sku ? " for " + sku : "") + " (info only)",
      summary: clip(row.detail_raw || row.title_raw || "Suggestion logged for review.", 240),
      purpose: "Logged as a suggestion only (propose_only); the Brain will not apply it from here, so there is no Approve.",
    };
  }
  return diagnosisHoldInfo(row); // plan 66: diagnosis hold = info row, no Approve
}

// ---- Plain-English "why" for automatic acts (plan brain/58 phase 5) ----
const ROUTE_WORDS = {
  plan49_listing_auto: "the listing text optimizer (plan 49)", plan51_image_auto: "the photo optimizer (plan 51)",
  plan53_bundle_mark: "the bundle builder (plan 53)", plan54_price_auto_apply: "the price / ads / Best Offer optimizer (plan 54)",
};
const rowText = (row) => String(row?.title_raw ?? "") + " " + String(row?.detail_raw ?? "") + " " + String(row?.rationale ?? "");

/** handoff | qty_lower | multi_buy | fire_sale | null */
export function autoKind(row) {
  if (!row) return null;
  const at = lc(row.action_type), lever = lc(row.lever), b = parseMaybeJson(row.before_data) || {}, t = rowText(row);
  if (b.auto_handoff === true || /handed to plan\d+_/i.test(t)) return "handoff";
  if (/qty_lower/.test(at)) return "qty_lower";
  if (/bundle_discount|volume/.test(at) || lever === "multi_buy" || b.lever === "multi_buy") return "multi_buy";
  if (at === "site_fire_sale" || b.site_act === "site_fire_sale" || (lever === "promo" && /fire sale/i.test(t))) return "fire_sale";
  return null;
}

/** Why the Brain did it on its own, in plain English; null for other rows. */
export function autoReason(row) {
  const k = autoKind(row);
  if (!k) return null;
  const b = parseMaybeJson(row.before_data) || {}, a = parseMaybeJson(row.after_data) || {}, t = rowText(row);
  const sku = row.sku || "this SKU";
  if (k === "handoff") {
    const m = /handed to (plan\d+_[a-z_]+)/i.exec(t);
    const route = m ? m[1].toLowerCase() : lc(b.revive_route);
    return "Revive: " + sku + " has had no eBay sale in 90 days while in stock, so the Brain handed this step to " +
      (ROUTE_WORDS[route] || "the matching optimizer") + " on its own. It runs under that optimizer's flags, caps and price floor; nothing needed from you.";
  }
  if (k === "qty_lower") {
    return "eBay showed " + (b.qty ?? "more") + " but only " + (a.qty ?? "fewer") + " can ship from stock, so the Brain lowered the eBay quantity to match " +
      "(it never raises it) to avoid overselling. Undo puts the old number back.";
  }
  if (k === "multi_buy") {
    const pct = /(\d+(?:\.\d+)?)\s*%/.exec(t + " " + String(a.text ?? "")), tier = /buy\s*(\d)/i.exec(t + " " + String(a.text ?? ""));
    return "Multi-buy: buy " + (tier ? tier[1] : "2") + "+ and save " + (pct ? pct[1] + "%" : "a little") + " on " + sku +
      " to sell more units per order. The per-unit price after the discount still clears the plan 54 profit floor, and it runs as an experiment " +
      "(kept, adjusted or dropped on results). Undo restores the old tiers.";
  }
  const pct = /(\d+)%/.exec(t), days = /(\d+)\s*days/.exec(t);
  const s30 = b.site_units_30d, stock = b.stock, prof = b.profit_after_cents;
  return "Site fire sale: " + (pct ? pct[1] : "20") + "% off " + sku + " on karrykraze.com for " + (days ? days[1] : "14") + " days because it had " +
    (s30 == null || Number(s30) === 0 ? "no site sales in 30 days" : s30 + " site sales in 30 days") + (stock != null ? " and " + stock + " in stock" : "") +
    (prof != null ? "; still nets ~" + money(prof) + " per sale" : "") + ". Site only, never stacked with another promo (max 2 at once); undo ends it early.";
}

export function titleFor(row) {
  const hold = holdInfo(row);
  if (hold) return hold.title;
  const fam = familyTransferTitle(row); // plan 64: family transfer = happened event
  if (fam) return fam;
  const exp = experimentTitle(row); // plan 63: experiment occupancy = happened event
  if (exp) return exp;
  const kind = lc(row?.kind);
  const st = lc(row?.status);
  const lever = lc(row?.lever);
  const sku = skuPart(row?.sku);
  switch (kind) {
    case "proposal":
      if (["approved", "acted", "reverted"].includes(st)) {
        const ak = autoKind(row);
        if (ak === "handoff") return "Revive step handed to an optimizer for" + (sku || " a SKU");
        if (ak === "fire_sale") return (st === "reverted" ? "Ended a site fire sale on" : "Started a site fire sale on") + (sku || " a product");
      }
      if (lever === "relist") return "Suggested a relist / revive checklist for" + (sku || " a listing");
      if (lever === "propose_end") return "Suggested ending the listing for" + (sku || " a SKU");
      return "Suggested a " + leverWords(lever) + " change" + (sku ? " for" + sku : "");
    case "approval":
      if (st === "approved") return "Justin approved the " + leverWords(lever) + " proposal" + sku;
      if (st === "dismissed" || st === "cancelled") return "Justin denied the " + leverWords(lever) + " proposal" + sku;
      return "Proposal moved to " + (st || "new status") + sku;
    case "write":
      if (st === "previewed") return "Previewed (no change): " + actVerb(row?.action_type).toLowerCase() + sku;
      if (st === "failed") return "Tried and failed: " + actVerb(row?.action_type).toLowerCase() + sku;
      return actVerb(row?.action_type) + (sku || " a listing");
    case "offer":
      return "Sent watchers an offer" + (sku ? " on" + sku : "");
    case "experiment":
      return "Experiment " + (st || "updated") + ": " + leverWords(lever) + sku;
    case "revive":
      return "Revive step" + (row?.action_type ? " " + row.action_type : "") + sku;
    case "notice":
      return row?.title_raw || "Brain notice" + sku;
    default:
      return row?.title_raw || "Brain activity" + sku;
  }
}

export function summaryFor(row) {
  const s = baseSummary(row), dc = holdInfo(row) ? null : diagnosisCauseLine(row); // plan 66 phase 18
  return dc ? dc + " " + s : s;
}

function baseSummary(row) {
  const hold = holdInfo(row);
  const famS = hold ? "" : familyTransferSummary(row); // plan 64: teacher, family, lever, prior, before → after
  if (famS) return famS;
  const exp67 = hold ? "" : activityExperimentLine(row, row && row.experiment_data); // plan 67: progress / result / visibility_first
  if (exp67) return exp67;
  if (hold) return hold.summary;
  const expS = experimentSummary(row);
  if (expS) return expS;
  const kind = lc(row?.kind);
  const b = row?.before_data || {};
  const a = row?.after_data || {};
  const why = autoReason(row);
  if (kind === "write") {
    if (why) return (b.qty != null || a.qty != null) ? "Qty " + (b.qty ?? "?") + " → " + (a.qty ?? "?") + ". " + why : why;
    if (lc(row?.lever) === "best_offer") {
      const l = beforeAfterLines(row).lines;
      if (l.length) return l.slice(0, 2).join("; ");
    }
    if (b.qty != null || a.qty != null) return "Qty " + (b.qty ?? "?") + " → " + (a.qty ?? "?");
    if (b.price_cents != null || a.price_cents != null) return "Price " + money(b.price_cents) + " → " + money(a.price_cents);
    if (b.ad_pct != null || a.ad_pct != null) return "Ad rate " + (b.ad_pct ?? "?") + "% → " + (a.ad_pct ?? "?") + "%";
    if (row?.detail_raw && !parseMaybeJson(row.detail_raw)) return clip(row.detail_raw, 240);
    const l = beforeAfterLines(row).lines;
    if (l.length) return l.slice(0, 2).join("; ");
    return "Change recorded in the act log.";
  }
  if (kind === "offer") {
    const pct = a.discount_pct != null ? a.discount_pct + "% off" : "discount";
    return pct + " (" + money(b.list_price_cents) + " → " + money(a.offer_price_cents) + "). Open the listing for offer details.";
  }
  if (why && kind !== "approval") return why;
  if (kind === "approval") return row?.detail_raw ? "Note: " + row.detail_raw : "Status " + (b.status || "?") + " → " + (a.status || row?.status || "?");
  return String(row?.detail_raw || row?.title_raw || row?.rationale || "").slice(0, 240);
}

/** One call for the UI: everything a feed line needs. */
export function describe(row) {
  const department = row?.department || departmentForLever(row?.lever);
  const r = { ...row, department };
  const hold = holdInfo(r);
  return {
    hold: hold ? { type: hold.type, purpose: hold.purpose } : null,
    title: titleFor(r),
    summary: summaryFor(r),
    reason: autoReason(r),
    actor: actorLabel(r),
    department,
    specialist: row?.specialist || null,
    color: kindColor(row?.kind),
    chip: hold ? "info" : statusChip(row?.status),
    bucket: activityBucket(r),
  };
}

// ---- Before / After in plain English (plan brain/56 phase 7) ----
// Mirrors acts.js bestOfferText / priceSideText style. Returns text lines;
// the UI escapes them. Never returns a JSON dump.

const MISSING = "—";
const hasVal = (v) => v !== null && v !== undefined && v !== "";

/** Object from an object or a JSON-looking string; else null. */
export function parseMaybeJson(v) {
  if (v && typeof v === "object") return v;
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!/^[[{]/.test(t)) return null;
  try { const o = JSON.parse(t); return o && typeof o === "object" ? o : null; } catch { return null; }
}

function centsText(c) {
  return hasVal(c) && Number.isFinite(Number(c)) ? "$" + (Number(c) / 100).toFixed(2) : "?";
}
function dollarsText(d) {
  const v = d && typeof d === "object" ? d.value : d;
  return hasVal(v) && Number.isFinite(Number(v)) ? "$" + Number(v).toFixed(2) : "?";
}
function adRateText(v) {
  const n = Number(v);
  return hasVal(v) && Number.isFinite(n) && n > 0 ? n + "%" : "no ad";
}
function clip(s, max = 80) {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

const KEY_LABELS = {
  qty: "Stock qty", status: "Status", percent: "Bundle discount", group_key: "Bundle group",
  promotion_id: "Promotion", list_price_cents: "List price", offer_price_cents: "Offer price",
  discount_pct: "Discount", undo_of: "Undo of act", ebay_status: "eBay status",
  ebay_do_not_list: "eBay do-not-list", tried: "Tries", skipped: "Skipped", window_ends_at: "Window ends",
};

/** "views_7d" -> "Views 7d"; "watchCount" -> "Watch count". */
export function humanKey(k) {
  if (KEY_LABELS[k]) return KEY_LABELS[k];
  const s = String(k ?? "").replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase()
    .replace(/_(cents|pct)$/, "").replace(/_/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "Value";
}

function valueText(k, v) {
  if (!hasVal(v)) return MISSING;
  if (typeof v === "boolean") return v ? "yes" : "no";
  const key = String(k).toLowerCase();
  if (/cents$/.test(key)) return centsText(v);
  if (/(pct|percent)$/.test(key) && Number.isFinite(Number(v))) return Number(v) + "%";
  if (/_at$/.test(key) && typeof v === "string") {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
  }
  if (Array.isArray(v)) return v.length <= 3 && v.every((x) => typeof x !== "object") ? v.join(", ") : v.length + " items";
  if (typeof v === "object") return Object.keys(v).length + " fields";
  return clip(v, 80);
}

/** Best Offer block { enabled, auto_accept_cents, auto_decline_cents } (dollar keys tolerated). */
function bestOfferFields(bo, out) {
  if (!bo || typeof bo !== "object") return;
  if ("enabled" in bo) out.set("bo_enabled", ["Best Offer", bo.enabled === true ? "on" : "off"]);
  const acc = bo.auto_accept_cents ?? bo.autoAcceptCents;
  const dec = bo.auto_decline_cents ?? bo.autoDeclineCents;
  const accD = bo.auto_accept_price ?? bo.autoAcceptPrice ?? bo.auto_accept;
  const decD = bo.auto_decline_price ?? bo.autoDeclinePrice ?? bo.auto_decline;
  if (hasVal(acc)) out.set("bo_accept", ["Auto-accept", centsText(acc)]);
  else if (hasVal(accD)) out.set("bo_accept", ["Auto-accept", dollarsText(accD)]);
  if (hasVal(dec)) out.set("bo_decline", ["Auto-decline", centsText(dec)]);
  else if (hasVal(decD)) out.set("bo_decline", ["Auto-decline", dollarsText(decD)]);
}

/** One side (before_data or after_data) -> ordered Map key -> [label, value text]. */
function sideFields(side) {
  const out = new Map();
  const s = parseMaybeJson(side) || {};
  const nested = parseMaybeJson(s.text); // act-log before/after_text JSON (price / Best Offer / bundle)
  const listingText = !nested && typeof s.text === "string" ? s.text : null;
  const src = { ...(nested || {}) };
  for (const [k, v] of Object.entries(s)) if (k !== "text" && hasVal(v)) src[k] = v;
  for (const [k, v] of Object.entries(src)) {
    if (k === "lever") continue;
    if (k === "best_offer" || k === "bestOffer") { bestOfferFields(v, out); continue; }
    if (k === "ad_pct" || k === "adPct") { out.set("ad_pct", ["Ad rate", adRateText(v)]); continue; }
    if (k === "price_cents" || k === "priceCents") { out.set("price_cents", ["Price", centsText(v)]); continue; }
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [k2, v2] of Object.entries(v)) {
        if (v2 === null || typeof v2 !== "object") out.set(k + "." + k2, [humanKey(k) + " · " + humanKey(k2).toLowerCase(), valueText(k2, v2)]);
      }
      continue;
    }
    out.set(k, [humanKey(k), valueText(k, v)]);
  }
  if (listingText != null) {
    out.set("text_len", ["Listing text", listingText.length + " chars"]);
    out.set("text", ["Text", "“" + clip(listingText, 80) + "”"]);
  }
  return out;
}

/**
 * Plain-English Before/After for the expand.
 * mode "diff": both sides -> only changed fields ("Auto-accept: $12.00 → $10.00").
 * mode "after" / "before": one side -> "Label: value" lines. "none": nothing.
 */
export function beforeAfterLines(row) {
  const b = sideFields(row?.before_data);
  const a = sideFields(row?.after_data);
  const lines = [];
  if (b.size && a.size) {
    for (const k of new Set([...b.keys(), ...a.keys()])) {
      const bv = b.get(k);
      const av = a.get(k);
      if (bv && av) {
        if (bv[1] === av[1]) continue;
        if (k === "text") { lines.push("Text before: " + bv[1], "Text after: " + av[1]); continue; }
        lines.push(av[0] + ": " + bv[1] + " → " + av[1]);
      } else if (av) lines.push(av[0] + ": " + av[1]);
      else lines.push(bv[0] + ": was " + bv[1]);
    }
    if (!lines.length) lines.push("No field changed.");
    return { mode: "diff", lines };
  }
  const one = a.size ? a : b;
  for (const [label, v] of one.values()) lines.push(label + ": " + v);
  return { mode: a.size ? "after" : b.size ? "before" : "none", lines };
}

/* Phase 8: SKU -> listing URL (pure). Never invents a link; '' when unresolvable. */
const EBAY_ID_KEYS = ["ebay_listing_id", "ebay_item_id", "listing_id", "item_id", "itemId", "legacy_item_id", "legacyItemId"];
const ASIN_KEYS = ["asin", "ASIN"];
const SLUG_KEYS = ["slug", "product_slug", "kk_product_slug"];
const TIKTOK_URL_KEYS = ["tiktok_url", "tiktok_product_url"];

function pickFrom(objs, keys, test) {
  for (const o of objs) {
    if (!o || typeof o !== "object") continue;
    for (const k of keys) {
      const v = hasVal(o[k]) ? String(o[k]).trim() : "";
      if (v && test(v)) return v;
    }
  }
  return "";
}

/** Row platform text -> ebay | amazon | tiktok | kk | ''. */
export function platformKey(p) {
  const s = String(p ?? "").toLowerCase();
  if (s.includes("ebay")) return "ebay";
  if (s.includes("amazon") || s === "amz") return "amazon";
  if (s.includes("tiktok")) return "tiktok";
  if (/^(kk|kk_site|site|web|website|shop|karrykraze)$/.test(s)) return "kk";
  return "";
}

/**
 * Listing URL for the row's SKU: https link_url first; else the channel the row's
 * platform implies, from ids on the row / before / after / optional product
 * ({ slug, ebay_listing_id }). No platform -> eBay, KK, Amazon, TikTok order.
 */
export function skuListingUrl(row, product) {
  const link = String(row?.link_url ?? "").trim();
  if (/^https:\/\//i.test(link)) return link;
  const objs = [row, parseMaybeJson(row?.before_data), parseMaybeJson(row?.after_data), product];
  const ebayId = pickFrom(objs, EBAY_ID_KEYS, (v) => /^\d{9,15}$/.test(v));
  const asin = pickFrom(objs, ASIN_KEYS, (v) => /^[A-Z0-9]{10}$/.test(v));
  const slug = pickFrom(objs, SLUG_KEYS, (v) => /^[a-z0-9][a-z0-9_-]*$/i.test(v));
  const tt = pickFrom(objs, TIKTOK_URL_KEYS, (v) => /^https:\/\/([a-z0-9-]+\.)*tiktok\.com\//i.test(v));
  const by = {
    ebay: ebayId ? "https://www.ebay.com/itm/" + ebayId : "",
    kk: slug ? "/pages/product.html?slug=" + encodeURIComponent(slug) : "",
    amazon: asin ? "https://www.amazon.com/dp/" + asin : "",
    tiktok: tt,
  };
  const plat = platformKey(row?.platform);
  if (plat) return by[plat] || "";
  return by.ebay || by.kk || by.amazon || by.tiktok || "";
}

/* Phase 11: image / photo act thumbnails (pure). https only; never invents a URL. */
const IMG_EXT = /\.(jpe?g|png|webp|gif|avif)(?=[?#]|$)/i;
const IMG_KEY = /(image|img|photo|picture|thumb|gallery)/i;
const THUMB_MAX = 12;

function isImageRow(row) {
  const s = [row?.lever, row?.action_type, row?.theme, row?.title_raw].map((v) => String(v ?? "").toLowerCase()).join(" ");
  return /image|photo|picture/.test(s);
}

function collectUrls(v, keyHit, out, depth = 0) {
  if (v == null || out.length >= THUMB_MAX || depth > 5) return;
  if (typeof v === "string") {
    const t = v.trim();
    const o = parseMaybeJson(t);
    if (o) return collectUrls(o, keyHit, out, depth + 1);
    if (/^https:\/\/\S+$/i.test(t) && (keyHit || IMG_EXT.test(t)) && !out.includes(t)) out.push(t);
    return;
  }
  if (Array.isArray(v)) { for (const x of v) collectUrls(x, keyHit, out, depth + 1); return; }
  if (typeof v === "object") for (const [k, x] of Object.entries(v)) collectUrls(x, keyHit || IMG_KEY.test(k), out, depth + 1);
}

function fmtOf(urls) {
  const s = new Set(urls.map((u) => (u.match(IMG_EXT)?.[1] || "").toLowerCase().replace("jpg", "jpeg").toUpperCase()).filter(Boolean));
  return [...s].sort().join("/");
}

/** Image acts -> { before, after } https photo URLs (max 12 each) + plain format note when formats differ. */
export function imageThumbs(row) {
  const none = { before: [], after: [], note: "" };
  if (!isImageRow(row)) return none;
  const before = [];
  const after = [];
  collectUrls(row?.before_data, false, before);
  collectUrls(row?.after_data, false, after);
  if (!before.length && !after.length) return none;
  const fb = fmtOf(before);
  const fa = fmtOf(after);
  return { before, after, note: fb && fa && fb !== fa ? "Photo format: " + fb + " → " + fa + "." : "" };
}
