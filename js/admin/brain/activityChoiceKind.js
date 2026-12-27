/**
 * KK Brain Activity — choice kinds (plan brain/63-activity-choices phase 3). Pure, no DOM, no network.
 * Mirrors supabase/functions/_shared/brainChoiceCore.ts choiceKindFor / choiceDeepLink (selftest checks parity).
 *   under_2          price_draft bell -> existing price_preview / price_confirm (then the row closes)
 *   season_tilt      Approve = dry choice_preview, then choice_confirm (records + hands off; no listing write)
 *   propose_end      Approve = accepted + eBay link (never auto-end)
 *   parcel_fillable  Approve = list approved; order by hand (no spend)
 *   parcel_receive   Receive link + Deny (no Approve)
 *   advisor_item     Approve = accepted + owning page (gate raises never auto-apply)
 * Deny on any bell = brain-safe-act choice_deny (dismiss + 14-day snooze).
 */

export const CHOICE_KINDS = ["under_2", "season_tilt", "propose_end", "parcel_receive", "parcel_fillable", "advisor_item"];
export const RECORD_KINDS = ["season_tilt", "propose_end", "parcel_fillable", "advisor_item"];

const str = (v) => (v === null || v === undefined ? "" : String(v).trim());
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

export function choiceKindFor(b) {
  if (!b) return null;
  const p = obj(b.payload);
  const ck = str(p.choice_kind);
  if (CHOICE_KINDS.includes(ck)) return ck;
  if (p.status_event === true) return null;
  const t = str(b.theme);
  if (t === "season_tilt") return "season_tilt";
  if (t === "parcel_not_received") return "parcel_receive";
  if (t === "restock" && str(b.severity) === "action") return "parcel_fillable";
  if (t === "revive" && (str(p.kind) === "propose_end" || /propose[-_ ]?end/i.test(str(p.step) + " " + str(p.item_id)))) return "propose_end";
  if (t === "advisor" && str(p.item_key)) return "advisor_item";
  return null;
}

export function choiceDeepLink(kind, b) {
  const p = obj(b && b.payload);
  if (kind === "propose_end") {
    const lid = str(p.listing_id || p.ebay_listing_id);
    return lid ? "https://www.ebay.com/sh/lst/active?q=" + encodeURIComponent(lid) : "https://www.ebay.com/sh/lst/active";
  }
  if (kind === "parcel_receive") {
    const id = str(p.parcel_import_id);
    return "/pages/admin/parcel-receive.html" + (id ? "?parcel_import_id=" + encodeURIComponent(id) : "");
  }
  if (kind === "parcel_fillable") return "/pages/admin/parcelImports.html#parcelPlanner";
  if (kind === "season_tilt") return "/pages/admin/seasons.html";
  if (kind === "advisor_item") return str(p.url).startsWith("/") && !str(p.url).startsWith("//") ? str(p.url) : "/pages/admin/brain.html#advisor";
  return null;
}

/** True for kinds whose Approve runs choice_preview -> choice_confirm. */
export function isRecordChoice(b) {
  return RECORD_KINDS.includes(choiceKindFor(b));
}

/** Deny body (dismiss + snooze in one safe-act call). */
export function denyBody(n) {
  return { mode: "choice_deny", notification_id: n && n.id != null ? String(n.id) : "" };
}

/** After a successful price_confirm on an under-$2 row, close the original row (no second write). */
export function afterConfirmBody(n, confirmMode) {
  return choiceKindFor(n) === "under_2" && confirmMode === "price_confirm"
    ? { mode: "choice_confirm", notification_id: String(n.id), after_price_confirm: true } : null;
}

/** Done message after Approve: names the next human step when there is one. */
export function doneMsgFor(data) {
  const d = obj(data);
  const link = str(d.deep_link);
  return link ? "Approved. Next: " + link : "Approved and applied.";
}

/** Deny done message. */
export function denyMsgFor(data) {
  const d = obj(data);
  if (d.snooze_until) return "Denied by Justin. Snoozed until " + String(d.snooze_until).slice(0, 10) + ".";
  return "Denied (dismissed in the bell).";
}
