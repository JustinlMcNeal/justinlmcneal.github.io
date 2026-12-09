/**
 * Brain support tab (brain/12-support-drafts phase 7).
 * Paste a buyer message (optional order ref / SKU / item id / conversation id) -> pulse mode:"support"
 * action "paste" builds a template draft + proposed decision + support bell. Queue reads
 * v_brain_support_queue (fallback: brain_support_drafts, NOT is_test, open statuses).
 * Each draft is editable; Approve / Reject / Copy go through pulse mode:"support".
 * Copy is always available. Phase 11: a Send button renders only when sendAllowed() is true
 * (README can_send mirror + brain_settings act_type_enabled.support_send + row conversation_id +
 * row approved); it posts brain-safe-act { mode:"support_send", draft_id }, which re-checks every
 * gate server-side (fail closed). With can_send false today, Send never renders.
 * Every DB string is escaped before it touches innerHTML.
 */

import { getSb, escHtml, isMissingRelation, invokeSafeAct } from "./client.js";
import { renderEmpty } from "./empty.js";

const PULSE_FN = "brain-ebay-pulse";
const QUEUE_VIEW = "v_brain_support_queue";
const TABLE = "brain_support_drafts";
const OPEN_STATUSES = ["draft", "approved"];
const COLS = "id, source, platform, conversation_id, item_id, order_ref, sku, buyer_text, draft_text, status, status_note, error, is_test, created_at, approved_at";
const MAX_BUYER = 4000;
const MAX_DRAFT = 4000;
const QUEUE_LIMIT = 50;
/**
 * Mirror of docs/plans/brain/12-support-drafts/README.md `can_send` (phase 8: false, commerce.message
 * scope missing) and brain-safe-act SUPPORT_CAN_SEND. Flip only after a phase 8 re-check sets it true.
 */
export const SUPPORT_CAN_SEND = false;
const SEND_ACT_TYPE = "support_send";

const SEND_ERRORS = {
  draft_not_approved: "Approve the draft before sending.",
  can_send_false: "Sending through eBay is off (can_send = false). Use Copy instead.",
  missing_conversation_id: "This draft has no conversation id, so it can't be sent. Use Copy instead.",
  decision_unavailable: "The decision for this draft isn't approved, so nothing was sent.",
  act_type_disabled: "Support send is switched off in Brain settings. Use Copy instead.",
  daily_cap_unconfigured: "Support send has no daily cap set, so nothing was sent.",
  send_failed: "eBay refused the send. Nothing else changed; use Copy instead.",
};

/** True only when every client-side gate passes. The server re-checks all of them. */
export function sendAllowed(row, gate) {
  return Boolean(
    gate && gate.canSend === true && gate.flagOn === true &&
    row && row.status === "approved" &&
    typeof row.conversation_id === "string" && row.conversation_id.trim() !== "",
  );
}

/** Read act_type_enabled.support_send (fail closed: any read problem = off). */
export async function loadSendGate() {
  const off = { canSend: SUPPORT_CAN_SEND, flagOn: false };
  if (!SUPPORT_CAN_SEND) return off;
  try {
    const sb = getSb();
    if (!sb?.from) return off;
    const { data, error } = await sb.from("brain_settings").select("act_type_enabled").eq("id", 1).limit(1).maybeSingle();
    if (error || !data) return off;
    const flags = data.act_type_enabled && typeof data.act_type_enabled === "object" ? data.act_type_enabled : {};
    return { canSend: SUPPORT_CAN_SEND, flagOn: flags[SEND_ACT_TYPE] === true };
  } catch (err) {
    console.debug("[brain] support send gate unreadable:", err);
    return off;
  }
}

const SUPPORT_ERRORS = {
  support_requires_admin_jwt: "Sign in as an admin to use support drafts.",
  unknown_action: "Support drafts are not deployed yet.",
  unknown_mode: "Support drafts are not deployed yet.",
  buyer_text_required: "Paste the buyer's message first.",
  buyer_text_too_long: "That message is too long (4000 characters max).",
  draft_id_required: "That draft id is not valid.",
  draft_not_found: "That draft no longer exists. Refresh the queue.",
  draft_text_empty: "The reply is empty.",
  draft_text_too_long: "The reply is too long (4000 characters max).",
  illegal_draft_move: "That move is not allowed from the draft's current status. Refresh the queue.",
  support_draft_changed: "Someone else changed this draft. Refresh the queue.",
  support_draft_insert_failed: "Could not save the draft. Nothing was filed.",
  support_draft_link_failed: "Draft saved, but linking its decision failed.",
  support_bell_failed: "Draft saved, but the bell note failed.",
  support_decision_move_failed: "Could not update the decision log, so nothing changed.",
  support_draft_move_failed: "Could not update the draft.",
  support_draft_read_failed: "Could not read the draft.",
  support_failed: "Support drafts hit an unexpected error.",
};

/** Plain words for a pulse mode:"support" response. */
export function supportMessage(res, status) {
  if (res && res.error && SUPPORT_ERRORS[res.error]) return SUPPORT_ERRORS[res.error];
  if (res && res.ok) return "Done.";
  if (status === 401) return "Sign in as an admin first.";
  if (status === 403) return "Admins only.";
  if (status === 404) return "Support drafts are not deployed yet.";
  return "Support drafts are unavailable right now.";
}

/** POST { mode:"support", action, ...body } to brain-ebay-pulse. Returns { ok, data, message }. Never retries. */
export async function invokeSupport(action, body = {}) {
  try {
    const sb = getSb();
    if (!sb?.functions) return { ok: false, data: null, message: supportMessage(null) };
    const { data, error } = await sb.functions.invoke(PULSE_FN, { body: { ...body, mode: "support", action } });
    if (!error) {
      const res = data && typeof data === "object" ? data : null;
      const ok = Boolean(res && res.ok !== false && !res.error);
      return { ok, data: res, message: supportMessage(res, 200) };
    }
    const ctx = error.context;
    let res = null;
    if (ctx && typeof ctx.json === "function") res = await ctx.json().catch(() => null);
    return { ok: false, data: res, message: supportMessage(res, ctx?.status) };
  } catch (err) {
    console.debug("[brain] support unavailable:", err);
    return { ok: false, data: null, message: supportMessage(null) };
  }
}

/** Open drafts: view first, then table fallback (NOT is_test). Returns { rows, missing, error }. */
export async function loadQueue() {
  const sb = getSb();
  if (!sb?.from) return { rows: [], missing: false, error: "no_client" };
  const v = await sb.from(QUEUE_VIEW).select(COLS).order("created_at", { ascending: false }).limit(QUEUE_LIMIT);
  if (!v.error) return { rows: v.data || [], missing: false, error: null };
  if (!isMissingRelation(v.error)) return { rows: [], missing: false, error: v.error.message || "read_failed" };
  const t = await sb.from(TABLE).select(COLS)
    .eq("is_test", false).in("status", OPEN_STATUSES)
    .order("created_at", { ascending: false }).limit(QUEUE_LIMIT);
  if (!t.error) return { rows: t.data || [], missing: false, error: null };
  if (isMissingRelation(t.error)) return { rows: [], missing: true, error: null };
  return { rows: [], missing: false, error: t.error.message || "read_failed" };
}

function fmtWhen(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET";
}

function chip(label) {
  return '<span class="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-700">' + escHtml(label) + "</span>";
}

function card(row, gate) {
  const id = escHtml(row.id);
  const approved = row.status === "approved";
  const canSendRow = sendAllowed(row, gate);
  const refs = [
    row.order_ref ? chip("Order " + row.order_ref) : "",
    row.sku ? chip("SKU " + row.sku) : "",
    row.item_id ? chip("Item " + row.item_id) : "",
    row.conversation_id ? chip("Conv " + row.conversation_id) : chip("No conversation id"),
  ].join(" ");
  return '<article data-draft="' + id + '" class="space-y-2 rounded-xl border ' + (approved ? "border-emerald-300" : "border-gray-200") + ' p-3">' +
    '<div class="flex flex-wrap items-center gap-2 text-xs">' +
    '<span class="rounded px-1.5 py-0.5 font-semibold ' + (approved ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900") + '">' + escHtml(row.status) + "</span>" +
    '<span class="text-gray-500">' + escHtml(fmtWhen(row.created_at)) + "</span>" + refs + "</div>" +
    '<details class="text-sm"><summary class="cursor-pointer text-xs text-gray-600">Buyer message</summary>' +
    '<p class="mt-1 whitespace-pre-wrap break-words rounded bg-gray-50 p-2 text-sm text-gray-800">' + escHtml(row.buyer_text) + "</p></details>" +
    (row.error ? '<p class="text-xs text-amber-800">Note: ' + escHtml(row.error) + "</p>" : "") +
    '<label class="block text-xs font-semibold text-gray-700">Reply draft' +
    '<textarea data-draft-text rows="6" maxlength="' + MAX_DRAFT + '" class="mt-1 w-full rounded-lg border border-gray-300 p-2 text-sm font-normal"' +
    (approved ? " readonly" : "") + ">" + escHtml(row.draft_text || "") + "</textarea></label>" +
    '<div class="flex flex-wrap gap-2">' +
    (approved ? "" : '<button type="button" data-act="approve" class="min-h-[44px] rounded-lg bg-black px-4 text-sm font-semibold text-white disabled:opacity-50">Approve</button>') +
    (canSendRow ? '<button type="button" data-act="send" class="min-h-[44px] rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50">Send</button>' : "") +
    '<button type="button" data-act="copy" class="min-h-[44px] rounded-lg border border-gray-300 px-4 text-sm font-semibold disabled:opacity-50">Copy</button>' +
    '<button type="button" data-act="reject" class="min-h-[44px] rounded-lg border border-red-300 px-4 text-sm font-semibold text-red-700 disabled:opacity-50">Reject</button>' +
    "</div>" +
    '<p data-card-msg class="text-xs text-gray-600" aria-live="polite"></p>' +
    "</article>";
}

async function toClipboard(text) {
  try {
    if (navigator?.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch (err) {
    console.debug("[brain] clipboard failed:", err);
  }
  return false;
}

export async function mount(panel) {
  if (!panel) return;
  panel.innerHTML =
    '<div class="space-y-4">' +
    '<p class="text-xs text-gray-600">Paste a buyer message to get a draft reply. Approve, edit, or Copy it into eBay yourself. Nothing here messages a buyer.</p>' +
    '<form data-support-form class="space-y-2 rounded-xl border border-gray-200 p-3">' +
    '<label class="block text-xs font-semibold text-gray-700">Buyer message' +
    '<textarea data-f="buyer_text" rows="4" maxlength="' + MAX_BUYER + '" required class="mt-1 w-full rounded-lg border border-gray-300 p-2 text-sm font-normal" placeholder="Paste the buyer\'s message"></textarea></label>' +
    '<div class="grid grid-cols-2 gap-2">' +
    '<label class="text-xs text-gray-700">Order ref (optional)<input data-f="order_ref" type="text" maxlength="80" autocomplete="off" class="mt-1 min-h-[40px] w-full rounded-lg border border-gray-300 px-2 text-sm"></label>' +
    '<label class="text-xs text-gray-700">SKU (optional)<input data-f="sku" type="text" maxlength="60" autocomplete="off" class="mt-1 min-h-[40px] w-full rounded-lg border border-gray-300 px-2 text-sm"></label>' +
    '<label class="text-xs text-gray-700">Item id (optional)<input data-f="item_id" type="text" maxlength="60" autocomplete="off" class="mt-1 min-h-[40px] w-full rounded-lg border border-gray-300 px-2 text-sm"></label>' +
    '<label class="text-xs text-gray-700">Conversation id (optional)<input data-f="conversation_id" type="text" maxlength="120" autocomplete="off" class="mt-1 min-h-[40px] w-full rounded-lg border border-gray-300 px-2 text-sm"></label>' +
    "</div>" +
    '<button data-support-submit type="submit" class="min-h-[44px] rounded-lg bg-black px-4 text-sm font-semibold text-white disabled:opacity-50">Draft reply</button>' +
    '<p data-support-msg class="text-xs text-gray-600" aria-live="polite"></p>' +
    "</form>" +
    '<div class="flex items-center justify-between"><h2 class="text-sm font-bold">Open drafts</h2>' +
    '<button type="button" data-support-refresh class="min-h-[36px] rounded-lg border border-gray-300 px-3 text-xs font-semibold">Refresh</button></div>' +
    '<div data-support-queue class="space-y-3"></div>' +
    '<div data-support-copied class="hidden space-y-1 rounded-xl border border-gray-200 bg-gray-50 p-3">' +
    '<p class="text-xs font-semibold text-gray-700">Last copied reply (select it if the clipboard was blocked)</p>' +
    '<textarea data-copied-text rows="5" readonly class="w-full rounded-lg border border-gray-300 p-2 text-sm"></textarea></div>' +
    "</div>";

  const form = panel.querySelector("[data-support-form]");
  const formMsg = panel.querySelector("[data-support-msg]");
  const submit = panel.querySelector("[data-support-submit]");
  const queue = panel.querySelector("[data-support-queue]");
  const copiedBox = panel.querySelector("[data-support-copied]");
  const copiedText = panel.querySelector("[data-copied-text]");
  const field = (k) => panel.querySelector('[data-f="' + k + '"]');

  async function refresh() {
    queue.innerHTML = '<p class="text-xs text-gray-500">Loading…</p>';
    const [{ rows, missing, error }, gate] = await Promise.all([loadQueue(), loadSendGate()]);
    if (missing) return renderEmpty(queue, { waitsOnPlan: 12, detail: "Support drafts light up once the support table is applied." });
    if (error) return renderEmpty(queue, { title: "Could not load the queue.", detail: error });
    if (!rows.length) return renderEmpty(queue, { title: "No open drafts", detail: "Paste a buyer message above to start one." });
    queue.innerHTML = rows.map((row) => card(row, gate)).join("");
  }

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const buyer = String(field("buyer_text").value || "").trim();
    if (!buyer) { formMsg.textContent = SUPPORT_ERRORS.buyer_text_required; return; }
    const body = { buyer_text: buyer.slice(0, MAX_BUYER) };
    for (const k of ["order_ref", "sku", "item_id", "conversation_id"]) {
      const v = String(field(k).value || "").trim();
      if (v) body[k] = v;
    }
    submit.disabled = true;
    formMsg.textContent = "Drafting…";
    const res = await invokeSupport("paste", body);
    submit.disabled = false;
    if (res.ok) {
      form.reset();
      const tpl = res.data && res.data.template ? " (" + res.data.template + ")" : "";
      const hand = res.data && res.data.hand_off ? " Flagged for you to handle." : "";
      formMsg.textContent = "Draft ready" + tpl + "." + hand;
      await refresh();
    } else {
      formMsg.textContent = res.message;
    }
  });

  panel.querySelector("[data-support-refresh]").addEventListener("click", () => refresh());

  queue.addEventListener("click", async (ev) => {
    const btn = ev.target instanceof Element ? ev.target.closest("[data-act]") : null;
    if (!btn) return;
    const art = btn.closest("[data-draft]");
    if (!art) return;
    const act = btn.getAttribute("data-act");
    const draftId = art.getAttribute("data-draft");
    const msg = art.querySelector("[data-card-msg]");
    const ta = art.querySelector("[data-draft-text]");
    const text = String(ta?.value || "").trim();
    if ((act === "approve" || act === "copy") && !text) { msg.textContent = SUPPORT_ERRORS.draft_text_empty; return; }
    if (act === "reject" && !window.confirm("Reject this draft?")) return;
    if (act === "send") {
      if (!window.confirm("Send this approved reply to the buyer on eBay? This can't be undone.")) return;
      for (const b of art.querySelectorAll("button")) b.disabled = true;
      msg.textContent = "Sending…";
      const sent = await invokeSafeAct({ mode: "support_send", draft_id: draftId });
      if (!sent.ok) {
        msg.textContent = (sent.data && SEND_ERRORS[sent.data.error]) || sent.message;
        for (const b of art.querySelectorAll("button")) b.disabled = false;
        return;
      }
      await refresh();
      return;
    }
    const body = { draft_id: draftId };
    if ((act === "approve" || act === "copy") && ta && !ta.readOnly) body.draft_text = text.slice(0, MAX_DRAFT);
    for (const b of art.querySelectorAll("button")) b.disabled = true;
    msg.textContent = act === "copy" ? "Copying…" : act === "approve" ? "Approving…" : "Rejecting…";
    const res = await invokeSupport(act, body);
    if (!res.ok) {
      msg.textContent = res.message;
      for (const b of art.querySelectorAll("button")) b.disabled = false;
      return;
    }
    if (act === "copy") {
      const out = typeof res.data?.draft_text === "string" && res.data.draft_text ? res.data.draft_text : text;
      const okClip = await toClipboard(out);
      copiedText.value = out;
      copiedBox.classList.remove("hidden");
      if (!okClip) copiedText.select();
    }
    await refresh();
  });

  await refresh();
}
