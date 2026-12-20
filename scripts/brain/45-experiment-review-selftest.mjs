#!/usr/bin/env node
// KK Brain plan 45 experiment review accuracy -- verdict math (phase 2) + loader/evaluator/note/health (phase 3) self-test.
// Run: node scripts/brain/45-experiment-review-selftest.mjs
// Imports the pure core and brainExperiment.ts (Node 24 type stripping) against an in-memory fake DB.
// No network, no real DB, no eBay calls.
// Also checks the phase 2 SQL files exist and carry the locked markers.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "brainExperimentCore.ts");
const SRC = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const SKU = "KK-TEST-45";
const START = Date.parse("2026-11-01T12:00:00Z");
const iso = (d) => new Date(START + d * 86400000).toISOString();
const order = (o = {}) => ({
  order_id: "o" + Math.random().toString(36).slice(2),
  ordered_at: iso(3),
  finance_status: "complete",
  product_codes: [SKU],
  units: 1,
  profit_cents: 500,
  ...o,
});
const judge = (o = {}) => C.judgeExperiment({
  sku: SKU,
  started_at: iso(0),
  window_ends_at: iso(14),
  now: iso(15),
  baseline_units_per_day: 0.1,
  baseline_profit_per_unit_cents: 400,
  orders: [],
  ebay_do_not_list: false,
  ...o,
});

// Purity
const imports = SRC.split("\n").filter((l) => /^\s*import\s/.test(l));
check("core has no imports", () => imports.length === 0);
check("no Deno, node:, URL imports, fetch, npm", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(SRC));

// Mixed-cart share rule
const mixed = order({ product_codes: [SKU, "KK-OTHER"], profit_cents: 1000, line_revenue_cents: { [SKU]: 3000, "KK-OTHER": 1000 } });
check("share by line revenue (75%)", () => C.skuShare(mixed, SKU) === 0.75);
check("allocated profit 750 of 1000", () => C.allocatedNetProfitCents(mixed, SKU) === 750);
check("equal split when revenue missing", () => C.skuShare(order({ product_codes: [SKU, "A", "B"] }), SKU) === 1 / 3);
check("equal split when revenue totals zero", () => C.skuShare(order({ product_codes: [SKU, "A"], line_revenue_cents: { [SKU]: 0, A: 0 } }), SKU) === 0.5);
check("equal split when a line revenue is missing", () => C.skuShare(order({ product_codes: [SKU, "A"], line_revenue_cents: { [SKU]: 900 } }), SKU) === 0.5);
check("single-SKU keeps full profit", () => C.skuShare(order({ product_codes: [SKU, SKU] }), SKU) === 1 && C.allocatedNetProfitCents(order({ profit_cents: 777 }), SKU) === 777);
check("SKU not on order -> share 0", () => C.skuShare(order({ product_codes: ["A"] }), SKU) === 0);
check("refund netted before split", () => C.allocatedNetProfitCents({ ...mixed, refund_status: "partial", refund_amount_cents: 200 }, SKU) === 600);
check("mixed cart with unmapped line excluded", () => C.eligibleOrders([{ ...mixed, has_unmapped_line: true }], SKU, null, null, { mixedCarts: true }).length === 0);
check("eligibleOrders default stays single-SKU", () => C.eligibleOrders([mixed], SKU).length === 0 && C.eligibleOrders([mixed], SKU, null, null, { mixedCarts: true }).length === 1);
check("judge includes mapped mixed cart with share profit", () => {
  const j = judge({ orders: [mixed, { ...mixed, ordered_at: iso(9) }], baseline_units_per_day: 0.1 });
  return j.metrics_after.window_units === 2 && j.metrics_after.window_net_profit_cents === 1500 && j.metrics_after.mixed_cart_orders === 2 && j.outcome === "keep";
});
check("judge mixed_carts:false ignores mixed carts", () => judge({ orders: [mixed], mixed_carts: false, thin_extended: true }).metrics_after.window_orders === 0);
check("mixed cart losses count toward early harm by share", () => {
  const loss = order({ product_codes: [SKU, "A"], profit_cents: -400, line_revenue_cents: { [SKU]: 1, A: 1 } });
  const h = C.checkEarlyHarm({ sku: SKU, orders: [loss, { ...loss, ordered_at: iso(4) }], started_at: iso(0), until: iso(6), mixed_carts: true });
  return h.harm && h.harm_reason === "losing_orders" && h.settled_net_profit_cents === -400;
});

// Thin window: extend once, then sample_below_floor
check("thin window extends once (+7d)", () => {
  const j = judge({ orders: [order()] });
  return j.action === "hold" && j.closed_reason === "thin_window_extended" && j.extend_window_ends_at === iso(21) && j.status === "active";
});
check("extension capped at lever max", () => judge({ orders: [order()], max_window_days: 17 }).extend_window_ends_at === iso(17));
check("no room at lever max -> close sample_below_floor", () => {
  const j = judge({ orders: [order()], max_window_days: 14 });
  return j.action === "close" && j.outcome === "inconclusive" && j.closed_reason === "sample_below_floor";
});
check("still thin after extension -> inconclusive sample_below_floor", () => {
  const j = judge({ orders: [order()], thin_extended: true, window_ends_at: iso(21), now: iso(22) });
  return j.outcome === "inconclusive" && j.closed_reason === "sample_below_floor" && j.extend_window_ends_at === null;
});
check("thin window during grace hold stays in grace", () => {
  const j = judge({ orders: [order({ finance_status: "pending", ordered_at: iso(13) })], now: iso(14.5) });
  return j.action === "hold" && j.closed_reason === "settlement_grace";
});
check("thin window with harm reverts, no extension", () => {
  const j = judge({ orders: [order({ profit_cents: -900 })] });
  return j.outcome === "revert" && j.extend_window_ends_at === null;
});
check("contaminated thin window closes contaminated, no extension", () => {
  const j = judge({ orders: [order()], stockout_seen: true });
  return j.outcome === "inconclusive" && j.closed_reason === "contaminated" && j.extend_window_ends_at === null;
});
check("thinExtensionEnd null on bad dates", () => C.thinExtensionEnd({ started_at: "x", window_ends_at: iso(1) }) === null);

// Zero baseline
check("zero baseline, 1 unit -> no keep", () => judge({ orders: [order({ profit_cents: 5000 })], baseline_units_per_day: 0, thin_extended: true }).outcome === "inconclusive");
check("zero baseline, 2 units, profit >= 0 -> keep from zero baseline", () => {
  const j = judge({ orders: [order(), order({ ordered_at: iso(8) })], baseline_units_per_day: 0 });
  return j.outcome === "keep" && j.closed_reason === "window_keep_from_zero_baseline";
});
check("zero baseline never keeps via 15% unit lift helper", () => C.keepReason(5, 1, 100, 0, null, undefined) === "window_keep_from_zero_baseline" && C.keepReason(1, 1, 100, 0, null, undefined) === null);
check("zero baseline, negative profit -> revert not keep", () => judge({ orders: [order({ profit_cents: -10 }), order({ profit_cents: -10, ordered_at: iso(8) })], baseline_units_per_day: 0 }).outcome === "revert");
check("non-zero baseline keeps window_keep", () => judge({ orders: [order(), order({ ordered_at: iso(8) })], baseline_units_per_day: 0.1 }).closed_reason === "window_keep");

// Stockout memory
check("stockout seen on non-dry active check sets flag", () => {
  const r = C.nextPolicyFlags({ policy_flags: { a: 1 }, sellable_qty: 0, dry_run: false, status: "active" });
  return r.changed && r.policy_flags.stockout_seen === true && r.policy_flags.a === 1;
});
check("dry run never writes stockout", () => !C.nextPolicyFlags({ policy_flags: {}, sellable_qty: 0, dry_run: true, status: "active" }).changed);
check("proposed row never writes stockout", () => !C.nextPolicyFlags({ policy_flags: {}, sellable_qty: -1, dry_run: false, status: "proposed" }).changed);
check("restock does not clear stockout_seen", () => {
  const r = C.nextPolicyFlags({ policy_flags: { stockout_seen: true }, sellable_qty: 5, dry_run: false, status: "active" });
  return !r.changed && r.policy_flags.stockout_seen === true && C.stockoutSeen(r.policy_flags);
});
check("null qty / null flags safe", () => !C.nextPolicyFlags({ policy_flags: null, sellable_qty: null, dry_run: false, status: "active" }).changed && !C.stockoutSeen(null));
check("stockout_seen contaminates even after restock (never revert)", () => {
  const j = judge({ orders: [order({ profit_cents: -900 }), order({ profit_cents: -900, ordered_at: iso(4) })], now: iso(5), stockout_seen: true });
  return j.outcome === "inconclusive" && j.contamination_reason === "stockout_in_window";
});

// SQL files (phase 2, NOT APPLIED)
const MIG = join(ROOT, "supabase", "migrations", "20270230_brain_experiment_review.sql");
const SELF = join(ROOT, "scripts", "supabase", "brain-experiment-review-selftest.sql");
const CHK = join(ROOT, "scripts", "supabase", "brain-experiment-review-check.sql");
check("migration exists, NOT APPLIED, security_invoker, Eastern day counts", () => {
  if (!existsSync(MIG)) return false;
  const s = readFileSync(MIG, "utf8");
  return /NOT APPLIED/.test(s) && /security_invoker\s*=\s*true/i.test(s) && /America\/New_York/.test(s) && /proposal_age_days/.test(s) && /policy_flags/.test(s);
});
check("SQL selftest ends with passed exception", () => existsSync(SELF) && /RAISE EXCEPTION 'brain_experiment_review_selftest_passed'/.test(readFileSync(SELF, "utf8")));
check("check SQL is SELECT-only", () => {
  if (!existsSync(CHK)) return false;
  const body = readFileSync(CHK, "utf8").split(/\r?\n/).filter((l) => !/^\s*--/.test(l)).join("\n");
  return /\bSELECT\b/i.test(body) && !/\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|GRANT|REVOKE|TRUNCATE)\b/i.test(body);
});

// ---------------------------------------------------------------------------
// Phase 3: loader, evaluator, morning note, health (in-memory fake Supabase)
// ---------------------------------------------------------------------------
const EXP_PATH = join(ROOT, "supabase", "functions", "_shared", "brainExperiment.ts");
const X = await import(pathToFileURL(EXP_PATH).href);

function fakeDb(seed) {
  const tables = structuredClone(seed);
  const writes = [];
  let seq = 0;
  const from = (name) => {
    const t = (tables[name] ??= []);
    const st = { filters: [], op: "select", patch: null, row: null, opts: null, range: null, limit: null, single: null, returning: false };
    const match = (r) => st.filters.every((f) => f(r));
    const run = () => {
      if (st.op === "select") {
        let rows = t.filter(match);
        if (st.range) rows = rows.slice(st.range[0], st.range[1] + 1);
        if (st.limit != null) rows = rows.slice(0, st.limit);
        if (st.single) return { data: rows[0] ?? null, error: null };
        return { data: rows.map((r) => ({ ...r })), error: null };
      }
      if (st.op === "update") {
        const rows = t.filter(match);
        for (const r of rows) Object.assign(r, structuredClone(st.patch));
        writes.push({ table: name, op: "update", n: rows.length, patch: st.patch });
        return { data: rows.map((r) => ({ ...r })), error: null };
      }
      // upsert / insert
      const key = st.opts?.onConflict;
      const exists = key && t.find((r) => r[key] === st.row[key]);
      if (exists && st.opts?.ignoreDuplicates) return { data: [], error: null };
      const row = { id: "id" + ++seq, ...structuredClone(st.row) };
      t.push(row);
      writes.push({ table: name, op: st.op, row });
      return { data: st.single ? { ...row } : [{ ...row }], error: null };
    };
    const q = {
      select() { st.returning = true; return q; },
      eq(c, v) { st.filters.push((r) => r[c] === v); return q; },
      in(c, vs) { st.filters.push((r) => vs.includes(r[c])); return q; },
      is(c, v) { st.filters.push((r) => (r[c] ?? null) === v); return q; },
      gte(c, v) { st.filters.push((r) => String(r[c]) >= v); return q; },
      lte(c, v) { st.filters.push((r) => String(r[c]) <= v); return q; },
      order() { return q; },
      range(a, b) { st.range = [a, b]; return q; },
      limit(n) { st.limit = n; return q; },
      maybeSingle() { st.single = true; return q; },
      single() { st.single = true; return q; },
      update(p) { st.op = "update"; st.patch = p; return q; },
      upsert(r, o) { st.op = "upsert"; st.row = r; st.opts = o; return q; },
      insert(r) { st.op = "insert"; st.row = r; return q; },
      then(res, rej) { try { res(run()); } catch (e) { rej(e); } },
    };
    return q;
  };
  return { from, tables, writes };
}

const NOW = new Date("2026-12-10T08:00:00Z");
const ago = (d) => new Date(NOW.getTime() - d * 86400000).toISOString();
const expRow = (o) => ({
  platform: "ebay", status: "active", decision_id: null, settlement_grace_until: null, metrics_before: { baseline_units_per_day: 0.1, baseline_profit_per_unit_cents: 400 },
  change_text: null, before_patch: null, after_patch: null, revert_eligible: false, act_log_id: null, is_test: false, policy_flags: {}, reverted_on_channel_at: null, ...o,
});
const seed = () => ({
  brain_experiments: [
    // A: title lever (max 14d), 10d window ended, 1 unit in a mixed cart -> extend once to start+14d.
    expRow({ id: "e-a", sku: "KK-A", lever: "title", started_at: ago(11), window_ends_at: ago(1) }),
    // B: in window, stock 0 -> closes contaminated, stockout_seen persisted.
    expRow({ id: "e-b", sku: "KK-B", lever: "price", started_at: ago(3), window_ends_at: ago(-18) }),
    // C: plan 49/54 pipeline already restored -> left alone.
    expRow({ id: "e-c", sku: "KK-C", lever: "title", started_at: ago(20), window_ends_at: ago(6), policy_flags: { auto_revert_executed: true } }),
    // D: already extended, still thin -> inconclusive sample_below_floor.
    expRow({ id: "e-d", sku: "KK-D", lever: "price", started_at: ago(22), window_ends_at: ago(1), policy_flags: { thin_extended: true } }),
  ],
  products: [
    { id: "p-a", code: "KK-A", ebay_do_not_list: false }, { id: "p-b", code: "KK-B", ebay_do_not_list: false },
    { id: "p-c", code: "KK-C", ebay_do_not_list: false }, { id: "p-d", code: "KK-D", ebay_do_not_list: false },
    { id: "p-o", code: "KK-O", ebay_do_not_list: false },
  ],
  v_inventory_channel_sync_candidates: [
    { variant_id: "v-a", product_id: "p-a", available_qty_nonneg: 4 }, { variant_id: "v-b", product_id: "p-b", available_qty_nonneg: 0 },
    { variant_id: "v-c", product_id: "p-c", available_qty_nonneg: 3 }, { variant_id: "v-d", product_id: "p-d", available_qty_nonneg: 2 },
  ],
  v_ebay_product_recent_sales: [
    { product_code: "KK-A", kk_order_id: "o1", sold_at: ago(5), quantity: 1, variant_title: null, line_total_cents: 3000 },
    { product_code: "KK-O", kk_order_id: "o1", sold_at: ago(5), quantity: 1, variant_title: null, line_total_cents: 1000 },
  ],
  v_ebay_order_profit: [{ kk_order_id: "o1", stripe_checkout_session_id: "s1", finance_status: "complete", ebay_net_profit_cents: 1000, shippo_label_cost_cents: 597 }],
  orders_raw: [{ kk_order_id: "o1", stripe_checkout_session_id: "s1", refund_status: null, refund_reason: null, refund_amount_cents: null }],
  line_items_raw: [{ stripe_checkout_session_id: "s1", product_id: "p-a" }],
  brain_sku_scores: [],
  brain_notifications: [],
  brain_decisions: [],
});

{
  const db = fakeDb(seed());
  const orders = await X.loadWindowOrders(db, ["KK-A"], new Date(ago(30)), NOW);
  const o = orders.get("KK-A")[0];
  check("loader: line revenue per code for mixed cart", () => o && eq(o.line_revenue_cents, { "KK-A": 3000, "KK-O": 1000 }) && o.has_unmapped_line === false);
  check("loader + core: mixed cart allocates 75% of profit", () => X.allocatedNetProfitCents(o, "KK-A") === 750);
  const noRev = fakeDb({ ...seed(), v_ebay_product_recent_sales: seed().v_ebay_product_recent_sales.map((r) => ({ ...r, line_total_cents: r.product_code === "KK-O" ? null : r.line_total_cents })) });
  const o2 = (await X.loadWindowOrders(noRev, ["KK-A"], new Date(ago(30)), NOW)).get("KK-A")[0];
  check("loader: missing line revenue -> null (equal split)", () => o2.line_revenue_cents === null && X.skuShare(o2, "KK-A") === 0.5);
  const base = X.baselineFromOrders("KK-A", orders.get("KK-A"), new Date(ago(28)), NOW);
  check("baseline allocates mixed cart by share", () => base.baseline_units === 1 && base.baseline_profit_per_unit_cents === 750);
}

{
  const db = fakeDb(seed());
  const r = await X.evaluateActiveExperiments(db, { now: NOW, dryRun: true });
  check("dry run: zero writes", () => r.writes === 0 && db.writes.length === 0);
  check("dry run: verdicts still computed", () => r.extended === 1 && r.closed === 2 && r.skipped_restored === 1 && r.stockout_marked === 0);
  const note = await X.writeExperimentReviewNote(db, r, NOW);
  const health = await X.writeExperimentEvalHealth(db, { dry_run: true, errors: ["x"] }, NOW);
  check("dry run: no morning note, no health", () => note.written === null && !health.written && db.writes.length === 0);
}

{
  const db = fakeDb(seed());
  const r = await X.evaluateActiveExperiments(db, { now: NOW });
  const byId = Object.fromEntries(db.tables.brain_experiments.map((e) => [e.id, e]));
  const startA = Date.parse(byId["e-a"].started_at);
  check("thin window extends once to lever max", () => Date.parse(byId["e-a"].window_ends_at) === startA + 14 * 86400000 && byId["e-a"].policy_flags.thin_extended === true && byId["e-a"].status === "active");
  check("stockout persists stockout_seen and closes contaminated", () => byId["e-b"].policy_flags.stockout_seen === true && byId["e-b"].outcome === "inconclusive" && byId["e-b"].contamination_reason === "stockout_in_window");
  check("pipeline-restored row untouched", () => byId["e-c"].status === "active" && !db.writes.some((w) => w.patch && w.patch.status && w.n && r.rows.find((x) => x.experiment_id === "e-c" && !x.skipped_restored)));
  check("pipeline-restored row reported skipped", () => r.rows.find((x) => x.experiment_id === "e-c").skipped_restored === true && r.skipped_restored === 1);
  check("still thin after extension -> sample_below_floor written", () => byId["e-d"].status !== "active" && byId["e-d"].closed_reason === "sample_below_floor" && byId["e-d"].outcome === "inconclusive");
  check("real closes counted", () => r.real_closed === 2);

  const n1 = await X.writeExperimentReviewNote(db, r, NOW);
  const notes = db.tables.brain_notifications.filter((x) => x.dedupe_key === X.reviewNoteDedupeKey(NOW));
  check("morning note inserted once with dedupe experiment-review:<ET date>", () => n1.written === "inserted" && notes.length === 1 && n1.dedupe_key === "experiment-review:2026-12-10" && notes[0].theme === "experiment" && notes[0].payload.closes.length === 2);
  const later = { dry_run: false, rows: [{ experiment_id: "e-z", sku: "KK-Z", lever: "price", is_test: false, action: "close", outcome: "keep", closed_reason: "window_keep", closed_written: true }] };
  const n2 = await X.writeExperimentReviewNote(db, later, NOW);
  const notes2 = db.tables.brain_notifications.filter((x) => x.dedupe_key === X.reviewNoteDedupeKey(NOW));
  check("later same-day close updates the same note", () => n2.written === "updated" && notes2.length === 1 && notes2[0].payload.closes.length === 3 && /3 closed \(1 keep/.test(notes2[0].title));
  const quiet = await X.writeExperimentReviewNote(db, { dry_run: false, rows: [] }, NOW);
  const testOnly = await X.writeExperimentReviewNote(db, { dry_run: false, rows: [{ ...later.rows[0], experiment_id: "e-t", is_test: true }] }, NOW);
  check("quiet night and test-only closes write no note", () => quiet.written === null && testOnly.written === null);

  const h1 = await X.writeExperimentEvalHealth(db, { dry_run: false, errors: ["boom"] }, NOW);
  const h2 = await X.writeExperimentEvalHealth(db, { dry_run: false, errors: ["boom again"] }, NOW);
  const decs = db.tables.brain_decisions.filter((d) => d.dedupe_key === "experiment-eval-fail:2026-12-10");
  check("failed review writes ONE health decision per ET date", () => h1.written && !h2.written && decs.length === 1 && decs[0].lever === "health" && h1.decision_id === h2.decision_id);
}

{
  const db = fakeDb({ ...seed(), brain_experiments: [] });
  const r = await X.evaluateActiveExperiments(db, { now: NOW });
  const n = await X.writeExperimentReviewNote(db, r, NOW);
  check("quiet night: zero writes, no note", () => r.writes === 0 && db.writes.length === 0 && n.written === null);
}

{
  const db = fakeDb(seed());
  db.tables.brain_experiments = [expRow({ id: "e-s", sku: "KK-B", lever: "price", started_at: ago(3), window_ends_at: ago(-18), policy_flags: { stockout_seen: true } })];
  db.tables.v_inventory_channel_sync_candidates.find((v) => v.product_id === "p-b").available_qty_nonneg = 9;
  const r = await X.evaluateActiveExperiments(db, { now: NOW });
  check("restocked row with stockout_seen stays contaminated", () => r.rows[0].contamination_reason === "stockout_in_window" && db.tables.brain_experiments[0].policy_flags.stockout_seen === true);
}

// ---- phase 4: matching proposal rule + confirm wiring
{
  const M = C.matchOpenExperiments;
  const row = (o) => ({ id: "x1", sku: "KK-M", status: "proposed", lever: "price", ...o });
  check("p4 match: no open rows proceeds with no match", () => { const r = M([], "ebay_price"); return r.ok && eq(r.matches, {}); });
  check("p4 match: proposed same canonical lever matches", () => { const r = M([row({ lever: "price" })], "ebay_price"); return r.ok && r.matches["KK-M"] === "x1"; });
  check("p4 match: best_offer matches ship_offer proposal", () => { const r = M([row({ lever: "ship_offer" })], "best_offer"); return r.ok && r.matches["KK-M"] === "x1"; });
  check("p4 match: description matches title proposal", () => { const r = M([row({ lever: "ebay_title" })], "ebay_description"); return r.ok && r.matches["KK-M"] === "x1"; });
  check("p4 match: different lever refuses", () => { const r = M([row({ lever: "title" })], "ebay_price"); return !r.ok && r.code === "different_lever_open"; });
  check("p4 match: active same lever refuses", () => { const r = M([row({ status: "active" })], "ebay_price"); return !r.ok && r.code === "active_experiment_open"; });
  check("p4 match: unknown lever refuses when a row is open", () => { const r = M([row()], "mystery"); return !r.ok && r.code === "lever_unknown"; });
  check("p4 match: bundle members, one active member refuses", () => { const r = M([row({ sku: "A", id: "a", lever: "bundle" }), row({ sku: "B", id: "b", status: "active", lever: "bundle" })], "bundle_discount"); return !r.ok && r.code === "active_experiment_open" && r.sku === "B"; });
  check("p4 match: bundle members, all proposed bundle match per SKU", () => { const r = M([row({ sku: "A", id: "a", lever: "bundle" }), row({ sku: "B", id: "b", lever: "bundle_discount" })], "bundle_discount"); return r.ok && r.matches.A === "a" && r.matches.B === "b"; });
  check("p4 match: closed rows are ignored", () => { const r = M([row({ status: "kept", lever: "title" })], "ebay_price"); return r.ok && eq(r.matches, {}); });
  check("p4 match: image proposal matches image confirm", () => { const r = M([row({ lever: "images" })], "image"); return r.ok && r.matches["KK-M"] === "x1"; });
}
{
  const X4 = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "brainExperiment.ts")).href);
  const one = (data) => { const q = { select: () => q, eq: () => q, gte: () => q, lte: () => q, in: () => q, not: () => q, maybeSingle: async () => ({ data, error: null }), then: (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej) }; return { from: () => q }; }; // plan 67: start gate reads traffic (none here)
  const ok = await X4.proposeOrMatchExperiment(one({ id: "x1", sku: "KK-M", lever: "price", status: "proposed", decision_id: "d1", window_days: 14 }), "x1", { sku: "KK-M", lever: "ebay_price" });
  check("p4 proposeOrMatch: still-proposed matching row is reused", () => ok.ok && ok.experiment_id === "x1" && ok.lever === "price" && ok.window_days === 14);
  const gone = await X4.proposeOrMatchExperiment(one({ id: "x1", sku: "KK-M", lever: "price", status: "cancelled", decision_id: "d1" }), "x1", { sku: "KK-M", lever: "ebay_price" });
  check("p4 proposeOrMatch: row no longer proposed refuses", () => !gone.ok && gone.refused === "open_experiment" && gone.detail === "matched_proposal_changed");
  const other = await X4.proposeOrMatchExperiment(one({ id: "x1", sku: "KK-M", lever: "title", status: "proposed" }), "x1", { sku: "KK-M", lever: "ebay_price" });
  check("p4 proposeOrMatch: lever changed refuses", () => !other.ok && other.detail === "matched_proposal_changed");
}
{
  const SA = readFileSync(join(ROOT, "supabase", "functions", "brain-safe-act", "index.ts"), "utf8");
  const count = (re) => (SA.match(re) || []).length;
  check("p4 safe-act: four confirm paths use proposeOrMatchExperiment", () => count(/await proposeOrMatchExperiment\(service, matchedExperimentId,/g) === 4);
  check("p4 safe-act: no bare proposeExperiment call left in confirm paths", () => count(/const pr = await proposeExperiment\(/g) === 0);
  check("p4 safe-act: four paths run matchOpenExperiments", () => count(/matchOpenExperiments\(/g) === 4);
  check("p4 safe-act: price path matches on draft lever", () => SA.includes("matchOpenExperiments(rows, draft.lever)"));
  check("p4 safe-act: bundle path matches bundle_discount on members", () => SA.includes('matchOpenExperiments(rows, "bundle_discount")'));
  const JS = readFileSync(join(ROOT, "js", "admin", "brain", "experiments.js"), "utf8");
  check("p4 tab: waiting proposals, Eastern ages, history reasons", () => JS.includes("proposal_age_days") && JS.includes("v_brain_experiments_history") && JS.includes("closed_reason") && JS.includes("Waiting proposals"));
  const RB = readFileSync(join(ROOT, "docs", "ops", "brain-learning-loop.md"), "utf8");
  check("p4 runbook: matching proposal section", () => RB.includes("## Matching proposal (plan 45)") && RB.includes("## Experiments tab (plan 45)"));
}

console.log("");
if (failed) { console.log("45-experiment-review-selftest: " + failed + " FAILED, " + passed + " passed"); process.exit(1); }
console.log("45-experiment-review-selftest: all " + passed + " checks passed");
