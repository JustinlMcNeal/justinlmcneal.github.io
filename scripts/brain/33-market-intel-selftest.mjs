#!/usr/bin/env node
// KK Brain plan 33 market intel -- pure core + wiring self-test (phase 3).
// Run: node scripts/brain/33-market-intel-selftest.mjs
// Imports the pure core (Node 24 type stripping). No network, no DB, no eBay, no Apify.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "marketIntelCore.ts");
const CORE = read("supabase", "functions", "_shared", "marketIntelCore.ts");
const INDEX = read("supabase", "functions", "brain-ebay-pulse", "index.ts");
const MIG = read("supabase", "migrations", "20270240_brain_market_intel.sql");
const VIEWS = read("supabase", "migrations", "20270240b_brain_market_intel_views.sql");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Purity + source scan (no eBay page fetch, no Apify, no outbound HTTP)
check("core has no imports", () => !/^\s*import\s/m.test(CORE));
check("core: no Deno, node:, URL imports, fetch, jsr, npm", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(CORE));
const start = INDEX.indexOf("async function runCompsMode(");
const end = INDEX.indexOf("type ImageGapScanSkip", start);
const RUNNER = start >= 0 && end > start ? INDEX.slice(start, end) : "";
check("runner block found", () => RUNNER.length > 500);
check("runner: no fetch / HTTP / token / safe-act", () => !/\bfetch\(|https?:\/\/|getAccessToken|brain-safe-act|XMLHttpRequest/.test(RUNNER));
const SCAN = [CORE, RUNNER, MIG, VIEWS].join("\n");
check("no Apify client / actor call in plan 33 code", () => !/apify\.com|api\.apify|apify-client|ApifyClient|\.actor\(|run-sync/i.test(SCAN));
check("no ebay.com page URLs", () => !/https?:\/\/(www\.)?ebay\.com|terapeak\.|sellerhub\./i.test(SCAN));
check("no price / listing write in runner", () => !/ebay_price_cents\s*:|\.from\("products"\)\.update|bulkUpdatePrice|offer\/|inventory_item/i.test(RUNNER));
check("no node: imports under supabase/functions core/runner", () => !/from "node:/.test(CORE + RUNNER));

// Wiring
check("Mode type has comps modes", () => /\| "comps_ingest" \| "comps_void"/.test(INDEX));
check("mode parse has comps_ingest + comps_void", () => /body\?\.mode === "comps_ingest"/.test(INDEX) && /body\?\.mode === "comps_void"/.test(INDEX));
check("dispatch before runAllSensors and cron refused", () => {
  const d = INDEX.indexOf('if (mode === "comps_ingest" || mode === "comps_void")');
  const r = INDEX.indexOf("await runAllSensors(");
  return d > 0 && (r < 0 || d < r) && /if \(isCron\) return json\(\{ ok: false, mode, error: "admin_or_service_only"/.test(INDEX.slice(d, d + 400));
});
check("import from marketIntelCore", () => /from "\.\.\/_shared\/marketIntelCore\.ts"/.test(INDEX));

// Views in migration
check("views exist (price position, title gaps, own demand)", () => ["v_brain_market_price_position", "v_brain_market_title_gaps", "v_brain_market_own_demand"].every((v) => VIEWS.includes("CREATE OR REPLACE VIEW public." + v)));
check("views security_invoker + anon revoked", () => (VIEWS.match(/security_invoker = true/g) || []).length === 4 && /FROM PUBLIC, anon[,;]/.test(VIEWS));
check("views exclude voided and test", () => /c\.voided_at IS NULL AND i\.voided_at IS NULL/.test(VIEWS) && /c\.is_test = false AND i\.is_test = false/.test(VIEWS));
check("views migration header marks apply state", () => /(NOT APPLIED|APPLIED 20)/.test(VIEWS));

// Sources
check("allowlist matches migration CHECK", () => eq([...C.ALLOWED_SOURCES], ["own_sales", "own_analytics", "ebay_api_own", "seller_hub_export_paste", "terapeak_export_paste"]) && C.ALLOWED_SOURCES.every((s) => MIG.includes("'" + s + "'")));
check("apify / scrape sources refused", () => !C.isAllowedSource("apify") && !C.isAllowedSource("ebay_scrape") && !C.isAllowedSource(null));
check("ingest plan refuses bad source", () => C.buildIngestPlan({ source: "apify_actor", paste: "title,price\nx,1" }).error === "source_not_allowed");
check("ingest plan refuses non-paste source", () => C.buildIngestPlan({ source: "ebay_api_own", rows: [{ title: "x" }] }).error === "source_not_pasteable");

// Parsing
check("money parse", () => C.moneyToCents("$12.99") === 1299 && C.moneyToCents("USD 1,299.00") === 129900 && C.moneyToCents("-3") === null && C.moneyToCents("abc") === null);
check("date parse", () => C.toIsoDate("2026-12-03") === "2026-12-03" && C.toIsoDate("12/3/2026") === "2026-12-03" && C.toIsoDate("") === null);
check("keywords drop stopwords + numbers + dupes", () => eq(C.titleKeywords("NEW Koi Fish Lucky Coin 2 pcs koi FREE shipping"), ["koi", "fish", "lucky", "coin"]));
const CSV = 'Item title,Avg sold price,Avg shipping,Total sold,Custom label,Date last sold\n"Koi Fish Lucky Coin, Gold",$8.99,$1.00,12,KK-0069,12/01/2026\nElephant Coin,7.50,,3,,2026-11-30\n,,,,,\nBad Row,abc,,1,,\n';
const P = C.parsePaste(CSV);
check("csv parse rows + quoted comma", () => P.rows.length === 2 && P.rows[0].title === "Koi Fish Lucky Coin, Gold" && P.rows[0].price_cents === 899 && P.rows[0].shipping_cents === 100 && P.rows[0].sold_qty === 12 && P.rows[0].sku === "KK-0069" && P.rows[0].observed_on === "2026-12-01");
check("csv parse errors: empty + bad price", () => P.errors.some((e) => /empty/.test(e)) && P.errors.some((e) => /bad_price/.test(e)));
check("tsv parse", () => { const r = C.parsePaste("Title\tPrice\tSold\nBlue Bag\t$5\t2"); return r.rows.length === 1 && r.rows[0].price_cents === 500 && r.rows[0].sold_qty === 2; });
check("missing title/sku column refused", () => C.parsePaste("foo,bar\n1,2").errors[0] === "missing_title_or_sku_column");
check("empty paste refused", () => C.parsePaste("  ").errors[0] === "empty_paste");
check("ingest plan from paste: import + comps rows, is_test carried", () => {
  const p = C.buildIngestPlan({ source: "terapeak_export_paste", label: "test", is_test: true, paste: CSV });
  return p.ok && p.import_row.row_count === 2 && p.import_row.is_test === true && p.comp_rows.every((r) => r.is_test === true && r.source === "terapeak_export_paste" && r.currency === "USD");
});
check("ingest plan from rows (own_sales)", () => { const p = C.buildIngestPlan({ source: "own_sales", rows: [{ sku: "KK-0100", price_cents: 1500, sold_qty: 1 }] }); return p.ok && p.comp_rows[0].price_cents === 1500; });
check("no buyer fields kept", () => !Object.keys(C.buildIngestPlan({ source: "own_sales", rows: [{ sku: "KK-1", buyer: "x", buyer_name: "y" }] }).comp_rows[0]).some((k) => /buyer/.test(k)));

// Void
check("void plan validates uuid + reason", () => C.buildVoidPlan({ import_id: "x", reason: "r" }).error === "bad_import_id" && C.buildVoidPlan({ import_id: "11111111-2222-3333-4444-555555555555", reason: " " }).error === "void_reason_required" && C.buildVoidPlan({ import_id: "11111111-2222-3333-4444-555555555555", reason: "test row" }).ok);

// Proposals
const ET = "2026-12-14";
const price = (sku, position, extra = {}) => ({ sku, position, own_price_cents: 1999, comp_median_cents: 1500, comp_count: 5, gap_pct: 33.3, ebay_do_not_list: false, site_only_backorder: false, ...extra });
const gap = (sku, keyword, hits = 3, extra = {}) => ({ sku, keyword, comp_hits: hits, ebay_do_not_list: false, site_only_backorder: false, ...extra });
check("one proposal per SKU per day (price + keywords merged)", () => {
  const r = C.buildGapProposals({ prices: [price("KK-0100", "above")], gaps: [gap("KK-0100", "vintage"), gap("KK-0100", "brass", 5)], etDate: ET });
  return r.proposals.length === 1 && r.proposals[0].dedupe_key === "market_intel:KK-0100:" + ET && eq(r.proposals[0].metrics_before.keywords, ["brass", "vintage"]);
});
check("proposals are proposed + propose_only", () => { const p = C.buildGapProposals({ prices: [price("KK-0100", "below")], gaps: [], etDate: ET }).proposals[0]; return p.status === "proposed" && p.usage_class === "light" && p.policy_flags.propose_only === true && /no price or listing change/.test(p.rationale); });
check("in_band / unknown price gives no proposal", () => C.buildGapProposals({ prices: [price("KK-0100", "in_band"), price("KK-0101", "unknown")], gaps: [], etDate: ET }).proposals.length === 0);
check("frozen adult coins never targeted", () => { const r = C.buildGapProposals({ prices: [price("KK-0025", "above"), price("kk-0034", "below")], gaps: [gap("KK-0034B", "adult")], etDate: ET }); return r.proposals.length === 0 && r.skipped.every((s) => s.reason === "frozen_coin") && r.skipped.length === 3; });
check("sellable coins can be market targets", () => C.buildGapProposals({ prices: [price("KK-0067", "above")], gaps: [], etDate: ET }).proposals.length === 1);
check("DO-NOT-LIST true skipped", () => C.buildGapProposals({ prices: [price("KK-0033", "above", { ebay_do_not_list: true })], gaps: [], etDate: ET }).skipped[0].reason === "do_not_list");
check("DO-NOT-LIST null fails closed", () => C.buildGapProposals({ prices: [], gaps: [gap("KK-0200", "x", 3, { ebay_do_not_list: null })], etDate: ET }).skipped[0].reason === "do_not_list");
check("backorder skipped", () => C.buildGapProposals({ prices: [price("KK-0300", "above", { site_only_backorder: true })], gaps: [], etDate: ET }).skipped[0].reason === "backorder");
check("dedupe: already today skipped", () => { const r = C.buildGapProposals({ prices: [price("KK-0100", "above")], gaps: [], etDate: ET, existingKeys: ["market_intel:KK-0100:" + ET] }); return r.proposals.length === 0 && r.skipped[0].reason === "already_today"; });
check("keywords capped at 5", () => C.buildGapProposals({ prices: [], gaps: ["a1x", "b2x", "c3x", "d4x", "e5x", "f6x"].map((k) => gap("KK-0100", k)), etDate: ET }).proposals[0].metrics_before.keywords.length === 5);
check("frozen helper", () => C.isFrozenSku("kk-0025") && C.isFrozenSku("KK-0034B") && !C.isFrozenSku("KK-0067") && !C.isFrozenSku("KK-0068"));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
