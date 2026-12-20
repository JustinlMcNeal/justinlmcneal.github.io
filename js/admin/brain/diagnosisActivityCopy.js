/**
 * KK Brain Activity — listing diagnosis cause copy (plan brain/66 phase 18).
 * Pure module: no DOM, no network. Reads the diagnosis facts a consumer
 * stamps on a decision row (before_data / after_data .diagnosis object, flat
 * diagnosis_* fields, or a "diagnosis_hold:" / "held:" reason) and says the
 * named cause plus the write or the hold in plain English.
 * Never picks a bucket or adds a choice: plan 63 activityBucket owns that.
 */

const CAUSE_WORDS = {
  under_floor: "price under the true-profit floor", ad_cost: "ad fee ate the profit",
  label_cost: "label cost beat shipping charged", fees: "eBay fees ate the profit",
  thin_profit_hold: "thin profit (hold, no price cut)", low_impressions: "low impressions",
  category_or_specifics: "weak category or missing item specifics", low_ctr: "low click-through",
  low_conversion: "views but few sales", visibility_first: "visibility first",
  stock_mismatch: "stock mismatch", open_experiment: "an experiment is already open",
  label_pending: "label cost not in yet", healthy: "healthy",
};

const LEVER_WORDS = {
  price: "price", ads: "ad rate", best_offer: "Best Offer", title: "title", description: "description",
  photos: "photos", category: "category", item_specifics: "item specifics", multi_buy: "multi-buy",
  pack: "pack", none: "no lever",
};

const HOLD_WORDS = {
  missing_diagnosis: "today's diagnosis is missing for some listings",
  no_diagnosis_today: "no diagnosis ran today", diagnosis_unreadable: "the diagnosis could not be read",
  label_pending: "the label cost is not in yet, so an unlabeled sale is not called a loss",
  family_freeze: "a family freeze holds this lever", open_experiment: "one experiment is already open",
  lever_not_named: "the diagnosis named a different lever", usage_skip: "usage is high, so the diagnosis lever was kept",
  cap: "tonight's cap was reached", protected: "this listing is protected",
};

const lc = (v) => String(v ?? "").trim().toLowerCase();
const words = (map, v) => map[lc(v)] || (v ? String(v).replace(/_/g, " ") : "");
const obj = (v) => {
  if (v && typeof v === "object") return v;
  if (typeof v !== "string" || !/^\s*[[{]/.test(v)) return null;
  try { const o = JSON.parse(v); return o && typeof o === "object" ? o : null; } catch { return null; }
};
const pick = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== "");

function holdReason(d, b, a, row) {
  const h = pick(d.held, b.diagnosis_held, a.diagnosis_held);
  if (h && typeof h === "object" && h.reason) return String(h.reason);
  if (typeof h === "string") return h;
  const direct = pick(d.hold_reason, b.diagnosis_hold_reason, a.diagnosis_hold_reason);
  if (direct) return String(direct);
  for (const s of [b.reason, a.reason, b.why, a.why, row?.rationale]) {
    const m = /^(?:diagnosis_hold|held)(?::(\S+))?$/.exec(String(s ?? "").trim());
    if (m) return m[1] || "missing_diagnosis";
  }
  return null;
}

/** { cause, lever, rank, hold, reviewed } when the row carries diagnosis facts, else null. */
export function diagnosisInfo(row) {
  if (!row) return null;
  const b = obj(row.before_data) || {}, a = obj(row.after_data) || {};
  const d = obj(b.diagnosis) || obj(a.diagnosis) || {};
  const cause = pick(d.cause, b.diagnosis_cause, a.diagnosis_cause) ?? null;
  const lever = pick(d.reviewed_lever, d.lever, b.diagnosis_lever, a.diagnosis_lever) ?? null;
  const rank = pick(d.reviewed_rank, d.rank, b.diagnosis_rank, a.diagnosis_rank) ?? null;
  const hold = holdReason(d, b, a, row);
  if (!cause && !hold) return null;
  const reviewed = pick(d.review_status, b.diagnosis_review_status) ?? null;
  return { cause, lever, rank: rank === null ? null : Number(rank), hold, reviewed };
}

function causeBit(i) {
  if (!i.cause) return "";
  return "Cause: " + words(CAUSE_WORDS, i.cause) + (Number.isFinite(i.rank) ? " (rank " + i.rank + ")" : "");
}

/** Plain line for a diagnosis-driven write row, else null (holds go through diagnosisHoldInfo). */
export function diagnosisCauseLine(row) {
  const i = diagnosisInfo(row);
  if (!i || i.hold) return null;
  const st = lc(row?.status);
  const lever = i.lever ? words(LEVER_WORDS, i.lever) : "the named lever";
  const did = st === "previewed" ? "Previewed the " + lever + " change (nothing written)."
    : st === "failed" ? "Tried the " + lever + " change and it failed."
    : lc(row?.kind) === "write" ? "Wrote the " + lever + " change only." : "Lever: " + lever + ".";
  const rev = lc(i.reviewed) === "changed" ? " Lever changed at review with a data reason." : "";
  return [causeBit(i) ? causeBit(i) + "." : "", did + rev].filter(Boolean).join(" ");
}

/** holdInfo-shaped { type, title, summary, purpose } for a diagnosis hold row, else null. */
export function diagnosisHoldInfo(row) {
  const i = diagnosisInfo(row);
  if (!i || !i.hold) return null;
  const sku = row?.sku ? " for " + row.sku : "";
  const lever = i.lever ? words(LEVER_WORDS, i.lever) : row?.lever ? String(row.lever).replace(/_/g, " ") : "listing";
  const head = String(i.hold).split(":")[0];
  const why = HOLD_WORDS[lc(head)] || String(i.hold).replace(/_/g, " ");
  return {
    type: "diagnosis_hold",
    title: "Held by diagnosis: " + lever + sku,
    summary: "Held: " + why + "." + (causeBit(i) ? " " + causeBit(i) + "." : "") + " Nothing was written; the next nightly run checks again.",
    purpose: "The listing diagnosis held this change, so nothing was written and there is nothing to approve.",
  };
}
