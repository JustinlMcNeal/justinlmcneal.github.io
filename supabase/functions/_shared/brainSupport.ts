// KK Brain support drafts — DB wrapper (brain/12-support-drafts phase 6).
// Wraps the pure template core (brainSupportCore.ts) with Supabase reads/writes for
// brain-ebay-pulse mode:"support" (actions paste | approve | reject | copy).
// Light class: never checks the kill switch / acts_enabled, never calls a marketplace,
// never sends a buyer message. Phase 9 adds a read-only, runtime-gated Message API ingest (no send client).
// PII lock: buyer_text lives ONLY on the brain_support_drafts row (admin desk). Decision
// proposal/rationale and bell title/detail/payload carry draft id + template name + status only.
// Decision map (README "Decisions / locked"):
//   paste  -> insertDecision proposed (lever support, usage_class light,
//             dedupe_key support:<platform>:<external_id|draft_id>)
//   approve (draft)    -> decision proposed->approved      + draft approved
//   reject  (draft)    -> decision proposed->dismissed     + draft rejected
//   reject  (approved) -> decision approved->failed        + draft rejected
//   copy    (draft)    -> decision proposed->dismissed     + draft copied   (note clipboard_copy)
//   copy    (approved) -> decision approved->inconclusive  + draft copied   (note clipboard_copy)
// Decision statuses come only from brainLogCore LEGAL_MOVES via transitionDecision.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildDraft, sanitizeFiller, type OrderContext, type TemplateName } from "./brainSupportCore.ts";
import { insertDecision, transitionDecision } from "./brainLog.ts";
import type { DecisionStatus } from "./brainLogCore.ts";
import { easternDateKey } from "./brainPulseUtils.ts";

export type SupportAction = "paste" | "approve" | "reject" | "copy";
export const SUPPORT_ACTIONS: readonly SupportAction[] = ["paste", "approve", "reject", "copy"];

export type DraftStatus = "draft" | "approved" | "sent" | "copied" | "rejected" | "expired";

const LOG_PREFIX = "[brain-support]";
const SUPPORT_URL = "/pages/admin/brain.html#support";
const MAX_BUYER_TEXT = 8000;
const MAX_DRAFT_TEXT = 4000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class SupportError extends Error {
  code: string;
  http: number;
  extra: Record<string, unknown>;
  constructor(code: string, http: number, message?: string, extra: Record<string, unknown> = {}) {
    super(message || code);
    this.code = code;
    this.http = http;
    this.extra = extra;
  }
}

function errText(e: unknown): string {
  if (!e) return "unknown error";
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e && "message" in e) return String((e as { message?: unknown }).message);
  return String(e);
}

/** Short, safe id-ish value (order refs, skus, item / conversation ids). Empty => null. */
export function cleanRef(v: unknown, maxLen = 120): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const s = String(v).trim().replace(/[^A-Za-z0-9_\-.:]/g, "").slice(0, maxLen);
  return s || null;
}

// ---------------------------------------------------------------
// Order context (Phase-1 safe columns only; never buyer email / street address)
// ---------------------------------------------------------------

/** label_status (fulfillment_shipments via v_order_summary_plus) -> core fulfillment_status. */
export function fulfillmentFromLabel(labelStatus: unknown): string | null {
  const s = typeof labelStatus === "string" ? labelStatus.trim().toLowerCase() : "";
  if (!s) return null;
  if (s === "shipped" || s === "delivered") return "SHIPPED";
  if (s === "label_purchased") return "IN_PROGRESS";
  if (s === "pending") return "NOT_STARTED";
  return null;
}

/** Candidate keys for an order ref: "EBAY-<id>", "ebay_api_<id>", or a bare eBay order id. */
export function orderRefCandidates(orderRef: string): { kk: string[]; session: string[] } {
  const raw = orderRef.trim();
  const bare = raw.replace(/^EBAY-/i, "").replace(/^ebay_api_/i, "").replace(/^ebay_/i, "");
  const kk = [...new Set([raw, "EBAY-" + bare])];
  const session = [...new Set([raw, "ebay_api_" + bare, "ebay_" + bare])];
  return { kk, session };
}

export type LoadedOrderContext = {
  context: OrderContext & Record<string, unknown>;
  found: boolean;
  read_errors: string[];
};

/**
 * Loads Phase-1 columns for one order. Fail-open: any read error => empty context
 * (draft still gets written with a generic greeting). Never selects email / street_address.
 */
export async function loadOrderContext(
  sb: SupabaseClient,
  orderRef: string | null,
  sku: string | null,
): Promise<LoadedOrderContext> {
  const out: LoadedOrderContext = { context: {}, found: false, read_errors: [] };
  if (!orderRef) {
    if (sku) out.context.variant_sku = sku;
    return out;
  }
  const { kk, session } = orderRefCandidates(orderRef);
  const ORDER_COLS = "stripe_checkout_session_id, kk_order_id, first_name, city, state, country, order_date, " +
    "total_paid_cents, subtotal_paid_cents, tax_cents, shipping_paid_cents, total_items";
  let order: Record<string, unknown> | null = null;
  try {
    const byKk = await sb.from("orders_raw").select(ORDER_COLS).in("kk_order_id", kk).limit(1);
    if (byKk.error) out.read_errors.push("orders_raw:" + byKk.error.message);
    order = ((byKk.data as Record<string, unknown>[] | null) ?? [])[0] ?? null;
    if (!order) {
      const bySess = await sb.from("orders_raw").select(ORDER_COLS).in("stripe_checkout_session_id", session).limit(1);
      if (bySess.error) out.read_errors.push("orders_raw:" + bySess.error.message);
      order = ((bySess.data as Record<string, unknown>[] | null) ?? [])[0] ?? null;
    }
  } catch (e) {
    out.read_errors.push("orders_raw:" + errText(e));
  }
  if (!order) {
    if (sku) out.context.variant_sku = sku;
    return out;
  }
  out.found = true;
  const sessionId = String(order.stripe_checkout_session_id ?? "");
  const ctx: OrderContext & Record<string, unknown> = {
    first_name: (order.first_name as string) || null,
    kk_order_id: (order.kk_order_id as string) || null,
    order_date: (order.order_date as string) || null,
    total_items: typeof order.total_items === "number" ? order.total_items : null,
    city: (order.city as string) || null,
    state: (order.state as string) || null,
    country: (order.country as string) || null,
    total_paid_cents: order.total_paid_cents ?? null,
    subtotal_paid_cents: order.subtotal_paid_cents ?? null,
    tax_cents: order.tax_cents ?? null,
    shipping_paid_cents: order.shipping_paid_cents ?? null,
  };

  if (sessionId) {
    try {
      const li = await sb
        .from("line_items_raw")
        .select("product_id, product_name, variant, variant_sku, variant_title, quantity, unit_price_cents, post_discount_unit_price_cents")
        .eq("stripe_checkout_session_id", sessionId)
        .limit(20);
      if (li.error) out.read_errors.push("line_items_raw:" + li.error.message);
      const lines = (li.data as Record<string, unknown>[] | null) ?? [];
      const pick = (sku ? lines.find((l) => l.variant_sku === sku || l.product_id === sku) : null) ?? lines[0] ?? null;
      if (pick) {
        ctx.product_name = (pick.product_name as string) || null;
        ctx.variant_title = (pick.variant_title as string) || (pick.variant as string) || null;
        ctx.variant_sku = (pick.variant_sku as string) || sku || null;
        ctx.quantity = typeof pick.quantity === "number" ? pick.quantity : null;
      } else if (sku) {
        ctx.variant_sku = sku;
      }
      ctx.line_items = lines.map((l) => ({
        product_id: l.product_id ?? null,
        product_name: l.product_name ?? null,
        variant_sku: l.variant_sku ?? null,
        variant_title: l.variant_title ?? null,
        quantity: l.quantity ?? null,
        unit_price_cents: l.unit_price_cents ?? null,
        post_discount_unit_price_cents: l.post_discount_unit_price_cents ?? null,
      }));
    } catch (e) {
      out.read_errors.push("line_items_raw:" + errText(e));
    }
    try {
      const sum = await sb
        .from("v_order_summary_plus")
        .select("label_status, refund_status")
        .eq("stripe_checkout_session_id", sessionId)
        .limit(1);
      if (sum.error) out.read_errors.push("v_order_summary_plus:" + sum.error.message);
      const row = ((sum.data as Record<string, unknown>[] | null) ?? [])[0];
      if (row) {
        ctx.label_status = row.label_status ?? null;
        ctx.refund_status = row.refund_status ?? null;
        ctx.fulfillment_status = fulfillmentFromLabel(row.label_status);
      }
    } catch (e) {
      out.read_errors.push("v_order_summary_plus:" + errText(e));
    }
  }
  out.context = ctx;
  return out;
}

// ---------------------------------------------------------------
// Push (best-effort; failure never drops the draft)
// ---------------------------------------------------------------

export type SupportPushResult = { attempted: boolean; skipped?: string; sent?: number | null; push_error?: string };

async function sendSupportPush(
  sb: SupabaseClient,
  supabaseUrl: string,
  cronSecret: string | undefined,
  draftId: string,
  template: TemplateName,
  handOff: boolean,
  isTest: boolean,
): Promise<SupportPushResult> {
  if (isTest) return { attempted: false, skipped: "is_test" };
  try {
    const { data: pref, error: prefErr } = await sb
      .from("brain_push_prefs")
      .select("enabled")
      .eq("theme", "support")
      .maybeSingle();
    if (prefErr) return { attempted: false, skipped: "prefs_unavailable" };
    if ((pref as { enabled?: unknown } | null)?.enabled !== true) return { attempted: false, skipped: "theme_disabled" };
    if (!cronSecret) return { attempted: false, push_error: "cron_secret_missing" };
    const res = await fetch(supabaseUrl + "/functions/v1/send-push-notification", {
      method: "POST",
      headers: { "content-type": "application/json", "x-cron-secret": cronSecret },
      body: JSON.stringify({
        title: handOff ? "KK Brain — buyer message needs you" : "KK Brain — support draft ready",
        body: "Draft " + draftId.slice(0, 8) + " (" + template + ") is waiting in Brain #support.",
        url: SUPPORT_URL,
        tag: "brain-support-" + draftId,
        target: "admin",
        theme: "support",
      }),
    });
    let payload: Record<string, unknown> = {};
    try {
      payload = (await res.json()) as Record<string, unknown>;
    } catch {
      // non-JSON; status is enough
    }
    if (!res.ok) {
      const msg = "http_" + res.status + (typeof payload.error === "string" ? ":" + payload.error : "");
      console.error(LOG_PREFIX, "support_push_failed", msg);
      return { attempted: true, push_error: msg };
    }
    const sent = typeof payload.sent === "number" ? payload.sent : null;
    if (typeof payload.skipped === "string") return { attempted: true, sent, skipped: payload.skipped };
    return { attempted: true, sent };
  } catch (e) {
    const msg = errText(e);
    console.error(LOG_PREFIX, "support_push_failed", msg);
    return { attempted: true, push_error: msg };
  }
}

// ---------------------------------------------------------------
// paste
// ---------------------------------------------------------------

export type PasteInput = {
  buyer_text: string;
  conversation_id?: string | null;
  order_ref?: string | null;
  sku?: string | null;
  item_id?: string | null;
  external_id?: string | null;
  is_test?: boolean;
  platform?: string | null;
  source?: "paste" | "api";
};

export function parsePasteBody(body: Record<string, unknown>): PasteInput {
  const buyerText = typeof body.buyer_text === "string" ? body.buyer_text.trim() : "";
  if (!buyerText) throw new SupportError("buyer_text_required", 400);
  if (buyerText.length > MAX_BUYER_TEXT) throw new SupportError("buyer_text_too_long", 400);
  return {
    buyer_text: buyerText,
    conversation_id: cleanRef(body.conversation_id),
    order_ref: cleanRef(body.order_ref, 80),
    sku: cleanRef(body.sku, 60),
    item_id: cleanRef(body.item_id, 60),
    is_test: body.is_test === true,
    platform: "ebay",
    source: "paste",
  };
}

export type PasteResult = {
  draft_id: string;
  template: TemplateName;
  hand_off: boolean;
  order_found: boolean;
  order_read_errors: string[];
  decision_id: string | null;
  decision_created: boolean;
  dedupe_key: string;
  notification_id: string | null;
  push: SupportPushResult;
  is_test: boolean;
};

/**
 * paste: order context -> template -> draft row -> proposed decision -> support/action bell -> push.
 * Draft row is written first so a later failure never loses the buyer message; the failing step
 * is recorded on draft.error (code only) and surfaced as SupportError (500) with draft_id.
 */
export async function createSupportDraft(
  sb: SupabaseClient,
  input: PasteInput,
  opts: { supabaseUrl: string; cronSecret?: string; actor?: string },
): Promise<PasteResult> {
  const platform = input.platform || "ebay";
  const isTest = input.is_test === true;
  const loaded = await loadOrderContext(sb, input.order_ref ?? null, input.sku ?? null);
  const draft = buildDraft(input.buyer_text, loaded.context);
  const orderContext: Record<string, unknown> = {
    ...loaded.context,
    template: draft.template,
    hand_off: draft.hand_off,
    order_found: loaded.found,
  };

  const ins = await sb
    .from("brain_support_drafts")
    .insert({
      source: input.source || "paste",
      platform,
      external_id: input.external_id ?? null,
      conversation_id: input.conversation_id ?? null,
      item_id: input.item_id ?? null,
      order_ref: input.order_ref ?? null,
      sku: input.sku ?? null,
      buyer_text: input.buyer_text,
      draft_text: draft.draft_text,
      order_context: orderContext,
      status: "draft",
      is_test: isTest,
    })
    .select("id")
    .single();
  if (ins.error || !ins.data) {
    throw new SupportError("support_draft_insert_failed", 500, errText(ins.error));
  }
  const draftId = (ins.data as { id: string }).id;
  const dedupeKey = "support:" + platform + ":" + (input.external_id || draftId);
  const issueKey = "support-" + draftId;

  const fail = async (code: string, e: unknown, extra: Record<string, unknown> = {}): Promise<never> => {
    const msg = errText(e);
    console.error(LOG_PREFIX, code, msg);
    await sb.from("brain_support_drafts").update({ error: code }).eq("id", draftId);
    throw new SupportError(code, 500, msg, { draft_id: draftId, ...extra });
  };

  let decisionId: string | null = null;
  let decisionCreated = false;
  try {
    const res = await insertDecision(sb, {
      actor: opts.actor || "support",
      lever: "support",
      usage_class: "light",
      status: "proposed",
      platform,
      sku: input.sku ?? null,
      dedupe_key: dedupeKey,
      issue_key: issueKey,
      proposal: "Review support draft " + draftId + " (template " + draft.template + ")",
      rationale: "template=" + draft.template + " draft_id=" + draftId,
      policy_flags: { source: input.source || "paste", propose_only: true, hand_off: draft.hand_off, draft_id: draftId },
      is_test: isTest,
    });
    decisionId = res.id;
    decisionCreated = res.created;
  } catch (e) {
    await fail("support_decision_failed", e);
  }

  {
    const { error } = await sb.from("brain_support_drafts").update({ decision_id: decisionId }).eq("id", draftId);
    if (error) await fail("support_draft_link_failed", error, { decision_id: decisionId });
  }

  const etDate = easternDateKey();
  const bellKey = etDate + (isTest ? "-smoke" : "") + ":" + issueKey;
  const tplLabel = sanitizeFiller(draft.template, 30);
  const bell = await sb
    .from("brain_notifications")
    .upsert({
      dedupe_key: bellKey,
      theme: "support",
      severity: "action",
      sku: input.sku ?? null,
      title: draft.hand_off ? "Buyer message needs you (" + tplLabel + ")" : "Support draft ready (" + tplLabel + ")",
      detail: "Draft " + draftId.slice(0, 8) + " · template " + tplLabel + " · status draft. Open Brain #support to review.",
      propose: draft.hand_off
        ? "Hand-off cue detected: take this one yourself. Approve, edit, copy, or reject the draft."
        : "Approve, edit, copy, or reject the draft. Nothing sends automatically.",
      created_for_date: etDate,
      decision_id: decisionId,
      payload: {
        item_id: issueKey,
        draft_id: draftId,
        template: draft.template,
        hand_off: draft.hand_off,
        propose_only: true,
        source: input.source || "paste",
        url: SUPPORT_URL,
        is_test: isTest,
      },
    }, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("id");
  if (bell.error) await fail("support_bell_failed", bell.error, { decision_id: decisionId });
  let notificationId: string | null = ((bell.data as { id: string }[] | null) ?? [])[0]?.id ?? null;
  if (!notificationId) {
    const again = await sb.from("brain_notifications").select("id").eq("dedupe_key", bellKey).maybeSingle();
    notificationId = (again.data as { id?: string } | null)?.id ?? null;
  }
  if (notificationId) {
    const { error } = await sb.from("brain_support_drafts").update({ notification_id: notificationId }).eq("id", draftId);
    if (error) console.error(LOG_PREFIX, "support_notification_link_failed", error.message);
  }

  const push = await sendSupportPush(sb, opts.supabaseUrl, opts.cronSecret, draftId, draft.template, draft.hand_off, isTest);

  return {
    draft_id: draftId,
    template: draft.template,
    hand_off: draft.hand_off,
    order_found: loaded.found,
    order_read_errors: loaded.read_errors,
    decision_id: decisionId,
    decision_created: decisionCreated,
    dedupe_key: dedupeKey,
    notification_id: notificationId,
    push,
    is_test: isTest,
  };
}

// ---------------------------------------------------------------
// approve / reject / copy
// ---------------------------------------------------------------

type MoveRule = { draftTo: DraftStatus; decisionFrom: DecisionStatus; decisionTo: DecisionStatus; note: string };

/** README decision map. Returns null for an illegal (action, current draft status) pair. */
export function supportMove(action: SupportAction, draftStatus: string): MoveRule | null {
  if (action === "approve" && draftStatus === "draft") {
    return { draftTo: "approved", decisionFrom: "proposed", decisionTo: "approved", note: "support_approve" };
  }
  if (action === "reject" && draftStatus === "draft") {
    return { draftTo: "rejected", decisionFrom: "proposed", decisionTo: "dismissed", note: "support_reject" };
  }
  if (action === "reject" && draftStatus === "approved") {
    return { draftTo: "rejected", decisionFrom: "approved", decisionTo: "failed", note: "support_reject" };
  }
  if (action === "copy" && draftStatus === "draft") {
    return { draftTo: "copied", decisionFrom: "proposed", decisionTo: "dismissed", note: "clipboard_copy" };
  }
  if (action === "copy" && draftStatus === "approved") {
    return { draftTo: "copied", decisionFrom: "approved", decisionTo: "inconclusive", note: "clipboard_copy" };
  }
  return null;
}

export type MoveResult = {
  draft_id: string;
  from: string;
  to: DraftStatus;
  decision_id: string | null;
  decision_move: { from: DecisionStatus; to: DecisionStatus } | null;
  draft_text?: string | null;
};

/**
 * approve | reject | copy on one draft. Body: { draft_id, draft_text?, note? }.
 * draft_text (edited reply) is accepted on approve/copy and saved with the status move.
 * Decision move runs first (brainLog guard rejects illegal moves); the draft update is
 * conditional on the status it read so a concurrent click cannot double-move.
 */
export async function moveSupportDraft(
  sb: SupabaseClient,
  action: Exclude<SupportAction, "paste">,
  body: Record<string, unknown>,
  adminUserId: string | null,
): Promise<MoveResult> {
  const draftId = typeof body.draft_id === "string" ? body.draft_id.trim() : "";
  if (!UUID_RE.test(draftId)) throw new SupportError("draft_id_required", 400);
  let editedText: string | null = null;
  if (typeof body.draft_text === "string" && (action === "approve" || action === "copy")) {
    editedText = body.draft_text.replace(/\r\n/g, "\n").trim();
    if (!editedText) throw new SupportError("draft_text_empty", 400);
    if (editedText.length > MAX_DRAFT_TEXT) throw new SupportError("draft_text_too_long", 400);
  }
  const note = typeof body.note === "string" ? sanitizeFiller(body.note, 200) : "";

  const { data, error } = await sb
    .from("brain_support_drafts")
    .select("id, status, decision_id, draft_text")
    .eq("id", draftId)
    .maybeSingle();
  if (error) throw new SupportError("support_draft_read_failed", 500, error.message);
  if (!data) throw new SupportError("draft_not_found", 404);
  const row = data as { id: string; status: string; decision_id: string | null; draft_text: string | null };

  const rule = supportMove(action, row.status);
  if (!rule) {
    throw new SupportError("illegal_draft_move", 409, action + " not allowed from " + row.status, {
      draft_id: draftId,
      status: row.status,
    });
  }

  let decisionMove: { from: DecisionStatus; to: DecisionStatus } | null = null;
  if (row.decision_id) {
    try {
      const moved = await transitionDecision(sb, row.decision_id, rule.decisionTo, rule.note + (note ? ": " + note : ""));
      decisionMove = { from: moved.from, to: moved.to };
    } catch (e) {
      throw new SupportError("support_decision_move_failed", 409, errText(e), {
        draft_id: draftId,
        decision_id: row.decision_id,
        expected_from: rule.decisionFrom,
      });
    }
  }

  const patch: Record<string, unknown> = { status: rule.draftTo, status_note: rule.note + (note ? ": " + note : "") };
  if (editedText !== null) patch.draft_text = editedText;
  if (rule.draftTo === "approved") patch.approved_by = adminUserId;
  const upd = await sb
    .from("brain_support_drafts")
    .update(patch)
    .eq("id", draftId)
    .eq("status", row.status)
    .select("id, draft_text");
  if (upd.error) {
    throw new SupportError("support_draft_move_failed", 500, upd.error.message, {
      draft_id: draftId,
      decision_id: row.decision_id,
      decision_move: decisionMove,
    });
  }
  const updRows = (upd.data as { id: string; draft_text: string | null }[] | null) ?? [];
  if (updRows.length === 0) {
    throw new SupportError("support_draft_changed", 409, "draft status changed during " + action, {
      draft_id: draftId,
      decision_id: row.decision_id,
      decision_move: decisionMove,
    });
  }

  const out: MoveResult = {
    draft_id: draftId,
    from: row.status,
    to: rule.draftTo,
    decision_id: row.decision_id,
    decision_move: decisionMove,
  };
  if (action === "copy") out.draft_text = updRows[0].draft_text ?? row.draft_text;
  return out;
}

export function isSupportAction(v: unknown): v is SupportAction {
  return typeof v === "string" && (SUPPORT_ACTIONS as readonly string[]).includes(v);
}

// ---------------------------------------------------------------
// ingest (brain/12-support-drafts phase 9) — runtime-gated, read-only
// ---------------------------------------------------------------
// README phase 8: can_read=false (commerce.message scope absent on the eBay app/token).
// Flip SUPPORT_CAN_READ only after a gated re-check proves the CAPABILITY.md read probe returns 200,
// then redeploy pulse (gated phase 12). While false, ingest refuses BEFORE reading a token or calling eBay.
// Read-only: one GET of the Message API conversation list, then each new buyer message goes through the
// SAME paste path (createSupportDraft, source "api"), persisting conversation_id and deduped on
// (platform, external_id = Message API messageId). Never sends, never subscribes a webhook topic, no cron.
export const SUPPORT_CAN_READ = false;
export const SUPPORT_CAN_READ_REASON =
  "can_read=false: commerce.message scope is absent on the eBay app/token (README phase 8). Paste buyer messages into Brain #support instead.";
const MESSAGE_API_CONVERSATIONS = "https://api.ebay.com/commerce/message/v1/conversation";
const INGEST_MAX = 25;

export type IngestCandidate = {
  external_id: string;
  conversation_id: string;
  item_id: string | null;
  buyer_text: string;
};

/**
 * Pure: Message API conversation-list JSON -> new-message candidates. Skips rows missing a conversation id,
 * message id, or text; skips latest messages sent by the seller (when sellerUsername is given); dedupes the page.
 */
export function parseConversationPage(page: unknown, opts: { sellerUsername?: string | null } = {}): IngestCandidate[] {
  const convs = page && typeof page === "object" && Array.isArray((page as { conversations?: unknown }).conversations)
    ? (page as { conversations: unknown[] }).conversations
    : [];
  const seller = (opts.sellerUsername || "").trim().toLowerCase();
  const seen = new Set<string>();
  const out: IngestCandidate[] = [];
  for (const raw of convs) {
    if (!raw || typeof raw !== "object") continue;
    const c = raw as Record<string, unknown>;
    const conversationId = cleanRef(c.conversationId);
    const latest = c.latestMessage && typeof c.latestMessage === "object" ? (c.latestMessage as Record<string, unknown>) : null;
    if (!conversationId || !latest) continue;
    const messageId = cleanRef(latest.messageId);
    const text = typeof latest.messageBody === "string" ? latest.messageBody.trim().slice(0, MAX_BUYER_TEXT) : "";
    if (!messageId || !text) continue;
    const sender = typeof latest.senderUsername === "string" ? latest.senderUsername.trim().toLowerCase() : "";
    if (seller && sender === seller) continue;
    if (seen.has(messageId)) continue;
    seen.add(messageId);
    const refType = typeof c.referenceType === "string" ? c.referenceType.toUpperCase() : "";
    out.push({
      external_id: messageId,
      conversation_id: conversationId,
      item_id: refType === "LISTING" ? cleanRef(c.referenceId, 60) : null,
      buyer_text: text,
    });
  }
  return out;
}

export type IngestResult = {
  polled: number;
  candidates: number;
  skipped_existing: number;
  created: { draft_id: string; template: TemplateName; hand_off: boolean }[];
  errors: string[];
};

/**
 * ingest: runtime-gated by SUPPORT_CAN_READ (README can_read). False => SupportError can_read_false (409)
 * with a plain reason, before any token read or network call. True => one read-only GET, then createSupportDraft.
 */
export async function ingestSupportMessages(
  sb: SupabaseClient,
  opts: {
    supabaseUrl: string;
    cronSecret?: string;
    getToken: () => Promise<string>;
    canRead?: boolean;
    limit?: number;
    sellerUsername?: string | null;
    fetchImpl?: typeof fetch;
  },
): Promise<IngestResult> {
  const canRead = opts.canRead ?? SUPPORT_CAN_READ;
  if (!canRead) throw new SupportError("can_read_false", 409, SUPPORT_CAN_READ_REASON, { ingested: 0 });
  const limit = Math.max(1, Math.min(INGEST_MAX, Math.floor(Number(opts.limit) || 10)));
  const token = await opts.getToken();
  const doFetch = opts.fetchImpl ?? fetch;
  const res = await doFetch(MESSAGE_API_CONVERSATIONS + "?conversation_type=FROM_MEMBERS&limit=" + limit, {
    method: "GET",
    headers: { Authorization: "Bearer " + token, Accept: "application/json", "X-EBAY-C-MARKETPLACE-ID": "EBAY_US" },
  });
  if (!res.ok) {
    let errorId = "";
    try {
      const j = await res.json() as { errors?: { errorId?: unknown }[] };
      errorId = String(j?.errors?.[0]?.errorId ?? "");
    } catch { /* non-JSON error body */ }
    throw new SupportError("message_api_read_failed", 502, "Message API read HTTP " + res.status + (errorId ? " errorId " + errorId : ""), { http_status: res.status });
  }
  const page = await res.json();
  const polled = Array.isArray((page as { conversations?: unknown })?.conversations) ? (page as { conversations: unknown[] }).conversations.length : 0;
  const cands = parseConversationPage(page, { sellerUsername: opts.sellerUsername });
  const out: IngestResult = { polled, candidates: cands.length, skipped_existing: 0, created: [], errors: [] };
  if (!cands.length) return out;

  const existing = await sb
    .from("brain_support_drafts")
    .select("external_id")
    .eq("platform", "ebay")
    .in("external_id", cands.map((c) => c.external_id));
  if (existing.error) throw new SupportError("support_ingest_dedupe_failed", 500, errText(existing.error));
  const have = new Set(((existing.data as { external_id: string | null }[] | null) ?? []).map((r) => r.external_id));

  for (const c of cands) {
    if (have.has(c.external_id)) {
      out.skipped_existing++;
      continue;
    }
    try {
      const r = await createSupportDraft(sb, {
        buyer_text: c.buyer_text,
        conversation_id: c.conversation_id,
        item_id: c.item_id,
        external_id: c.external_id,
        platform: "ebay",
        source: "api",
        is_test: false,
      }, { supabaseUrl: opts.supabaseUrl, cronSecret: opts.cronSecret, actor: "support" });
      out.created.push({ draft_id: r.draft_id, template: r.template, hand_off: r.hand_off });
    } catch (e) {
      out.errors.push(e instanceof SupportError ? e.code : "support_ingest_failed");
    }
  }
  return out;
}
