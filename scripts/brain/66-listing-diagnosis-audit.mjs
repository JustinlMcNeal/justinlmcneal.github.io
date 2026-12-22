#!/usr/bin/env node
// KK Brain plan 66 phase 19 -- dry diagnosis audit (read-only).
// Loads the same facts as supabaseDiagnosisIo via a READ ONLY pg transaction, runs
// runListingDiagnose({ dryRun: true }) (writer throws), and writes DIAGNOSIS-AUDIT.md.
// No marketplace call, no DB write, no deploy.
// Run: node scripts/brain/66-listing-diagnosis-audit.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { connectPgClient } from "../supabase/dbConnect.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const BT = String.fromCharCode(96);
for (const name of [".env", ".env.local"]) {
  try {
    for (const line of readFileSync(join(ROOT, name), "utf8").split(/\r?\n/)) {
      const t = line.trim(); if (!t || t.startsWith("#")) continue;
      const m = t.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
    }
  } catch { /* optional */ }
}
const mod = await import(pathToFileURL(join(ROOT, "supabase/functions/_shared/listingDiagnosisMode.ts")).href);
const core = await import(pathToFileURL(join(ROOT, "supabase/functions/_shared/listingDiagnosisCore.ts")).href);
const exp = await import(pathToFileURL(join(ROOT, "supabase/functions/_shared/brainExperimentStopCore.ts")).href);

const client = await connectPgClient();
await client.query("BEGIN READ ONLY");
const q = async (sql, params = []) => (await client.query(sql, params)).rows;
const since = exp.addDays(exp.etDate(new Date()), -17);
let src;
try {
  const products = await q("select id, code, name, ebay_sku, ebay_status, ebay_listing_id, ebay_item_group_key, ebay_do_not_list, site_only_backorder, ebay_price_cents, price, ebay_ad_rate_pct, unit_cost, weight_g, is_active from products where ebay_status = 'active' order by code");
  const ids = products.map((p) => p.id);
  src = {
    products,
    variants: ids.length ? await q("select product_id, is_active, stock, unit_cost_override_cents, weight_g_override from product_variants where product_id = any($1)", [ids]) : [],
    listing_health: await q("select sku, ebay_status, ebay_listing_id, cache_available_qty, ebay_units_30d from v_brain_listing_health"),
    visibility: await q("select sku, listing_id, impressions_30d, views_30d, ctr_30d, transactions_30d, units_30d, cohort, best_quartile_ctr, site_stock from v_brain_visibility_triage"),
    visibility_findings: await q("select sku, cause, status from brain_visibility_findings where status in ('open','handed_off')"),
    traffic_summary: await q("select scope, product_code, ebay_impressions_30d, ebay_views_30d from v_brain_traffic_summary where scope = 'product'"),
    traffic_days: await q("select listing_id, product_code, metric_date::text as metric_date, impressions, views, search_impressions, search_views, click_through_rate, transactions from brain_ebay_listing_traffic where metric_date >= $1", [since]),
    scores: await q("select sku, platform, state, score from brain_sku_scores where platform = 'ebay'"),
    label_cost: await q("select sku, avg_label_cents, product_weight_g from v_brain_label_cost"),
    profit_unit: await q("select sku, channel, profit_per_unit_cents, settled_units from v_brain_sku_profit_unit"),
    order_parts: await q("select order_date::text as order_date, channel, profit_cents, sale_fee_cents, per_order_ad_fee_cents, label_cost_cents, label_status, refund_status, product_codes from v_brain_order_profit_parts where channel = 'ebay' order by order_date desc"),
    experiments: await q("select id, sku, lever, status, is_test from brain_experiments where status in ('proposed','active') and is_test = false"),
    family_members: await q("select sku, family_key, role from brain_family_members"),
    family_refusals: await q("select family_key, lever, active, is_test from brain_family_refusals where active = true"),
  };
  // Plan 70 sources (search CTR, benchmark, closed experiments) so the audit matches supabaseDiagnosisIo.
  try {
    src.ctr_config = (await q("select * from brain_ctr_benchmark_config where id = 1"))[0] ?? null;
    src.search_ctr_30d = await q("select listing_id, product_code, ebay_category_id, search_impressions_30d, search_views_30d, search_days, search_ctr_30d, usable from v_brain_search_ctr_30d");
    src.search_ctr_benchmark = await q("select basis, group_key, listing_count, p75_search_ctr, pooled_search_ctr, meets_min from v_brain_search_ctr_benchmark");
    src.closed_experiments = await q("select id, sku, lever, change_text, platform, policy_flags, status, outcome, is_test, closed_at from brain_experiments where status in ('reverted','inconclusive') and is_test = false");
  } catch (e) { src.plan70_unavailable = String(e && e.message ? e.message : e); }
  // Plan 71 market comps context (optional; missing view = no comps).
  try {
    src.market_comps = await q("select * from v_brain_market_comps_context");
    src.market_comps_config = (await q("select * from brain_market_comps_config where id = 1"))[0] ?? null;
  } catch (e) { src.market_comps = []; src.market_comps_config = null; src.market_comps_unavailable = String(e && e.message ? e.message : e); }
} finally { try { await client.query("ROLLBACK"); } catch {} await client.end(); }

const io = { loadSources: async () => src, writeDiagnoses: async () => { throw new Error("audit is read-only"); } };
const res = await mod.runListingDiagnose(io, { dryRun: true });
if (!res.body.ok) { console.error(JSON.stringify(res.body)); process.exit(1); }
const facts = mod.buildListingFacts(src);
const rows = res.body.diagnoses;
const byLid = new Map(rows.map((r) => [r.ebay_listing_id, r]));
const today = res.body.diag_date;
const esc = (s) => String(s ?? "").replace(/\|/g, "/");
const money = (n) => (n === null || n === undefined ? "—" : "$" + Number(n).toFixed(2));

const lines = [];
const losing = []; const unrowed = [];
for (const p of src.products) {
  const lid = String(p.ebay_listing_id ?? "");
  const r = byLid.get(lid);
  const f = facts.find((x) => x.sku === (String(p.code || p.ebay_sku || "").trim()));
  const prot = f ? core.protectedReason(f) : "no_facts";
  const ns = f?.newest_sale;
  const lostLabeled = !!(ns && ns.label_known && ns.profit_usd !== null && ns.profit_usd < 0);
  const lossNamed = lostLabeled ? (r && ["under_floor", "ad_cost", "label_cost", "fees"].includes(r.cause) ? "yes" : "NO") : "—";
  if (lostLabeled) losing.push(p.code + " -> " + (r ? r.cause : "no row") + " (" + lossNamed + ")");
  if (!r) unrowed.push(p.code + (prot ? " (" + prot + ")" : ""));
  const frozen = (f?.family_frozen_levers ?? []).join(", ") || (f?.family_role && f.family_role !== "member" ? f.family_role : "—");
  const label = r ? r.label_status : (f?.label_status ?? "—");
  const mkE = r?.evidence?.market ?? null;
  const mflags = (r?.evidence?.flags ?? []).filter((f) => core.MARKET_FLAGS.includes(f)).join(", ") || "—";
  const mv = (v) => (v === null || v === undefined ? "—" : String(v));
  const mcols = [mkE ? "yes" : "no", mv(mkE?.active_count), mv(mkE?.top10_n), mv(mkE?.top10_median_landed), mv(mkE?.active_median_landed), mv(mkE?.price_reference), mv(mkE?.sold_source), mv(mkE?.sell_through_rate), mv(mkE?.demand_tier), esc(mflags)].join(" | ");
  lines.push({ rank: r ? r.rank : 9999, mcols, text: "| " + [r ? r.rank : "—", esc(p.code), esc(lid), p.ebay_item_group_key ? "group" : "single", r ? r.cause : "excluded: " + (prot ?? "?"), r ? (r.lever ?? "none") : "none", label, esc(frozen), lossNamed, esc(r?.hold_reason ?? "—"), money(f?.price_usd), money(f?.floor_usd), mcols].join(" | ") + " |" });
}
lines.sort((a, b) => a.rank - b.rank);

const count = (k) => { const m = {}; for (const r of rows) { const v = r[k] ?? "none"; m[v] = (m[v] ?? 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([a, b]) => a + " " + b).join(", "); };
const code = (s) => BT + s + BT;
const md = [
  "# Dry diagnosis audit — plan 66 phase 19", "",
  "## Summary", "",
  "Read-only run on " + today + " (ET) of the phase 6 diagnosis rules (" + code("listingDiagnosisMode.ts") + ", rules v" + mod.RULES_VERSION + ") against live facts, inside a " + code("READ ONLY") + " transaction with " + code("dry_run") + ". The diagnosis table (migration 20270256) is not applied, so nothing was stored. Marketplace writes: " + res.body.marketplace_writes + ". DB writes: 0.", "",
  "- Active eBay product rows: " + src.products.length,
  "- Distinct listings (group = one): " + res.body.active_listings,
  "- Diagnosis rows: " + rows.length,
  "- Excluded (protected): " + (res.body.excluded.length ? res.body.excluded.join(", ") : "none"),
  "- Missing listing id: " + (res.body.missing_listing_id.length ? res.body.missing_listing_id.join(", ") : "none"),
  "- No diagnosis row: " + (unrowed.length ? unrowed.join(", ") : "none"),
  "- Causes: " + count("cause"),
  "- Levers: " + count("lever"),
  "- Label status: " + count("label_status"),
  "- Market comps rows read: " + (src.market_comps?.length ?? 0) + (src.market_comps_unavailable ? " (unavailable: " + src.market_comps_unavailable + ")" : "") + "; diagnosis rows with evidence.market: " + rows.filter((r) => r.evidence?.market).length,
  "- Labeled losing sales: " + (losing.length ? losing.join("; ") : "none"), "",
  "Label status comes only from " + code("v_brain_order_profit_parts") + ". Missing labels stay " + code("pending") + "; none were invented.", "",
  "## Listings", "",
  "| Rank | SKU | eBay listing | Type | Cause | Lever | Label | Freeze / family | Losing labeled sale named | Hold | Price | Floor | Comps | Active n | Top-10 n | Top-10 median | Active median | Price ref | Sold source | Sell-through | Demand tier | Market flags |",
  "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  ...lines.map((l) => l.text), "",
  "## Reproduce", "",
  code("node scripts/brain/66-listing-diagnosis-audit.mjs") + " (read-only; rewrites this file).", "",
];
writeFileSync(join(ROOT, "docs/plans/brain/66-listing-diagnosis-agent/DIAGNOSIS-AUDIT.md"), md.join("\n"));
console.log(JSON.stringify({ diag_date: today, products: src.products.length, listings: res.body.active_listings, rows: rows.length, excluded: res.body.excluded, missing: res.body.missing_listing_id, unrowed, losing, causes: count("cause"), levers: count("lever"), labels: count("label_status"), market_comps_rows: src.market_comps?.length ?? 0, market_comps_unavailable: src.market_comps_unavailable ?? null, rows_with_market: rows.filter((r) => r.evidence?.market).length, marketplace_writes: res.body.marketplace_writes }));
