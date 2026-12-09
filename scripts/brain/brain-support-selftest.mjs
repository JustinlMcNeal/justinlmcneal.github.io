#!/usr/bin/env node
// KK Brain support drafts — pure-logic self-test (brain/12-support-drafts phase 3).
// Run: node scripts/brain/brain-support-selftest.mjs   (Node 24+ runs the .ts core directly)
// No network, no DB, no secrets, no real buyer text. Exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TEMPLATE_NAMES,
  pickTemplate,
  handOffCue,
  sanitizeFiller,
  fillTemplate,
  buildDraft,
  violatesPromiseRules,
} from "../../supabase/functions/_shared/brainSupportCore.ts";

let failed = 0;
let passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const CTX = {
  first_name: "Testy",
  kk_order_id: "EBAY-00-00000-00000",
  order_date: "2026-12-01",
  total_items: 1,
  product_name: "Synthetic Widget",
  variant_title: "Blue",
  variant_sku: "TEST-SKU-1",
  quantity: 1,
  fulfillment_status: "FULFILLED",
};

check("four templates exported", () => {
  assert.deepEqual([...TEMPLATE_NAMES].sort(), ["general", "refund_no_promise", "shipping_eta", "where_is_order"]);
});

check("pickTemplate heuristics", () => {
  assert.equal(pickTemplate("Where is my order? No tracking yet"), "where_is_order");
  assert.equal(pickTemplate("It still hasn't arrived"), "where_is_order");
  assert.equal(pickTemplate("When will this ship? How long for delivery?"), "shipping_eta");
  assert.equal(pickTemplate("Item came broken, I want a refund"), "refund_no_promise");
  assert.equal(pickTemplate("Can I return this?"), "refund_no_promise");
  assert.equal(pickTemplate("Do you have this in red?"), "general");
  assert.equal(pickTemplate(""), "general");
  assert.equal(pickTemplate(null), "general");
  assert.equal(pickTemplate("never received it, refund please"), "refund_no_promise");
});

check("handOffCue keywords", () => {
  assert.equal(handOffCue("I will file a chargeback"), true);
  assert.equal(handOffCue("charge-back incoming"), true);
  assert.equal(handOffCue("my attorney will contact you"), true);
  assert.equal(handOffCue("I'll get a lawyer"), true);
  assert.equal(handOffCue("opening a dispute"), true);
  assert.equal(handOffCue("where is my order"), false);
  assert.equal(handOffCue(undefined), false);
});

check("every template fills from context and signs off", () => {
  for (const t of TEMPLATE_NAMES) {
    const d = fillTemplate(t, CTX);
    assert.ok(d.startsWith("Hi Testy,"), t + " greeting");
    assert.ok(d.includes("EBAY-00-00000-00000"), t + " order ref");
    assert.ok(d.includes("Synthetic Widget"), t + " item");
    assert.ok(d.includes("Karry Kraze"), t + " sign-off");
    assert.ok(!/undefined|null|NaN|\{\{|\}\}/.test(d), t + " no holes");
  }
});

check("empty context still produces a clean draft", () => {
  for (const t of TEMPLATE_NAMES) {
    for (const ctx of [{}, null, undefined]) {
      const d = fillTemplate(t, ctx);
      assert.ok(d.startsWith("Hi there,"), t + " generic greeting");
      assert.ok(d.includes("your order"), t + " generic item");
      assert.ok(!/undefined|null|NaN|\(order \)/.test(d), t + " no holes");
    }
  }
});

check("never invents a refund / promise / email", () => {
  const ctxs = [CTX, {}, { ...CTX, fulfillment_status: "NOT_STARTED" }, { ...CTX, fulfillment_status: "weird" }];
  for (const t of TEMPLATE_NAMES) for (const c of ctxs) {
    const d = fillTemplate(t, c);
    assert.equal(violatesPromiseRules(d), false, t + " promise rule");
    assert.ok(!/refund (has been|was) issued|issued (a|your) refund|full refund/i.test(d), t + " refund words");
  }
  assert.equal(violatesPromiseRules("I've issued a full refund"), true);
  assert.equal(violatesPromiseRules("You will receive a refund"), true);
  assert.equal(violatesPromiseRules("email me at a@b.c"), true);
});

check("shipped vs not-shipped hint follows order row only", () => {
  assert.ok(fillTemplate("where_is_order", CTX).includes("has shipped"));
  const ns = fillTemplate("where_is_order", { ...CTX, fulfillment_status: "NOT_STARTED" });
  assert.ok(ns.includes("not shipped yet"));
  assert.ok(!ns.includes("has shipped"));
  const unk = fillTemplate("where_is_order", { ...CTX, fulfillment_status: null });
  assert.ok(!unk.includes("has shipped") && !unk.includes("not shipped"));
});

check("escape-safe fillers", () => {
  assert.equal(sanitizeFiller("<script>alert(1)<\/script>"), "scriptalert(1)/script");
  assert.equal(sanitizeFiller("{{draft_text}}"), "draft_text");
  assert.equal(sanitizeFiller("a\u0000b\nc\td"), "a b c d");
  assert.equal(sanitizeFiller("x@evil.com"), "xevil.com");
  assert.equal(sanitizeFiller(null), "");
  assert.equal(sanitizeFiller("y".repeat(200)).length, 80);
  const d = fillTemplate("general", { first_name: "<b>Eve</b>", product_name: "{{kk_order_id}}\u0060rm\u0060" });
  assert.ok(!/[<>{}\u0060]/.test(d), "no markup or braces leak");
  assert.ok(!d.includes("{{"), "no re-expansion");
});

check("buildDraft returns template + text + hand_off, never sends", () => {
  const a = buildDraft("Where is my package? I'll do a chargeback", CTX);
  assert.equal(a.template, "where_is_order");
  assert.equal(a.hand_off, true);
  assert.ok(a.draft_text.length > 20);
  const b = buildDraft("Do you ship to Canada?", CTX);
  assert.equal(b.template, "general");
  assert.equal(b.hand_off, false);
  assert.deepEqual(Object.keys(a).sort(), ["draft_text", "hand_off", "template"]);
});

check("core purity: zero Deno / https / node: imports", () => {
  const src = readFileSync(new URL("../../supabase/functions/_shared/brainSupportCore.ts", import.meta.url), "utf8");
  assert.ok(!/\bDeno\b/.test(src), "no Deno");
  assert.ok(!/^\s*import\b/m.test(src), "no imports at all");
  assert.ok(!/from\s+["'](https?:|node:|npm:|jsr:)/.test(src), "no URL/node imports");
  assert.ok(!/\b(enum|namespace)\s+\w+/.test(src), "erasable syntax only");
  assert.ok(!/fetch\(/.test(src), "no network");
});

// --- phase 6: _shared/brainSupport.ts wrapper (pure parts only; no DB, no network) ---
const sup = await import("../../supabase/functions/_shared/brainSupport.ts");

check("phase 6 decision map matches README (existing statuses only)", () => {
  const m = (a, st) => { const r = sup.supportMove(a, st); return r ? [r.draftTo, r.decisionFrom, r.decisionTo, r.note].join("|") : null; };
  assert.equal(m("approve", "draft"), "approved|proposed|approved|support_approve");
  assert.equal(m("reject", "draft"), "rejected|proposed|dismissed|support_reject");
  assert.equal(m("reject", "approved"), "rejected|approved|failed|support_reject");
  assert.equal(m("copy", "draft"), "copied|proposed|dismissed|clipboard_copy");
  assert.equal(m("copy", "approved"), "copied|approved|inconclusive|clipboard_copy");
  for (const st of ["sent", "copied", "rejected", "expired"]) for (const a of ["approve", "reject", "copy"]) assert.equal(m(a, st), null);
  assert.equal(m("approve", "approved"), null);
});

check("phase 6 paste body parse + ref cleaning", () => {
  const p = sup.parsePasteBody({ buyer_text: "  hi  ", order_ref: "EBAY-12-34567-89012", sku: "KK-0001;drop", is_test: true });
  assert.equal(p.buyer_text, "hi");
  assert.equal(p.sku, "KK-0001drop");
  assert.equal(p.is_test, true);
  assert.equal(p.conversation_id, null);
  assert.throws(() => sup.parsePasteBody({ buyer_text: "  " }), /buyer_text_required/);
  assert.deepEqual(sup.orderRefCandidates("12-1").kk, ["12-1", "EBAY-12-1"]);
  assert.equal(sup.fulfillmentFromLabel("shipped"), "SHIPPED");
  assert.equal(sup.fulfillmentFromLabel("label_purchased"), "IN_PROGRESS");
});

check("phase 6 wrapper: no send client, no buyer_text in decision/bell text", () => {
  const src = readFileSync(new URL("../../supabase/functions/_shared/brainSupport.ts", import.meta.url), "utf8");
  assert.ok(!/send_message/.test(src), "no Message API send client (phase 9 adds read-only ingest only)");
  assert.ok(!/from\s+["']node:/.test(src), "no node: imports");
  const dec = src.slice(src.indexOf("insertDecision(sb, {"), src.indexOf("decisionId = res.id"));
  assert.ok(dec.length > 0 && !/buyer_text/.test(dec), "decision insert never references buyer_text");
  const bell = src.slice(src.indexOf('.from("brain_notifications")'), src.indexOf("onConflict"));
  assert.ok(bell.length > 0 && !/buyer_text/.test(bell), "bell never references buyer_text");
});

async function checkAsync(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

await checkAsync("phase 9 ingest: runtime-gated off, plain reason, no token/network when can_read false", async () => {
  assert.equal(sup.SUPPORT_CAN_READ, false, "README can_read=false");
  let touched = false;
  const opts = { supabaseUrl: "http://x", getToken: async () => { touched = true; return "t"; }, fetchImpl: async () => { touched = true; throw new Error("no"); } };
  await assert.rejects(() => sup.ingestSupportMessages({}, opts), (e) => e.code === "can_read_false" && e.http === 409 && /commerce\.message/.test(e.message));
  assert.equal(touched, false, "no token read / fetch while gated");
});

check("phase 9 ingest: conversation page parse (conversation_id kept, dedupe, seller skipped)", () => {
  const page = { conversations: [
    { conversationId: "C1", referenceType: "LISTING", referenceId: "1234", latestMessage: { messageId: "M1", messageBody: " hi ", senderUsername: "buyer1" } },
    { conversationId: "C1", latestMessage: { messageId: "M1", messageBody: "dup", senderUsername: "buyer1" } },
    { conversationId: "C2", latestMessage: { messageId: "M2", messageBody: "ours", senderUsername: "KKStore" } },
    { conversationId: "C3", latestMessage: { messageId: "M3", messageBody: "  " } },
    { latestMessage: { messageId: "M4", messageBody: "no conv" } },
  ] };
  const c = sup.parseConversationPage(page, { sellerUsername: "kkstore" });
  assert.deepEqual(c, [{ external_id: "M1", conversation_id: "C1", item_id: "1234", buyer_text: "hi" }]);
  assert.deepEqual(sup.parseConversationPage(null), []);
});

check("phase 9 ingest: read-only GET helper, still no send client", () => {
  const src = readFileSync(new URL("../../supabase/functions/_shared/brainSupport.ts", import.meta.url), "utf8");
  assert.ok(!/send_message/.test(src), "no send_message");
  const ing = src.slice(src.indexOf("ingest (brain/12-support-drafts phase 9)"));
  assert.ok(ing.length > 100 && /method: "GET"/.test(ing) && !/method:\s*"(POST|PUT|PATCH|DELETE)"/.test(ing), "ingest helper is GET-only");
  const pulse = readFileSync(new URL("../../supabase/functions/brain-ebay-pulse/index.ts", import.meta.url), "utf8");
  assert.ok(/action === "ingest"/.test(pulse) && /ingestSupportMessages\(/.test(pulse), "pulse ingest action wired");
});

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("brain-support-selftest: PASS");
