#!/usr/bin/env node
// KK Brain plan 43 (sku-score-accuracy) phase 3: pure score math selftest.
// Phase 4: + loader / writer / gap / health / ranking-input checks against an
// in-memory fake Supabase client (brainScore.ts). No network, no DB, no secrets. Prints one line per check; exits 1 on any failure.
import assert from "node:assert/strict";
import {
  COEFFICIENTS_VERSION, WEIGHTS, PLATFORM_GAP, SITE_MIN_CONFIDENT_ORDERS,
  computeSkuScores, orderSkuShares, lineRevenueCents, platformGapCandidates,
  gapDedupeKey, easternDate, validateScoreRow,
  rankPulseItemsByScore,
} from "../../supabase/functions/_shared/brainScoreCore.ts";
import {
  runSkuScore, loadSkuScoresForPulse, enrichStorageWhy, attachLinePrices, groupLineItems, buildSiteInputs,
  estimatedMarginCents, gapProposalRow, skuScoreFailDedupeKey, easternScoreDate,
} from "../../supabase/functions/_shared/brainScore.ts";

const NOW = "2026-12-14T17:00:00.000Z";
const DAY = 86400000;
const daysAgo = (d) => new Date(Date.parse(NOW) - d * DAY).toISOString();
let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + " :: " + (e && e.message)); }
}
const product = (code, extra = {}) => ({
  id: "id-" + code, code, name: "A long enough product title for listing health " + code,
  is_active: true, created_at: daysAgo(200), ebay_status: "active", ebay_do_not_list: false,
  ebay_offer_id: "o", ebay_category_id: "c", ebay_price_cents: 1500, gallery_count: 4, ...extra,
});
const variant = (pid, q) => ({ product_id: pid, variant_id: pid + "-v", available_qty_nonneg: q, ebay_current_qty: q });
const row = (rows, sku, plat = "ebay") => rows.find((r) => r.sku === sku && r.platform === plat);
const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, a + " !~ " + b);

check("version v2, weights unchanged, gap 20", () => {
  assert.equal(COEFFICIENTS_VERSION, "2026-12-v2");
  assert.deepEqual({ ...WEIGHTS }, { profit: 40, velocity: 25, listing: 15, stock: 15, cross: 5 });
  assert.equal(PLATFORM_GAP, 20);
  assert.equal(SITE_MIN_CONFIDENT_ORDERS, 5);
});

check("share rule: line revenue, post-discount preferred, zero revenue -> quantity", () => {
  assert.equal(lineRevenueCents({ product_code: "A", kk_order_id: "o", sold_at: NOW, quantity: 2, unit_price_cents: 1000, post_discount_unit_price_cents: 750 }), 1500);
  assert.equal(lineRevenueCents({ product_code: "A", kk_order_id: "o", sold_at: NOW, quantity: 2, unit_price_cents: 1000 }), 2000);
  const s = orderSkuShares([
    { product_code: "A", kk_order_id: "o", sold_at: NOW, quantity: 1, unit_price_cents: 3000 },
    { product_code: "B", kk_order_id: "o", sold_at: NOW, quantity: 1, unit_price_cents: 1000 },
  ]);
  close(s.get("A"), 0.75); close(s.get("B"), 0.25);
  const z = orderSkuShares([
    { product_code: "A", kk_order_id: "o", sold_at: NOW, quantity: 3, unit_price_cents: 0 },
    { product_code: "B", kk_order_id: "o", sold_at: NOW, quantity: 1 },
  ]);
  close(z.get("A"), 0.75); close(z.get("B"), 0.25);
});

// Mixed carts: 4 orders A+B, $10 net each, A revenue 3x B.
const A = product("KK-A"), B = product("KK-B");
const mixLines = [], mixMetas = [];
for (let i = 0; i < 4; i++) {
  const oid = "mix-" + i;
  mixLines.push({ product_code: "KK-A", kk_order_id: oid, sold_at: daysAgo(2 + i * 5), quantity: 1, unit_price_cents: 1500 });
  mixLines.push({ product_code: "KK-B", kk_order_id: oid, sold_at: daysAgo(2 + i * 5), quantity: 1, unit_price_cents: 500 });
  mixMetas.push({ kk_order_id: oid, finance_status: "complete", ebay_net_profit_cents: 1000, label_known: true });
}
const mixInput = { nowIso: NOW, products: [A, B], salesLines: mixLines, orders: mixMetas, variants: [variant(A.id, 10), variant(B.id, 10)] };
const mixRows = computeSkuScores(mixInput);

check("multi-SKU settled orders allocate profit to each mapped SKU", () => {
  const a = row(mixRows, "KK-A"), b = row(mixRows, "KK-B");
  assert.equal(a.why.profit_orders_n, 4); assert.equal(b.why.profit_orders_n, 4);
  assert.equal(a.why.allocated_multi_sku_orders, 4);
  close(a.why.trailing_contribution_cents, 3000); close(b.why.trailing_contribution_cents, 1000);
  assert.ok(a.subscores.profit !== null && b.subscores.profit !== null);
  assert.ok(a.subscores.profit > b.subscores.profit);
});

check("allocation preserves order profit (Orders-page total unchanged)", () => {
  const total = row(mixRows, "KK-A").why.trailing_contribution_cents + row(mixRows, "KK-B").why.trailing_contribution_cents;
  close(total, mixMetas.reduce((s, m) => s + m.ebay_net_profit_cents, 0));
  assert.equal(mixMetas[0].ebay_net_profit_cents, 1000); // input not mutated
});

check("unmapped line excludes order; unknown label not settled", () => {
  const metas = mixMetas.map((m, i) => i === 0 ? { ...m, has_unmapped_line: true } : i === 1 ? { ...m, label_known: false } : m);
  const rows = computeSkuScores({ ...mixInput, orders: metas });
  const a = row(rows, "KK-A");
  assert.equal(a.why.profit_orders_n, 2);
  assert.equal(a.why.excluded_unmapped_orders, 1);
  assert.equal(a.why.label_unknown_orders, 1);
  assert.equal(a.why.unsettled_orders, 1);
});

check("site unwired -> unscored; amazon always unscored even with input", () => {
  const rows = computeSkuScores({ ...mixInput, channelInputs: { "KK-A": { amazon: { state: "scored", score: 90 } } } });
  assert.equal(row(rows, "KK-A", "site").state, "unscored");
  const am = row(rows, "KK-A", "amazon");
  assert.equal(am.state, "unscored"); assert.equal(am.score, null); assert.equal(am.why.reason, "amazon_unscored");
});

// Site: KK-A sells 2 site orders (thin), KK-B none.
const siteLines = [
  { product_code: "KK-A", kk_order_id: "s1", sold_at: daysAgo(3), quantity: 1, unit_price_cents: 2000 },
  { product_code: "KK-A", kk_order_id: "s2", sold_at: daysAgo(9), quantity: 2, unit_price_cents: 2000 },
];
const siteOrders = [{ kk_order_id: "s1", net_profit_cents: 900 }, { kk_order_id: "s2", net_profit_cents: 1600 }];
const siteRows = computeSkuScores({ ...mixInput, siteSalesLines: siteLines, siteOrders });

check("site scored from site orders, low confidence while thin", () => {
  const s = row(siteRows, "KK-A", "site");
  assert.equal(s.state, "scored"); assert.equal(s.confidence, "low");
  assert.equal(s.why.channel_source, "site_orders");
  assert.equal(s.why.profit_orders_n, 2); assert.equal(s.why.units_90d, 3);
  close(s.why.trailing_contribution_cents, 2500);
  assert.equal(s.subscores.listing, null);
  assert.equal(s.why.flags.thin_volume, true);
  assert.equal(row(siteRows, "KK-B", "site").state, "insufficient_data");
});

check("site confidence rises once volume is not thin", () => {
  const ls = [], os = [];
  for (let i = 0; i < 6; i++) { ls.push({ product_code: "KK-A", kk_order_id: "t" + i, sold_at: daysAgo(1 + i * 10), quantity: 1, unit_price_cents: 2000 }); os.push({ kk_order_id: "t" + i, net_profit_cents: 800 }); }
  const s = row(computeSkuScores({ ...mixInput, siteSalesLines: ls, siteOrders: os }), "KK-A", "site");
  assert.notEqual(s.confidence, "low");
});

check("overall weights scored platforms by trailing contribution", () => {
  const o = row(siteRows, "KK-A", "overall"), e = row(siteRows, "KK-A"), s = row(siteRows, "KK-A", "site");
  assert.equal(o.why.weighting, "trailing_contribution");
  const we = 3000 / 5500, ws = 2500 / 5500;
  close(o.why.platform_weights.ebay, Math.round(we * 100) / 100);
  const mean = e.score * we + s.score * ws;
  close(o.score, Math.round(((mean * 95 + Math.max(e.score, s.score) * 5) / 100) * 100) / 100, 0.02);
});

check("platform gap >= 20 flags overall and yields one candidate per SKU", () => {
  const rows = computeSkuScores({ ...mixInput, products: [A], channelInputs: { "KK-A": { site: { state: "scored", score: 5, why: { trailing_contribution_cents: 100 } } } } });
  const o = row(rows, "KK-A", "overall");
  assert.equal(o.why.gap_flag, true); assert.equal(o.why.gap_from, "ebay"); assert.equal(o.why.gap_to, "site");
  const c = platformGapCandidates([...rows, ...rows]);
  assert.equal(c.length, 1); assert.equal(c[0].sku, "KK-A"); assert.ok(c[0].gap >= 20);
  const near = computeSkuScores({ ...mixInput, products: [A], channelInputs: { "KK-A": { site: { state: "scored", score: row(rows, "KK-A").score - 5 } } } });
  assert.equal(row(near, "KK-A", "overall").why.gap_flag, false);
  assert.equal(platformGapCandidates(near).length, 0);
});

check("gap dedupe key per SKU per Eastern day", () => {
  assert.equal(easternDate("2026-12-15T03:00:00.000Z"), "2026-12-14");
  assert.equal(easternDate("2026-12-15T06:00:00.000Z"), "2026-12-15");
  assert.equal(gapDedupeKey("KK-A", "2026-12-14"), "sku-score-gap:KK-A:2026-12-14");
});

check("same-day rerun is deterministic (no duplicate rows, same scores)", () => {
  const r2 = computeSkuScores({ ...mixInput, siteSalesLines: siteLines, siteOrders });
  assert.deepEqual(r2, siteRows);
  const keys = new Set(siteRows.map((r) => r.sku + "|" + r.platform));
  assert.equal(keys.size, siteRows.length);
});

check("do-not-list stays excluded on eBay; site can still score it", () => {
  const coin = product("KK-0025", { ebay_do_not_list: true });
  const rows = computeSkuScores({ nowIso: NOW, products: [coin], variants: [variant(coin.id, 5)],
    siteSalesLines: [{ product_code: "KK-0025", kk_order_id: "c1", sold_at: daysAgo(4), quantity: 1, unit_price_cents: 1200 }],
    siteOrders: [{ kk_order_id: "c1", net_profit_cents: 500 }] });
  assert.equal(row(rows, "KK-0025").state, "excluded");
  assert.equal(row(rows, "KK-0025", "site").state, "scored");
  assert.equal(row(rows, "KK-0025", "overall").state, "scored");
});

check("every row passes validateScoreRow and carries v2", () => {
  for (const r of [...mixRows, ...siteRows]) { assert.equal(validateScoreRow(r), null); assert.equal(r.coefficients_version, "2026-12-v2"); }
});

// ---------------------------------------------------------------------------
// Phase 4: loader / writer / gaps / health / ranking inputs (fake Supabase)
// ---------------------------------------------------------------------------

/** Minimal in-memory PostgREST-ish client: enough for brainScore.ts + brainLog.ts. */
function fakeSb(tables, opts = {}) {
  const db = {};
  for (const [k, v] of Object.entries(tables)) db[k] = v.map((r) => ({ ...r }));
  let seq = 0;
  const from = (t) => {
    const st = { t, op: "select", filters: [], range: null, cols: "", payload: null, conf: null, single: null };
    const rows = () => (db[t] ??= []);
    const match = (r) => st.filters.every((f) => f(r));
    const exec = () => {
      if (opts.failTable === t) return { data: null, error: { message: "boom " + t } };
      if (st.op === "select" && opts.missingCol && t === "products" && st.cols.includes(opts.missingCol)) {
        return { data: null, error: { message: "column products." + opts.missingCol + " does not exist" } };
      }
      let out;
      if (st.op === "select") out = rows().filter(match);
      else if (st.op === "upsert") {
        out = [];
        const keys = (st.conf.onConflict || "id").split(",");
        for (const r of [].concat(st.payload)) {
          const ex = rows().find((x) => keys.every((k) => x[k] === r[k]));
          if (ex) { if (!st.conf.ignoreDuplicates) { Object.assign(ex, r); out.push(ex); } }
          else { const n = { id: "row-" + ++seq, status: "proposed", ...r }; rows().push(n); out.push(n); }
        }
      } else if (st.op === "insert") {
        out = [].concat(st.payload).map((r) => { const n = { id: "row-" + ++seq, ...r }; rows().push(n); return n; });
      } else if (st.op === "update") {
        out = rows().filter(match); for (const r of out) Object.assign(r, st.payload);
      } else if (st.op === "delete") {
        out = rows().filter(match); db[t] = rows().filter((r) => !match(r));
      }
      if (st.range) out = out.slice(st.range[0], st.range[1] + 1);
      if (st.single) return { data: out[0] ?? null, error: null };
      return { data: out.map((r) => ({ ...r })), error: null };
    };
    const b = {
      select(c) { if (st.op === "select") st.cols = c || ""; return b; },
      upsert(p, conf) { st.op = "upsert"; st.payload = p; st.conf = conf || {}; return b; },
      insert(p) { st.op = "insert"; st.payload = p; return b; },
      update(p) { st.op = "update"; st.payload = p; return b; },
      delete() { st.op = "delete"; return b; },
      eq(k, v) { st.filters.push((r) => r[k] === v); return b; },
      gte(k, v) { st.filters.push((r) => r[k] >= v); return b; },
      lt(k, v) { st.filters.push((r) => r[k] < v); return b; },
      like(k, v) { const pre = v.replace(/%$/, ""); st.filters.push((r) => String(r[k] ?? "").startsWith(pre)); return b; },
      in(k, vs) { st.filters.push((r) => vs.includes(r[k])); return b; },
      is(k, v) { st.filters.push((r) => (r[k] ?? null) === v); return b; },
      order() { return b; },
      range(a, z) { st.range = [a, z]; return b; },
      maybeSingle() { st.single = true; return b; },
      single() { st.single = true; return b; },
      then(res, rej) { return Promise.resolve().then(exec).then(res, rej); },
    };
    return b;
  };
  return { from, db };
}

const RUN_NOW = new Date("2026-12-14T17:00:00.000Z");
const RUN_DATE = "2026-12-14";
function fixture() {
  const P = (code, extra = {}) => ({ ...product(code), unit_cost: 4, seasonal_quiet: false, ...extra });
  const products = [P("KK-A", { seasonal_quiet: true }), P("KK-B")];
  const sales = [], profit = [], raw = [], items = [];
  for (let i = 0; i < 4; i++) {
    const oid = "eo-" + i, sid = "ebay_api_" + i, at = daysAgo(2 + i * 5);
    sales.push({ product_code: "KK-A", kk_order_id: oid, sold_at: at, quantity: 1, variant_title: null });
    sales.push({ product_code: "KK-B", kk_order_id: oid, sold_at: at, quantity: 1, variant_title: null });
    profit.push({ kk_order_id: oid, stripe_checkout_session_id: sid, finance_status: "complete", ebay_net_profit_cents: 1000 });
    raw.push({ kk_order_id: oid, stripe_checkout_session_id: sid, refund_status: null, refund_reason: null, refund_amount_cents: null });
    items.push({ stripe_checkout_session_id: sid, stripe_line_item_id: sid + "-a", product_id: "KK-A", quantity: 1, unit_price_cents: 2000, post_discount_unit_price_cents: 1500 });
    items.push({ stripe_checkout_session_id: sid, stripe_line_item_id: sid + "-b", product_id: "KK-B", quantity: 1, unit_price_cents: 500, post_discount_unit_price_cents: null });
  }
  // Plan 47 label-unknown order for KK-A (partial, net null).
  sales.push({ product_code: "KK-A", kk_order_id: "eo-p", sold_at: daysAgo(4), quantity: 1, variant_title: null });
  profit.push({ kk_order_id: "eo-p", stripe_checkout_session_id: "ebay_api_p", finance_status: "partial", ebay_net_profit_cents: null });
  // Site: KK-B sells 6 site orders at a loss (bleed) -> big platform gap vs eBay.
  const summary = [];
  for (let i = 0; i < 6; i++) {
    const sid = "cs_live_" + i;
    summary.push({ stripe_checkout_session_id: sid, order_date: daysAgo(1 + i * 7).slice(0, 10), profit_cents: -600, refund_status: null, refund_reason: null, refund_amount_cents: null });
    items.push({ stripe_checkout_session_id: sid, stripe_line_item_id: sid + "-b", product_id: "KK-B", quantity: 1, unit_price_cents: 900, post_discount_unit_price_cents: 900 });
  }
  summary.push({ stripe_checkout_session_id: "cs_test_x", order_date: daysAgo(2).slice(0, 10), profit_cents: 99999 });
  items.push({ stripe_checkout_session_id: "cs_test_x", stripe_line_item_id: "t", product_id: "KK-B", quantity: 1, unit_price_cents: 100 });
  return {
    products,
    product_variants: [], product_gallery_images: [], ebay_listing_inventory_cache: [], inventory_bundle_rules: [],
    v_inventory_channel_sync_candidates: products.map((p) => ({ variant_id: p.id + "-v", product_id: p.id, available_qty_nonneg: 10, ebay_current_qty: 10, is_active: true })),
    v_ebay_product_recent_sales: sales, v_ebay_order_profit: profit, orders_raw: raw, line_items_raw: items,
    v_order_summary_plus: summary, brain_sku_scores: [], brain_sku_score_history: [], brain_decisions: [],
  };
}

const sb1 = fakeSb(fixture());
const run1 = await runSkuScore(sb1, { now: RUN_NOW });
const snap = (sb) => ({
  scores: sb.db.brain_sku_scores.length,
  history: sb.db.brain_sku_score_history.length,
  decisions: sb.db.brain_decisions.length,
});
const after1 = snap(sb1);
const run2 = await runSkuScore(sb1, { now: new Date(RUN_NOW.getTime() + 3 * 3600000) });
const after2 = snap(sb1);
const dbRow = (sb, sku, plat) => sb.db.brain_sku_scores.find((r) => r.sku === sku && r.platform === plat);

check("loader: real run ok, site + priced lines + label status loaded", () => {
  assert.equal(run1.ok, true, run1.error);
  assert.equal(run1.score_date, RUN_DATE);
  assert.equal(run1.source_counts.site_orders_90d, 6); // cs_test_ ignored
  assert.equal(run1.source_counts.priced_sales_lines, 8);
  assert.equal(run1.source_counts.seasonal_quiet_wired, 1);
  assert.equal(run1.source_counts.seasonal_quiet_true, 1);
  const a = dbRow(sb1, "KK-A", "ebay");
  assert.equal(a.why.label_unknown_orders, 1);
  assert.equal(a.why.estimated_unit_margin_cents, 1100);
  assert.equal(dbRow(sb1, "KK-A", "overall").why.seasonal_quiet, true);
});

check("loader: multi-SKU profit split by paid line revenue (1500 vs 500)", () => {
  close(dbRow(sb1, "KK-A", "ebay").why.trailing_contribution_cents, 3000);
  close(dbRow(sb1, "KK-B", "ebay").why.trailing_contribution_cents, 1000);
});

check("site scored separately; amazon unscored; overall weights by contribution", () => {
  const s = dbRow(sb1, "KK-B", "site");
  assert.equal(s.state, "scored"); assert.equal(s.why.profit_orders, 6); assert.equal(s.why.units_90d, 6);
  assert.equal(dbRow(sb1, "KK-A", "site").state, "insufficient_data");
  assert.equal(dbRow(sb1, "KK-B", "amazon").state, "unscored");
  assert.ok(["trailing_contribution", "equal"].includes(dbRow(sb1, "KK-B", "overall").why.weighting));
});

check("storage why: overall carries profit_orders, units_90d, days_of_cover, platform_gap", () => {
  const o = dbRow(sb1, "KK-B", "overall");
  assert.equal(o.why.profit_orders, 4 + 6);
  assert.equal(o.why.units_90d, 4 + 6);
  assert.ok("days_of_cover" in o.why && "platform_gap" in o.why);
  assert.ok(typeof o.why.platform_gap === "number");
});

check("idempotent: same-day re-run updates, never duplicates", () => {
  assert.equal(run2.ok, true, run2.error);
  assert.deepEqual(after2, after1);
  const keys = new Set(sb1.db.brain_sku_scores.map((r) => r.sku + "|" + r.platform));
  assert.equal(keys.size, sb1.db.brain_sku_scores.length);
  const hk = new Set(sb1.db.brain_sku_score_history.map((r) => r.sku + "|" + r.platform + "|" + r.score_date));
  assert.equal(hk.size, sb1.db.brain_sku_score_history.length);
  assert.ok(sb1.db.brain_sku_score_history.some((r) => r.platform === "site"));
  assert.ok(!sb1.db.brain_sku_score_history.some((r) => r.platform === "amazon"));
});

check("gap >= 20: one proposed decision per SKU per Eastern day, deduped on re-run", () => {
  const gaps = sb1.db.brain_decisions.filter((d) => String(d.dedupe_key).startsWith("sku-score-gap:"));
  assert.ok(run1.gaps.candidates >= 1, "expected a gap candidate");
  assert.equal(gaps.length, run1.gaps.candidates);
  assert.equal(run1.gaps.created, run1.gaps.candidates);
  assert.equal(run2.gaps.created, 0); assert.equal(run2.gaps.existing, run1.gaps.candidates);
  const g = gaps.find((d) => d.sku === "KK-B");
  assert.ok(g, "KK-B gap proposal");
  assert.equal(g.dedupe_key, "sku-score-gap:KK-B:" + RUN_DATE);
  assert.equal(g.status, "proposed"); assert.equal(g.actor, "sku-score");
  assert.equal(sb1.db.brain_decisions.filter((d) => d.dedupe_key === "sku-score:" + RUN_DATE).length, 1);
});

check("gapProposalRow shape", () => {
  const r = gapProposalRow({ sku: "X", product_id: "p", gap: 25.5, from: "ebay", to: "site", from_score: 80, to_score: 54.5 }, RUN_DATE);
  assert.equal(r.dedupe_key, gapDedupeKey("X", RUN_DATE)); assert.equal(r.status, "proposed"); assert.equal(r.platform, "site");
  assert.equal(r.usage_class, "light"); assert.match(r.proposal, /Propose only/);
});

{
  const sb = fakeSb(fixture());
  const r = await runSkuScore(sb, { now: RUN_NOW, dryRun: true });
  check("dry run: ok, zero writes, candidates counted", () => {
    assert.equal(r.ok, true); assert.deepEqual(snap(sb), { scores: 0, history: 0, decisions: 0 });
    assert.ok(r.gaps.candidates >= 1); assert.equal(r.gaps.created, 0);
  });
}
{
  const sb = fakeSb(fixture(), { missingCol: "seasonal_quiet" });
  const r = await runSkuScore(sb, { now: RUN_NOW });
  check("seasonal_quiet column missing (pre-migration): retries without it", () => {
    assert.equal(r.ok, true, r.error); assert.equal(r.source_counts.seasonal_quiet_wired, 0);
    assert.equal(dbRow(sb, "KK-A", "overall").why.seasonal_quiet, false);
  });
}
{
  const sb = fakeSb(fixture(), { failTable: "v_order_summary_plus" });
  const r1 = await runSkuScore(sb, { now: RUN_NOW });
  const r2 = await runSkuScore(sb, { now: new Date(RUN_NOW.getTime() + 3600000) });
  const rd = await runSkuScore(sb, { now: RUN_NOW, dryRun: true });
  check("failure: one health decision per Eastern day (sku-score-fail:<date>), no score writes", () => {
    assert.equal(r1.ok, false); assert.match(r1.error, /source_read_failed/);
    assert.equal(skuScoreFailDedupeKey(RUN_DATE), "sku-score-fail:" + RUN_DATE);
    const h = sb.db.brain_decisions.filter((d) => d.dedupe_key === "sku-score-fail:" + RUN_DATE);
    assert.equal(h.length, 1); assert.equal(h[0].lever, "health"); assert.equal(h[0].status, "proposed");
    assert.equal(r1.health.created, true); assert.equal(r2.health.created, false);
    assert.equal(rd.health, undefined);
    assert.equal(sb.db.brain_sku_scores.length, 0); assert.equal(sb.db.brain_decisions.length, 1);
  });
}

check("pure helpers: line prices, site inputs, margin, eastern date", () => {
  const um = new Set();
  const g = groupLineItems([
    { stripe_checkout_session_id: "s1", product_id: "A", quantity: 2, unit_price_cents: 1000, post_discount_unit_price_cents: 800 },
    { stripe_checkout_session_id: "s1", product_id: null, quantity: 1 },
  ], um);
  assert.ok(um.has("s1")); assert.equal(g.get("s1").length, 1);
  const lines = [{ product_code: "A", kk_order_id: "o1", sold_at: NOW, quantity: 2 }];
  assert.equal(attachLinePrices(lines, new Map([["o1", new Set(["s1"])]]), g), 1);
  assert.equal(lines[0].post_discount_unit_price_cents, 800);
  const si = buildSiteInputs([{ stripe_checkout_session_id: "s1", order_date: "2026-12-10", profit_cents: 500 }], g, um);
  assert.equal(si.orders[0].has_unmapped_line, true); assert.equal(si.lines[0].sold_at, "2026-12-10");
  assert.equal(estimatedMarginCents(1500, 4), 1100); assert.equal(estimatedMarginCents(1500, null), null);
  assert.equal(easternScoreDate(new Date("2026-12-15T03:00:00Z")), "2026-12-14");
  const rows = enrichStorageWhy([
    { sku: "Z", platform: "overall", why: {} }, { sku: "Z", platform: "ebay", why: { profit_orders_n: 2, units_90d: 3, days_of_cover: 12 } },
    { sku: "Z", platform: "site", why: { profit_orders_n: 1, units_90d: 1 } },
  ]);
  assert.deepEqual([rows[0].why.profit_orders, rows[0].why.units_90d, rows[0].why.days_of_cover], [3, 4, 12]);
});

{
  const pulse = await loadSkuScoresForPulse(sb1, new Date(RUN_NOW.getTime() + 4 * 3600000));
  check("ranking inputs expose confidence, units_90d, days_of_cover; severity order first", () => {
    assert.equal(pulse.status, "ok");
    const m = pulse.meta.get("KK-B");
    assert.ok(["high", "medium", "low", "none"].includes(m.confidence));
    assert.equal(m.units_90d, 10); assert.equal(m.profit_orders, 10);
    assert.ok("days_of_cover" in m && "platform_gap" in m);
    const ranked = rankPulseItemsByScore([
      { id: "i1", theme: "revive", severity: "info", sku: "KK-B" },
      { id: "w1", theme: "revive", severity: "warn", sku: "KK-A" },
      { id: "a1", theme: "revive", severity: "action", sku: null },
    ], pulse.scores);
    assert.deepEqual(ranked.map((x) => x.id), ["a1", "w1", "i1"]);
  });
}

check("site post-ship refund is not subtracted twice (profit_cents already net of refunds)", () => {
  const lines = new Map([["s1", [{ product_code: "KK-A", quantity: 1, unit_price_cents: 2000, post_discount_unit_price_cents: null }]],
    ["s2", [{ product_code: "KK-A", quantity: 2, unit_price_cents: 2000, post_discount_unit_price_cents: null }]]]);
  const summary = [
    { stripe_checkout_session_id: "s1", order_date: daysAgo(3), profit_cents: 400, refund_status: "partial", refund_reason: "refunded_kept_item", refund_amount_cents: 500 },
    { stripe_checkout_session_id: "s2", order_date: daysAgo(9), profit_cents: 1600, refund_status: null, refund_reason: null, refund_amount_cents: null },
  ];
  const si = buildSiteInputs(summary, lines, new Set());
  assert.equal(si.orders[0].refund_amount_cents, 0); assert.equal(si.orders[0].refund_status, "partial");
  const s = row(computeSkuScores({ ...mixInput, siteSalesLines: si.lines, siteOrders: si.orders }), "KK-A", "site");
  close(s.why.trailing_contribution_cents, 2000); // 400 (already net of 500 refund) + 1600
  assert.equal(s.why.returns_90d.refunded_orders, 1); // still counted as a return
  const amtOnly = buildSiteInputs([{ stripe_checkout_session_id: "s3", order_date: daysAgo(2), profit_cents: 100, refund_status: null, refund_amount_cents: 300 }], lines, new Set());
  assert.equal(amtOnly.orders[0].refund_status, "partial"); assert.equal(amtOnly.orders[0].refund_amount_cents, 0);
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
