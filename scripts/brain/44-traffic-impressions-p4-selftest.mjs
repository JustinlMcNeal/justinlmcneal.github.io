// brain/44-traffic-impressions phase 4: offline self-test for _shared/ebayTrafficReport.ts.
// No network. Run: node scripts/brain/44-traffic-impressions-p4-selftest.mjs
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = join(ROOT, "supabase/functions/_shared/ebayTrafficReport.ts");
const src = readFileSync(SRC, "utf8");
const m = await import(pathToFileURL(SRC).href);

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log("ok   " + name); } else { fail++; console.log("FAIL " + name); } };

// Static
ok("no Deno URL imports", !/from\s+["']https?:/.test(src));
ok("no node:* imports", !/from\s+["']node:/.test(src));
ok("never requests LISTING_IMPRESSION_TOTAL", !src.includes("LISTING_IMPRESSION_TOTAL"));
ok("no fetch call (no live API)", !/\bfetch\s*\(/.test(src));

// Metric names
ok("requests TOTAL_IMPRESSION_TOTAL", m.TRAFFIC_METRICS.includes("TOTAL_IMPRESSION_TOTAL"));
ok("requests all seven metrics including search impressions/views", ["TOTAL_IMPRESSION_TOTAL","LISTING_VIEWS_TOTAL","LISTING_IMPRESSION_SEARCH_RESULTS_PAGE","LISTING_VIEWS_SOURCE_SEARCH_RESULTS_PAGE","CLICK_THROUGH_RATE","SALES_CONVERSION_RATE","TRANSACTION"].every((k) => m.TRAFFIC_METRICS.includes(k)) && m.TRAFFIC_METRICS.length === 7);

// Query
const q = m.buildTrafficQuery("2026-12-13");
ok("dimension LISTING", q.dimension === "LISTING");
ok("metric list joined", q.metric === m.TRAFFIC_METRICS.join(","));
ok("one-day EBAY_US filter", q.filter === "marketplace_ids:{EBAY_US},date_range:[20261213..20261213]");
const q2 = m.buildTrafficQuery("20261213", ["377130200759", "bad", "123"]);
ok("listing_ids filter keeps numeric ids", q2.filter.endsWith(",listing_ids:{377130200759|123}"));
const url = m.buildTrafficUrl("2026-12-13");
ok("url targets traffic_report", url.startsWith("https://api.ebay.com/sell/analytics/v1/traffic_report?dimension=LISTING&metric="));
ok("url encodes filter", url.includes("filter=marketplace_ids%3A%7BEBAY_US%7D%2Cdate_range%3A%5B20261213..20261213%5D"));
let threw = false; try { m.toEbayDate("12/13/2026"); } catch { threw = true; }
ok("bad date throws", threw);

// Eastern days
const now = new Date("2026-12-15T04:30:00Z"); // 23:30 Dec 14 Eastern
const days = m.importDays(now);
ok("import days = yesterday and day before (Eastern)", days[0] === "2026-12-13" && days[1] === "2026-12-12");

// Positional parsing (header order differs from request order on purpose)
const report = {
  header: {
    dimensionKeys: [{ key: "LISTING", dataType: "STRING" }],
    metrics: [
      { key: "TRANSACTION" }, { key: "CLICK_THROUGH_RATE" }, { key: "TOTAL_IMPRESSION_TOTAL" },
      { key: "SALES_CONVERSION_RATE" }, { key: "LISTING_VIEWS_TOTAL" },
      { key: "LISTING_IMPRESSION_SEARCH_RESULTS_PAGE" }, { key: "LISTING_VIEWS_SOURCE_SEARCH_RESULTS_PAGE" },
    ],
  },
  records: [
    { dimensionValues: [{ value: "377130200759", applicable: true }],
      metricValues: [{ value: 3, applicable: true }, { value: 0.032, applicable: true }, { value: 1200, applicable: true },
                     { value: 0.021, applicable: true }, { value: 142, applicable: true },
                     { value: 500, applicable: true }, { value: 16, applicable: true }] },
    { dimensionValues: [{ value: "999", applicable: true }],
      metricValues: [{ value: 0, applicable: false }, { value: 0.5, applicable: false }, { value: "40", applicable: true },
                     { value: null, applicable: true }, { value: 7, applicable: false },
                     { value: 10, applicable: false }, { value: 2, applicable: false }] },
    { dimensionValues: [{ value: "", applicable: true }], metricValues: [] },
  ],
};
const rows = m.parseTrafficReport(report, "20261213", new Map([["377130200759", "KK-0100"]]));
ok("skips empty listing id", rows.length === 2);
const a = rows[0], b = rows[1];
ok("positional: impressions", a.impressions === 1200);
ok("positional: views", a.views === 142);
ok("positional: search_impressions", a.search_impressions === 500);
ok("positional: search_views", a.search_views === 16);
ok("positional: ctr", a.click_through_rate === 0.032);
ok("positional: conversion", a.sales_conversion_rate === 0.021);
ok("positional: transactions", a.transactions === 3);
ok("metric_date YYYY-MM-DD", a.metric_date === "2026-12-13");
ok("maps listing id to product code", a.product_code === "KK-0100");
ok("unmapped listing -> null product code", b.product_code === null);
ok("string number parsed", b.impressions === 40);
ok("applicable:false count -> 0", b.views === 0 && b.transactions === 0 && b.search_impressions === 0 && b.search_views === 0);
ok("applicable:false rate -> null", b.click_through_rate === null);
ok("null rate -> null", b.sales_conversion_rate === null);
const rows2 = m.parseTrafficReport(report, "2026-12-13", { "999": "KK-0200" });
ok("object map works", rows2[1].product_code === "KK-0200");
ok("empty report -> []", m.parseTrafficReport({}, "2026-12-13").length === 0);

// scope_missing
ok("401 -> scope_missing", m.classifyTrafficError(401, "") === "scope_missing");
ok("403 -> scope_missing", m.classifyTrafficError(403, {}) === "scope_missing");
ok("insufficient scope body -> scope_missing", m.classifyTrafficError(400, { errors: [{ message: "Insufficient permissions to fulfill the request." }] }) === "scope_missing");
ok("invalid_scope -> scope_missing", m.classifyTrafficError(400, '{"error":"invalid_scope"}') === "scope_missing");
ok("50002 metric error -> error", m.classifyTrafficError(400, { errors: [{ errorId: 50002, message: "Invalid metric" }] }) === "error");
ok("500 -> error", m.classifyTrafficError(500, "boom") === "error");
ok("200 -> ok", m.classifyTrafficError(200, {}) === "ok");

// detail has no token text
const det = m.safeDetail('Authorization: Bearer v^1.1#i^1#abc.def {"access_token":"secret123"}');
ok("safeDetail redacts tokens", !det.includes("secret123") && !det.includes("abc.def"));

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
