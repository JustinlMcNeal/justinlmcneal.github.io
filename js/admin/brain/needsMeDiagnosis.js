/**
 * What-needs-me exceptions from today's listing diagnosis
 * (brain/66-listing-diagnosis-agent phase 17).
 *
 * Reads brain_listing_diagnoses for today's Eastern day and turns only the
 * exception kinds into needs-me rows. Healthy, routine hold, and plain
 * Smojo-confirmed rows stay off the list. Rows are View-only: there is no
 * confirm or approve step here, and nothing is auto-approved.
 *
 * Exception kinds:
 *   diagnosis_failure     no diagnosis rows today after the 3:15 AM ET run
 *   agent_lever_change    KK Listings changed the named lever (with its reason)
 *   loss_no_legal_lever   labeled losing sale whose lever is none / held
 *   unlabeled_loss_wait   sale looks like a loss but its label is not recorded
 */

export const DIAGNOSIS_THEME = "listing_diagnosis";
export const DIAGNOSIS_TABLE = "brain_listing_diagnoses";
export const DIAGNOSIS_PAGE = "/pages/admin/brain.html#performance";
export const DIAGNOSE_DUE_HOUR_ET = 4; // diagnose runs 3:15 AM ET; missing after 4 AM is a failure
export const EXCEPTION_KINDS = ["diagnosis_failure", "agent_lever_change", "loss_no_legal_lever", "unlabeled_loss_wait"];

const COLUMNS = "id, diag_date, sku, ebay_listing_id, cause, lever, label_status, hold_reason, evidence, review_status, reviewed_by, reviewed_lever, review_reason, created_at, updated_at";

function obj(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
function numOrNull(v) { const n = typeof v === "number" ? v : Number(v); return v != null && v !== "" && Number.isFinite(n) ? n : null; }

/** Eastern hour 0-23 for a Date. */
export function easternHour(d = new Date()) {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(d);
  return Number(h) % 24;
}

/** Lever the consumers will use: reviewed lever only after a confirm or change. */
export function effectiveLever(r) {
  const reviewed = r && (r.review_status === "confirmed" || r.review_status === "changed");
  const lv = reviewed && r.reviewed_lever ? r.reviewed_lever : r?.lever;
  return lv && lv !== "none" ? String(lv) : null;
}

/** Exception kind for one diagnosis row, or null when it stays off needs-me. */
export function exceptionKind(r) {
  if (!r) return null;
  const ev = obj(r.evidence);
  const sale = obj(ev.newest_sale);
  const profit = numOrNull(sale.profit_usd);
  if (r.review_status === "changed" && r.reviewed_by === "kk_listings" && r.reviewed_lever && r.reviewed_lever !== r.lever) {
    return "agent_lever_change";
  }
  if (r.label_status === "labeled" && profit !== null && profit < 0 && ev.needs_me === true && !effectiveLever(r)) {
    return "loss_no_legal_lever";
  }
  if (r.label_status === "pending" && profit !== null && profit < 0) return "unlabeled_loss_wait";
  return null;
}

function usd(n) { return "$" + Math.abs(n).toFixed(2); }

function rowFor(kind, r, diagDate) {
  const ev = obj(r.evidence);
  const profit = numOrNull(obj(ev.newest_sale).profit_usd);
  const base = {
    id: "diag-" + kind + "-" + String(r.id ?? r.ebay_listing_id ?? r.sku),
    theme: DIAGNOSIS_THEME, severity: "action", sku: r.sku || null,
    created_at: r.updated_at || r.created_at || null,
    payload: { url: DIAGNOSIS_PAGE, kind, diag_date: diagDate, ebay_listing_id: r.ebay_listing_id || null, view_only: true },
  };
  if (kind === "agent_lever_change") {
    return { ...base, title: "KK Listings changed the lever: " + (r.lever || "none") + " to " + r.reviewed_lever,
      detail: "Cause " + (r.cause || "?") + ". Reason: " + (r.review_reason || "none recorded") + ". Not auto-approved." };
  }
  if (kind === "loss_no_legal_lever") {
    return { ...base, title: "Losing sale with no legal lever",
      detail: "Cause " + (r.cause || "?") + (profit !== null ? ", lost " + usd(profit) : "") + ". " + (r.hold_reason ? "Held: " + r.hold_reason + "." : "No lever is allowed.") + " Needs a person." };
  }
  return { ...base, title: "Unlabeled loss waiting on a label",
    detail: "Sale shows " + (profit !== null ? "-" + usd(profit) : "a loss") + " before the label is recorded. Record the label so the cause can be named." };
}

/**
 * Pure: needs-me rows from today's diagnosis rows.
 * missing = the table is not there yet (not applied) -> no rows, no failure.
 */
export function diagnosisExceptions({ rows, missing = false, diagDate = "", hourEt = 12 } = {}) {
  if (missing) return [];
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) {
    if (hourEt < DIAGNOSE_DUE_HOUR_ET) return [];
    return [{
      id: "diag-diagnosis_failure-" + diagDate, theme: DIAGNOSIS_THEME, severity: "action", sku: null, created_at: null,
      title: "Listing diagnosis did not run today",
      detail: "No diagnosis rows for " + (diagDate || "today") + ". Optimizer listing writes hold until it runs.",
      payload: { url: DIAGNOSIS_PAGE, kind: "diagnosis_failure", diag_date: diagDate, view_only: true },
    }];
  }
  const out = [];
  for (const r of list) {
    const kind = exceptionKind(r);
    if (kind) out.push(rowFor(kind, r, diagDate));
  }
  return out;
}

/** Loader: today's diagnosis rows -> exception rows. Missing table is quiet. */
export async function loadDiagnosisExceptions(sb, diagDate, isMissingRelation) {
  if (!sb) return [];
  const { data, error } = await sb.from(DIAGNOSIS_TABLE).select(COLUMNS).eq("diag_date", diagDate).limit(500);
  if (error) {
    if (isMissingRelation && isMissingRelation(error)) return diagnosisExceptions({ missing: true });
    throw error;
  }
  return diagnosisExceptions({ rows: data, diagDate, hourEt: easternHour() });
}
