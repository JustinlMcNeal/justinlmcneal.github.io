#!/usr/bin/env node
// KK Brain image pipeline -- apply / undo modes self-test (brain/29-image-pipeline phase 11).
// Run: node scripts/brain/29-image-pipeline-p11-selftest.mjs  (Node 24 runs the .ts modules directly)
// No network, no DB, no secrets. The Deno edge file (brain-safe-act) is only read as source. Exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as mod from "node:module";
import * as act from "../../supabase/functions/_shared/brainImageAct.ts";
import { canonicalLever, windowFor } from "../../supabase/functions/_shared/brainExperimentCore.ts";

const rel = (p) => fileURLToPath(new URL("../../" + p, import.meta.url));
const read = (p) => readFileSync(rel(p), "utf8").replace(/\r\n/g, "\n");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'\\])\/\/.*$/gm, "$1");

const EDGE = "supabase/functions/brain-safe-act/index.ts";
const PURE = "supabase/functions/_shared/brainImageAct.ts";
const README = "docs/plans/brain/29-image-pipeline/README.md";
const edge = read(EDGE), edgeCode = strip(edge);
const pureSrc = read(PURE), pureCode = strip(pureSrc);
const readme = read(README);

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
function fnBody(code, name) {
  const start = code.indexOf("async function " + name + "(");
  assert.ok(start >= 0, name + " missing");
  const end = code.indexOf("\n}\n", start);
  assert.ok(end > start, name + " end missing");
  return code.slice(start, end);
}
const secStart = edgeCode.indexOf("const IMAGE_JOB_COLUMNS");
const secEnd = edgeCode.indexOf("async function handle(req: Request)");
const section = secStart > 0 && secEnd > secStart ? edgeCode.slice(secStart, secEnd) : "";

const U = (n) => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
const urls = (n, p = "a") => Array.from({ length: n }, (_, i) => "https://img.example/" + p + i + ".jpg");
const SETTINGS_ON = { acts_enabled: true, act_type_enabled: { ebay_image_set: true } };
const GUARD_OK = { row: { id: U(1), code: "KK-0100", ebay_do_not_list: false, ebay_item_group_key: null } };
const EXP_OK = act.planImageExperiment({ sku: "KK-0100", existing: [] });
const JOB_OK = { id: U(2), product_id: U(1), sku: "KK-0100", status: "approved", before_urls: urls(3), after_urls: urls(4, "b"), note: "lifestyle shot", decision_id: U(3) };
const confirmIn = (over = {}) => ({
  jobId: U(2), job: JOB_OK, settings: SETTINGS_ON, gate: { ok: true }, guardLookup: GUARD_OK, productSku: "KK-0100",
  experiment: EXP_OK, decision: { status: "approved" }, ...over,
});

// ---------------- pure module hygiene ----------------
check("pure: zero Deno, zero URL imports, zero node: imports", () => {
  assert.ok(!/\bDeno\b/.test(pureCode), "Deno");
  assert.ok(!/from\s+["']https?:/.test(pureSrc), "url import");
  assert.ok(!/["']node:/.test(pureSrc), "node: import");
});
check("edge: no node: import in brain-safe-act", () => assert.ok(!/from\s+["']node:/.test(edge) && !/import\(["']node:/.test(edge)));
check("edge: parses as erasable TypeScript (stripTypeScriptTypes)", () => {
  assert.equal(typeof mod.stripTypeScriptTypes, "function");
  const out = mod.stripTypeScriptTypes(edge);
  assert.ok(out.length > 1000);
});

// ---------------- settings / flags ----------------
check("settings unreadable / error / null refuse", () => {
  assert.equal(act.checkImageSettings(null)?.code, "settings_unreadable");
  assert.equal(act.checkImageSettings(SETTINGS_ON, { message: "boom" })?.code, "settings_unreadable");
});
check("acts_enabled not true refuses", () => {
  assert.equal(act.checkImageSettings({ acts_enabled: false, act_type_enabled: { ebay_image_set: true } })?.code, "acts_disabled");
  assert.equal(act.checkImageSettings({ acts_enabled: "true", act_type_enabled: { ebay_image_set: true } })?.code, "acts_disabled");
});
check("ebay_image_set missing / false / non-boolean refuses (fail closed)", () => {
  assert.equal(act.checkImageSettings({ acts_enabled: true, act_type_enabled: {} })?.code, "image_set_disabled");
  assert.equal(act.checkImageSettings({ acts_enabled: true })?.code, "image_set_disabled");
  assert.equal(act.checkImageSettings({ acts_enabled: true, act_type_enabled: { ebay_image_set: false } })?.code, "image_set_disabled");
  assert.equal(act.checkImageSettings({ acts_enabled: true, act_type_enabled: { ebay_image_set: "true" } })?.code, "image_set_disabled");
  assert.equal(act.checkImageSettings(SETTINGS_ON), null);
});

// ---------------- do-not-list / group ----------------
check("do-not-list: only exact false clears; lookup error refuses", () => {
  assert.equal(act.checkImageProductGuard({ row: null, error: { message: "x" } })?.code, "do_not_list_lookup_error");
  assert.equal(act.checkImageProductGuard({ row: { ebay_do_not_list: null } })?.code, "do_not_list_unknown");
  assert.equal(act.checkImageProductGuard({ row: { ebay_do_not_list: true } })?.code, "do_not_list_true");
  assert.equal(act.checkImageProductGuard({ row: {} })?.code, "do_not_list_unknown");
  assert.equal(act.checkImageProductGuard(null)?.code, "do_not_list_lookup_error");
  assert.equal(act.checkImageProductGuard(GUARD_OK), null);
});
check("ebay_item_group_key refuses", () => {
  assert.equal(act.checkImageProductGuard({ row: { ebay_do_not_list: false, ebay_item_group_key: "G1" } })?.code, "variation_group_not_supported");
});

// ---------------- eBay action + body ----------------
check("eBay actions: only get_item / update_item; update_item_group and end refused", () => {
  assert.equal(act.checkImageEbayAction("get_item").ok, true);
  assert.equal(act.checkImageEbayAction("update_item").ok, true);
  for (const a of ["update_item_group", "end_item", "delete_item", "withdraw_offer", "delete_inventory_item", "update_offer", ""]) {
    assert.equal(act.checkImageEbayAction(a).ok, false, a);
  }
});
check("update body is exactly imageUrls + quantity", () => {
  const b = act.buildImageUpdateBody({ sku: "KK-0100", imageUrls: urls(4, "b"), quantity: 3 });
  assert.equal(b.ok, true);
  assert.deepEqual(Object.keys(b.body).sort(), ["action", "product", "sku"]);
  assert.equal(b.body.action, "update_item");
  assert.deepEqual(Object.keys(b.body.product).sort(), ["imageUrls", "quantity"]);
  assert.equal(b.body.product.quantity, 3);
});
check("unsafe bodies refused: title / price / extra keys / group action", () => {
  const base = { action: "update_item", sku: "S", product: { imageUrls: urls(1), quantity: 1 } };
  assert.equal(act.assertSafeImageBody(base), null);
  assert.equal(act.assertSafeImageBody({ ...base, product: { ...base.product, title: "x" } })?.code, "unsafe_update_body");
  assert.equal(act.assertSafeImageBody({ ...base, product: { ...base.product, price: 1 } })?.code, "unsafe_update_body");
  assert.equal(act.assertSafeImageBody({ ...base, ads: 1 })?.code, "unsafe_update_body");
  assert.equal(act.assertSafeImageBody({ ...base, action: "update_item_group" })?.code, "unsafe_update_body");
  assert.equal(act.assertSafeImageBody({ ...base, product: { imageUrls: urls(1) } })?.code, "unsafe_update_body");
});
check("body refuses empty, over-24, and bad quantity", () => {
  assert.equal(act.buildImageUpdateBody({ sku: "S", imageUrls: [], quantity: 1 }).code, "after_urls_empty");
  assert.equal(act.buildImageUpdateBody({ sku: "S", imageUrls: urls(25), quantity: 1 }).code, "after_urls_over_24");
  assert.equal(act.buildImageUpdateBody({ sku: "S", imageUrls: urls(24), quantity: 1 }).ok, true);
  assert.equal(act.buildImageUpdateBody({ sku: "S", imageUrls: urls(2), quantity: -1 }).code, "quantity_unreadable");
});
check("get_item read: failure aborts, quantity required", () => {
  assert.equal(act.readLiveImages({ success: false, error: "x" }).code, "get_item_failed");
  assert.equal(act.readLiveImages(null).code, "get_item_failed");
  assert.equal(act.readLiveImages({ success: true, item: { product: { imageUrls: urls(2) } } }).code, "quantity_unreadable");
  const ok = act.readLiveImages({ success: true, item: { product: { imageUrls: urls(2) }, availability: { shipToLocationAvailability: { quantity: 5 } } } });
  assert.equal(ok.ok, true); assert.equal(ok.quantity, 5); assert.equal(ok.imageUrls.length, 2);
});

// ---------------- decide ----------------
check("decide: approve / reject on a proposed job only", () => {
  const job = { ...JOB_OK, status: "proposed", decision_id: null };
  const a = act.planDecide({ jobId: U(2), decision: "approved", job });
  assert.equal(a.ok, true); assert.equal(a.decisionStatus, "approved"); assert.equal(a.needsInsert, true);
  const r = act.planDecide({ jobId: U(2), decision: "rejected", job });
  assert.equal(r.ok, true); assert.equal(r.decisionStatus, "dismissed");
  assert.equal(act.planDecide({ jobId: U(2), decision: "approved", job: JOB_OK }).code, "job_not_proposed");
  assert.equal(act.planDecide({ jobId: U(2), decision: "approved", job: { ...job, note: "recolor it blue" } }).code, "note_recolor_or_resize");
  assert.equal(act.checkDecideRequest({ job_id: "x", decision: "approved" }).code, "invalid_job_id");
  assert.equal(act.checkDecideRequest({ job_id: U(2), decision: "maybe" }).code, "invalid_decision");
  const ins = act.decideDecisionInsert({ jobId: U(2), sku: "KK-0100" });
  assert.equal(ins.lever, "image"); assert.equal(ins.status, "proposed");
});

// ---------------- preview ----------------
check("preview: DB-only before_urls in buildImageUrlsFromProduct order", () => {
  const p = act.planImagePreview({
    jobId: U(2), job: { ...JOB_OK, status: "proposed" }, guardLookup: GUARD_OK,
    product: { id: U(1), ebay_sku: "KK-0100", catalog_image_url: "c", primary_image_url: "p", catalog_hover_url: "h" },
    gallery: [{ url: "g2", position: 2 }, { url: "g1", position: 1 }, { url: "gx", is_active: false, position: 0 }, { url: "c", position: 3 }],
  });
  assert.equal(p.ok, true);
  assert.deepEqual(p.beforeUrls, ["c", "p", "h", "g1", "g2"]);
});
check("preview: do-not-list and missing SKU refuse", () => {
  const base = { jobId: U(2), job: { ...JOB_OK, status: "proposed" }, product: { id: U(1), ebay_sku: "KK-0100" }, gallery: [] };
  assert.equal(act.planImagePreview({ ...base, guardLookup: { row: { ebay_do_not_list: null } } }).code, "do_not_list_unknown");
  assert.equal(act.planImagePreview({ ...base, guardLookup: GUARD_OK, product: { id: U(1), ebay_sku: "" } }).code, "no_ebay_sku");
  assert.equal(act.planImagePreview({ ...base, guardLookup: GUARD_OK, gallery: null, galleryError: { message: "x" } }).code, "product_lookup_failed");
});

// ---------------- confirm ----------------
check("confirm: happy path; window from windowFor('image')", () => {
  const c = act.evaluateImageConfirm(confirmIn());
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.windowDays, windowFor("image"));
  assert.deepEqual(c.afterUrls, urls(4, "b"));
});
check("confirm refusals: settings, acts, flag, gate", () => {
  assert.equal(act.evaluateImageConfirm(confirmIn({ settings: null })).code, "settings_unreadable");
  assert.equal(act.evaluateImageConfirm(confirmIn({ settings: { acts_enabled: false, act_type_enabled: { ebay_image_set: true } } })).code, "acts_disabled");
  assert.equal(act.evaluateImageConfirm(confirmIn({ settings: { acts_enabled: true, act_type_enabled: {} } })).code, "image_set_disabled");
  assert.equal(act.evaluateImageConfirm(confirmIn({ gate: { ok: false, code: "daily_cap_reached", reason: "cap" } })).code, "gate_refused");
});
check("confirm refusals: do-not-list null / true / lookup error / group", () => {
  assert.equal(act.evaluateImageConfirm(confirmIn({ guardLookup: { row: { ebay_do_not_list: null } } })).code, "do_not_list_unknown");
  assert.equal(act.evaluateImageConfirm(confirmIn({ guardLookup: { row: { ebay_do_not_list: true } } })).code, "do_not_list_true");
  assert.equal(act.evaluateImageConfirm(confirmIn({ guardLookup: { row: null, error: "boom" } })).code, "do_not_list_lookup_error");
  assert.equal(act.evaluateImageConfirm(confirmIn({ guardLookup: { row: { ebay_do_not_list: false, ebay_item_group_key: "G" } } })).code, "variation_group_not_supported");
});
check("confirm refusals: rules (over 24, empty, recolor, logo, missing original)", () => {
  assert.equal(act.evaluateImageConfirm(confirmIn({ job: { ...JOB_OK, after_urls: urls(25) } })).code, "after_urls_over_24");
  assert.equal(act.evaluateImageConfirm(confirmIn({ job: { ...JOB_OK, after_urls: [] } })).code, "after_urls_empty");
  assert.equal(act.evaluateImageConfirm(confirmIn({ job: { ...JOB_OK, note: "resize it" } })).code, "note_recolor_or_resize");
  assert.equal(act.evaluateImageConfirm(confirmIn({ job: { ...JOB_OK, note: "add our logo" } })).code, "note_brand_or_logo");
  assert.equal(act.evaluateImageConfirm(confirmIn({ originalUrls: ["https://img.example/zz.jpg"] })).code, "before_urls_missing_original");
  assert.equal(act.evaluateImageConfirm(confirmIn({ job: { ...JOB_OK, before_urls: [] } })).code, "before_urls_missing_original");
});
check("confirm refusals: open experiment, missing table, lookup failure", () => {
  const open = act.planImageExperiment({ sku: "KK-0100", existing: [{ id: "e1", sku: "KK-0100", lever: "images", status: "active" }] });
  assert.equal(act.evaluateImageConfirm(confirmIn({ experiment: open })).code, "open_image_experiment_exists");
  assert.equal(act.evaluateImageConfirm(confirmIn({ experiment: act.planImageExperiment({ sku: "KK-0100", experimentsMissing: true }) })).code, "blocked_no_experiments");
  assert.equal(act.evaluateImageConfirm(confirmIn({ experiment: null })).code, "open_lookup_failed");
});
check("confirm refusals: job / decision state", () => {
  assert.equal(act.evaluateImageConfirm(confirmIn({ job: { ...JOB_OK, status: "proposed" } })).code, "job_not_approved");
  assert.equal(act.evaluateImageConfirm(confirmIn({ job: null })).code, "job_not_found");
  assert.equal(act.evaluateImageConfirm(confirmIn({ job: { ...JOB_OK, decision_id: null } })).code, "decision_missing");
  assert.equal(act.evaluateImageConfirm(confirmIn({ decision: { status: "proposed" } })).code, "decision_not_approved");
  assert.equal(act.evaluateImageConfirm(confirmIn({ productSku: "" })).code, "no_ebay_sku");
});
check("confirm: before set = live set when present; originals rows deduped", () => {
  assert.deepEqual(act.resolveBeforeUrls(["x"], ["y"]), ["x"]);
  assert.deepEqual(act.resolveBeforeUrls([], ["y"]), ["y"]);
  const rows = act.buildOriginalsRows(U(1), "KK-0100", ["a", "b", "a", " "]);
  assert.deepEqual(rows.map((r) => r.url), ["a", "b"]);
  const row = act.buildImageActRow({ status: "applied", productId: U(1), sku: "S", decisionId: U(3), createdBy: U(4) });
  assert.equal(row.act_type, "ebay_image_set"); assert.equal(row.lever, "image"); assert.equal(row.undo_of, null);
  assert.ok(!("title" in row) && !("price" in row));
});

// ---------------- undo ----------------
const UNDO_ACT = { id: U(5), act_type: "ebay_image_set", status: "applied", sku: "KK-0100", product_id: U(1), undo_of: null, decision_id: U(3) };
const UNDO_JOB = { ...JOB_OK, status: "applied", act_log_id: U(5) };
check("undo: payload restores before_urls; never gated by settings or away mode", () => {
  const u = act.evaluateImageUndo({ actLogId: U(5), actRow: UNDO_ACT, priorUndos: { rows: [] }, job: UNDO_JOB, guardLookup: GUARD_OK });
  assert.equal(u.ok, true, JSON.stringify(u));
  assert.deepEqual(u.restoreUrls, JOB_OK.before_urls);
  const b = act.buildImageUpdateBody({ sku: u.sku, imageUrls: u.restoreUrls, quantity: 2 });
  assert.deepEqual(b.body.product.imageUrls, JOB_OK.before_urls);
  // A later do-not-list flip does not block restoring the prior set.
  assert.equal(act.evaluateImageUndo({ actLogId: U(5), actRow: UNDO_ACT, priorUndos: { rows: [] }, job: UNDO_JOB, guardLookup: { row: { ebay_do_not_list: true } } }).ok, true);
  assert.equal(act.evaluateImageUndo.length, 1);
});
check("undo refusals", () => {
  const base = { actLogId: U(5), actRow: UNDO_ACT, priorUndos: { rows: [] }, job: UNDO_JOB, guardLookup: GUARD_OK };
  assert.equal(act.evaluateImageUndo({ ...base, actRow: { ...UNDO_ACT, status: "undone" } }).code, "already_undone");
  assert.equal(act.evaluateImageUndo({ ...base, priorUndos: { rows: [{ id: "u" }] } }).code, "already_undone");
  assert.equal(act.evaluateImageUndo({ ...base, priorUndos: { rows: null, error: "x" } }).code, "undo_lookup_failed");
  assert.equal(act.evaluateImageUndo({ ...base, actRow: { ...UNDO_ACT, undo_of: U(9) } }).code, "act_is_undo");
  assert.equal(act.evaluateImageUndo({ ...base, actRow: { ...UNDO_ACT, act_type: "ebay_listing_text" } }).code, "act_not_image");
  assert.equal(act.evaluateImageUndo({ ...base, job: { ...UNDO_JOB, before_urls: [] } }).code, "before_urls_empty");
  assert.equal(act.evaluateImageUndo({ ...base, guardLookup: { row: { ebay_do_not_list: false, ebay_item_group_key: "G" } } }).code, "variation_group_not_supported");
  const ins = act.undoDecisionInsert({ actLogId: U(5), sku: "KK-0100" });
  assert.equal(ins.lever, "image"); assert.equal(ins.status, "approved");
});

// ---------------- experiment + profit ----------------
check("lever: canonicalLever('images') is image; experiment days only from windowFor", () => {
  assert.equal(canonicalLever("images"), "image");
  assert.equal(canonicalLever("image"), "image");
  const ep = act.buildImageExperimentInput({ sku: "S", beforeUrls: ["a"], afterUrls: ["b"], decisionId: U(3), jobId: U(2) });
  assert.equal(ep.input.lever, "image");
  assert.equal(ep.windowDays, windowFor("image"));
  assert.ok(!/window_days\s*[:=]\s*\d/.test(pureCode), "hardcoded window_days in pure module");
  assert.ok(!/window_days\s*:\s*\d/.test(section), "hardcoded window_days in edge section");
});
check("keep or revert: profit (v_order_summary_plus.profit_cents) only, never revenue", () => {
  assert.equal(act.IMAGE_PROFIT_SOURCE, "v_order_summary_plus.profit_cents");
  assert.equal(act.judgeImageOutcome({ profitBeforeCents: 500, profitAfterCents: 300, revenueBeforeCents: 100, revenueAfterCents: 9999 }).outcome, "revert");
  assert.equal(act.judgeImageOutcome({ profitBeforeCents: 300, profitAfterCents: 500, revenueBeforeCents: 9999, revenueAfterCents: 1 }).outcome, "keep");
  assert.equal(act.judgeImageOutcome({ profitBeforeCents: null, profitAfterCents: 500 }).outcome, "inconclusive");
  assert.ok(!/revenue_cents|gross_cents/.test(section), "edge section reads revenue");
});

// ---------------- refusal codes listed ----------------
check("every imageRefusal code used is in IMAGE_REFUSAL_REASONS", () => {
  const used = new Set();
  for (const src of [pureCode, section]) for (const m of src.matchAll(/imageRefusal\("([a-z0-9_]+)"/g)) used.add(m[1]);
  for (const m of section.matchAll(/refuse\("([a-z0-9_]+)",\s*IMAGE_REFUSAL_REASONS/g)) used.add(m[1]);
  for (const c of used) assert.ok(c in act.IMAGE_REFUSAL_REASONS, c);
  assert.ok(used.size >= 20, "used " + used.size);
});
check("README lists every refusal code", () => {
  const i = readme.indexOf("## Image act refusal codes");
  assert.ok(i > 0, "README section missing");
  const sec = readme.slice(i);
  for (const c of Object.keys(act.IMAGE_REFUSAL_REASONS)) assert.ok(sec.includes("\x60" + c + "\x60"), c);
});

// ---------------- edge wiring (source only) ----------------
check("edge: Mode union, parsing and routing for the four image modes", () => {
  for (const m of act.IMAGE_MODES) {
    assert.ok(new RegExp('type Mode = [^;]*"' + m + '"').test(edgeCode), "union " + m);
    assert.ok(new RegExp('body\\?\\.mode === "' + m + '"').test(edgeCode), "parse " + m);
    assert.ok(new RegExp('if \\(mode === "' + m + '"\\)').test(edgeCode), "route " + m);
  }
});
check("edge: undo router sends ebay_image_set acts to handleImageUndo with no away gate", () => {
  const i = edgeCode.indexOf("undoTypeRow?.act_type === IMAGE_ACT_TYPE");
  assert.ok(i > 0);
  const chunk = edgeCode.slice(i, i + 300);
  assert.ok(/handleImageUndo\(/.test(chunk));
  assert.ok(!/awayGate\(/.test(chunk));
  const r = edgeCode.indexOf('if (mode === "image_undo")');
  assert.ok(!/awayGate\(/.test(edgeCode.slice(r, r + 300)));
  assert.ok(!/awayGate\(|checkAwayGate\(/.test(section), "away gate in image section");
});
check("edge: image section never calls update_item_group, ends a listing, or sends title/price/ads", () => {
  assert.ok(section.length > 5000, "section missing");
  assert.ok(!/update_item_group|end_item|delete_item|withdraw|ebay-manage-ads|ebay_price|send-push-notification/.test(section));
  assert.ok(!/\btitle\s*:|\bprice\s*:|\bdescription\s*:|\baspects\s*:/.test(section));
  assert.ok(!/loadEbayDoNotListProductIds|isEbayDoNotListProductCode/.test(section), "empty-on-error helper used");
});
check("edge: eBay calls only through callImageListing (checkImageEbayAction)", () => {
  assert.ok(/callManageListing\(ctx, body, actionCheck\)/.test(section) && /actionCheck: \(action: unknown\) => \{ ok: true \} \| \{ ok: false; reason: string \} = checkImageEbayAction/.test(section));
  const calls = [...section.matchAll(/callManageListing\(/g)].length;
  assert.equal(calls, 1);
});
check("edge: decide and preview make no eBay call", () => {
  for (const f of ["handleImageDecide", "handleImagePreview"]) {
    const b = fnBody(section, f);
    assert.ok(!/callImageListing|callManageListing|fetch\(/.test(b), f);
  }
  const d = fnBody(section, "handleImageDecide");
  assert.ok(d.indexOf("insertDecision(") < d.indexOf('.from("brain_image_jobs")\n    .update'), "decision before job update");
});
check("edge: preview and confirm call policyGuard before the do-not-list evaluation", () => {
  const p = fnBody(section, "handleImagePreview");
  assert.ok(p.indexOf("policyGuard(") > 0 && p.indexOf("policyGuard(") < p.indexOf("planImagePreview("));
  const c = fnBody(section, "handleImageConfirm");
  assert.ok(c.indexOf("policyGuard(") > 0 && c.indexOf("policyGuard(") < c.indexOf("evaluateImageConfirm("));
  assert.ok(/actType: IMAGE_ACT_TYPE/.test(p) && /actType: IMAGE_ACT_TYPE/.test(c));
});
check("edge: confirm order = checks -> get_item -> originals -> decision write -> update_item", () => {
  const c = fnBody(section, "handleImageConfirm");
  const ev = c.indexOf("evaluateImageConfirm(");
  const get = c.indexOf('action: "get_item"');
  const abort = c.indexOf("if (!live.ok) return");
  const orig = c.indexOf('.from("brain_image_originals")\n      .upsert');
  const snap = c.indexOf("recordSnapshot(");
  const put = c.indexOf("callImageListing(ctx, built.body)");
  assert.ok(ev > 0 && ev < get && get < abort && abort < orig && orig < snap && snap < put, [ev, get, abort, orig, snap, put].join(","));
  assert.ok(/quantity: live\.quantity/.test(c), "quantity from the GET");
  assert.ok(/planImageExperimentForSku\(/.test(c), "open experiment check");
  assert.ok(/\.select\("acts_enabled, act_type_enabled"\)/.test(c), "flags read");
  assert.ok(/loadListingGuardRow\(/.test(c), "do-not-list read from products");
  assert.ok(/window_days: plan\.windowDays/.test(c), "window from plan (windowFor)");
});
check("edge: undo writes the decision before eBay and sends before_urls with the GET quantity", () => {
  const u = fnBody(section, "handleImageUndo");
  const ins = u.indexOf("insertDecision(");
  const get = u.indexOf('action: "get_item"');
  const put = u.indexOf("callImageListing(ctx, built.body)");
  assert.ok(ins > 0 && ins < get && get < put);
  assert.ok(/imageUrls: plan\.restoreUrls, quantity: live\.quantity/.test(u));
  assert.ok(!/loadActGate\(|checkImageSettings\(/.test(u), "undo is gated by flags");
});
check("edge: no new function folder and no Deno in the pure module import list", () => {
  assert.ok(/from "\.\.\/_shared\/brainImageAct\.ts"/.test(edgeCode));
  assert.ok(/import \{[^}]*\bplanImageExperimentForSku\b[^}]*\} from "\.\.\/_shared\/brainImageExperiment\.ts"/.test(edgeCode));
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
