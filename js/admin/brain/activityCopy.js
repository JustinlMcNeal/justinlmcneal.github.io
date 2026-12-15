/**
 * KK Brain Activity — plain-English copy map (plan brain/56 phase 2).
 * Pure module: no DOM, no network. Turns a v_brain_activity row into
 * a human line (title + summary), actor label, department, color and
 * status chip. Lever -> department mirrors v_brain_dept_scoreboard
 * (plan 38 ROUTING.md); the view computes the same map server-side.
 */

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
  ads: "ad rate", ebay_ads: "eBay ad rate", best_offer: "Best Offer settings",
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

export function titleFor(row) {
  const kind = lc(row?.kind);
  const st = lc(row?.status);
  const lever = lc(row?.lever);
  const sku = skuPart(row?.sku);
  switch (kind) {
    case "proposal":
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
  const kind = lc(row?.kind);
  const b = row?.before_data || {};
  const a = row?.after_data || {};
  if (kind === "write") {
    if (b.qty != null || a.qty != null) return "Qty " + (b.qty ?? "?") + " → " + (a.qty ?? "?");
    if (b.price_cents != null || a.price_cents != null) return "Price " + money(b.price_cents) + " → " + money(a.price_cents);
    if (b.ad_pct != null || a.ad_pct != null) return "Ad rate " + (b.ad_pct ?? "?") + "% → " + (a.ad_pct ?? "?") + "%";
    if (row?.detail_raw) return String(row.detail_raw);
    return "Change recorded in the act log.";
  }
  if (kind === "offer") {
    const pct = a.discount_pct != null ? a.discount_pct + "% off" : "discount";
    return pct + " (" + money(b.list_price_cents) + " → " + money(a.offer_price_cents) + "). Open the listing for offer details.";
  }
  if (kind === "approval") return row?.detail_raw ? "Note: " + row.detail_raw : "Status " + (b.status || "?") + " → " + (a.status || row?.status || "?");
  return String(row?.detail_raw || row?.title_raw || row?.rationale || "").slice(0, 240);
}

/** One call for the UI: everything a feed line needs. */
export function describe(row) {
  const department = row?.department || departmentForLever(row?.lever);
  const r = { ...row, department };
  return {
    title: titleFor(r),
    summary: summaryFor(r),
    actor: actorLabel(r),
    department,
    specialist: row?.specialist || null,
    color: kindColor(row?.kind),
    chip: statusChip(row?.status),
  };
}
