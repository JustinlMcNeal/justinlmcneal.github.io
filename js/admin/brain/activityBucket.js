/**
 * KK Brain Activity — bucket map (plan brain/63-activity-choices phase 1).
 * Pure module: no DOM, no network. Sorts a v_brain_activity row into one of
 * four filters: needs_me | happened | blocked | notes (README "Buckets" lock).
 *   needs_me = open Approve/Deny or Fix/Leave-off choice
 *   happened = writes, approvals, experiments, auto handoffs, status events
 *   blocked  = holds (listing create / pack) still open after autofill
 *   notes    = hints, coupon / health / advisor leftovers that are not choices
 * Also recasts optimizer experiment-occupancy decisions ("Experiment price on KK-0059: …")
 * as happened events so they never read as a suggestion.
 */

export const BUCKETS = ["needs_me", "happened", "blocked", "notes"];
export const BUCKET_LABELS = { needs_me: "Needs me", happened: "Happened", blocked: "Blocked", notes: "Notes" };

const lc = (v) => String(v ?? "").trim().toLowerCase();
const obj = (v) => {
  if (v && typeof v === "object") return v;
  if (typeof v !== "string" || !/^\s*[[{]/.test(v)) return {};
  try { const o = JSON.parse(v); return o && typeof o === "object" ? o : {}; } catch { return {}; }
};

const EXP_RE = /^experiment (price|title|image|ads|best_offer|ship_offer|bundle|multi_buy|photo|category)s? on ([A-Za-z0-9_-]+)\s*:?\s*(.*)$/is;

/** { lever, sku, change } when the row is an optimizer experiment-occupancy decision, else null. */
export function experimentOccupancy(row) {
  if (!row || lc(row.kind) !== "proposal") return null;
  const m = EXP_RE.exec(String(row.title_raw ?? "").trim());
  if (!m) return null;
  return { lever: m[1].toLowerCase(), sku: row.sku || m[2].replace(/_/g, "-"), change: m[3].trim() };
}

const EXP_WORDS = {
  price: "price", title: "title", image: "photo", photo: "photo", ads: "ad rate",
  best_offer: "Best Offer", ship_offer: "Best Offer", bundle: "bundle discount", multi_buy: "multi-buy", category: "category",
};

/** Happened-event title for an experiment-occupancy row, else null. */
export function experimentTitle(row) {
  const x = experimentOccupancy(row);
  if (!x) return null;
  return "Started a " + (EXP_WORDS[x.lever] || x.lever) + " experiment on " + x.sku;
}

/** Plain summary for an experiment-occupancy row (before → after when the title carries it). */
export function experimentSummary(row) {
  const x = experimentOccupancy(row);
  if (!x) return null;
  const change = x.change.replace(/^(ebay_price|site_price|ebay_ads|ebay_best_offer|title|image)\s*:\s*/i, "").replace(/\s*->\s*/g, " → ");
  return "The optimizer is trialing " + (change ? change : "a change") + " on its own (flags, caps and price floor apply). " +
    "It is kept, adjusted or rolled back on results; nothing needed from you.";
}

function isHold(row, b) {
  const lever = lc(row.lever), at = lc(row.action_type), t = lc(row.title_raw);
  if (lever === "relaunch" || lever === "bundle_listing_hold" || at === "bundle_listing_hold") return true;
  if (b.kind === "bundle_listing_hold" || b.kind === "listing_create_hold" || b.hold_reason) return true;
  if (lever === "new_bundle" && (b.plan === "brain/53" || /on hold|fix the missing piece/.test(t + " " + lc(row.detail_raw)))) return true;
  if (/^fix the (product|missing piece)/.test(t) || /^bundle pack .* is on hold/.test(t)) return true;
  return false;
}

/** Per-SKU under-$2 proposal (phase 3 writer) vs the shop-wide daily note. */
export function isUnderTwoSku(row) {
  const b = obj(row?.before_data);
  if (b.kind === "under_2_sku" || b.choice === "under_2_sku") return true;
  return !!row?.sku && lc(row?.lever) === "price" && /under ~?\$2/.test(lc(row?.title_raw)) && !/order\(s\)/.test(lc(row?.title_raw));
}

/** Proposal rows (status proposed) -> bucket. */
function proposedBucket(row, b) {
  const lever = lc(row.lever), t = lc(row.title_raw);
  if (experimentOccupancy(row)) return "happened";
  if (isHold(row, b)) return "blocked";
  if (lever === "health" || lever === "score" || lever === "learning") return "notes";
  if (lever === "visibility_hint" || /^hint for plan/.test(t)) return "notes";
  if ((lever === "category" || lever === "aspects") && (/^visibility fix:/.test(t) || lc(row.actor_raw) === "brain-ebay-pulse:visibility")) return "notes";
  if (lever === "propose_end") return "needs_me";
  if (lever === "relist") return "happened"; // quiet-listing / revive routing (lock 5)
  if (lever === "season") return /calendar save/.test(t) ? "happened" : "needs_me";
  if (lever === "restock_parcel") {
    if (/nothing fillable/.test(t)) return "happened";
    return "needs_me"; // unreceived parcel (Receive) or a real fillable list (Approve before spend)
  }
  if (lever === "promo" && /coupon/.test(t)) return "notes";
  if (/multi-buy rate/.test(t)) return "notes";
  if (/fire-sale candidate/.test(t)) return "notes";
  if (lever === "price" && /under ~?\$2/.test(t)) return isUnderTwoSku(row) ? "needs_me" : "notes";
  if (lever === "qty" && /(above sellable|sellable 0 while)/.test(t)) return "notes"; // qty lower is auto
  if ((lever === "ads" || lever === "ebay_ads") && /sellable qty is 0/.test(t)) return "notes"; // ads pause at 0 is auto
  if (/sell-through spike/.test(t)) return "notes";
  if (lever === "advisor") return b.item_key || b.advisor_item ? "needs_me" : "notes"; // digest splits in phase 3
  if (b.propose_only === true && !b.choice) return "notes";
  return "needs_me"; // lock 3: a suggestion the Brain will not auto-apply is a choice
}

/** v_brain_activity row -> needs_me | happened | blocked | notes. */
export function activityBucket(row) {
  if (!row) return "notes";
  const kind = lc(row.kind), st = lc(row.status), b = obj(row.before_data);
  if (row.is_test === true) return "notes";
  switch (kind) {
    case "write": case "approval": case "offer": case "experiment":
      return "happened";
    case "revive":
      return lc(row.action_type) === "propose_end" || lc(row.lever) === "propose_end" ? "needs_me" : "happened";
    case "notice": {
      if (isHold(row, b)) return "blocked";
      if (st === "acted" || st === "dismissed") return "happened";
      return "notes";
    }
    case "proposal":
      if (st && st !== "proposed") return isHold(row, b) && st === "on_hold" ? "blocked" : "happened";
      return proposedBucket(row, b);
    default:
      return "notes";
  }
}

/** Filter helper: rows in one bucket ("all" or empty keeps every row). */
export function filterByBucket(rows, bucket) {
  if (!bucket || bucket === "all") return rows || [];
  return (rows || []).filter((r) => activityBucket(r) === bucket);
}
