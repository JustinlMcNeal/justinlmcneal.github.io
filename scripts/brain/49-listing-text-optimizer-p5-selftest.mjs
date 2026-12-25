#!/usr/bin/env node
// KK Brain plan 49 listing text optimizer -- phase 5 self-test (nightly mode, cron files, catalog, runbook).
// Run: node scripts/brain/49-listing-text-optimizer-p5-selftest.mjs
// Imports supabase/functions/_shared/listingTextOptimizeNightly.ts (Node 24 type stripping) and reads the
// brain-ebay-pulse source, cron files, catalog and runbook as text. No network, no eBay, no model, no DB.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const rd = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const NIGHTLY_PATH = join(ROOT, "supabase", "functions", "_shared", "listingTextOptimizeNightly.ts");
const NIGHTLY_SRC = rd("supabase", "functions", "_shared", "listingTextOptimizeNightly.ts");
const PULSE = rd("supabase", "functions", "brain-ebay-pulse", "index.ts");
const N = await import(pathToFileURL(NIGHTLY_PATH).href);
const C = await import(pathToFileURL(join(ROOT, "supabase", "functions", "_shared", "listingTextOptimizeCore.ts")).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const DAY = 86400000;
const NOW = Date.parse("2026-12-14T09:00:00Z"); // 4:00 AM EST

// ---------------------------------------------------------------------------
// Purity
// ---------------------------------------------------------------------------
check("nightly: only sibling .ts imports", () => NIGHTLY_SRC.split("\n").filter((l) => /^\s*import\s/.test(l)).length > 0 && /from "\.\/listingTextOptimizeCore\.ts";/.test(NIGHTLY_SRC) && !/from "(?!\.\/)[^"]*"/.test(NIGHTLY_SRC));
check("nightly: no Deno, node:, URL imports, fetch", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(NIGHTLY_SRC));
check("pulse: no node: imports", () => !/from "node:/.test(PULSE));

// ---------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------
const P = (id, sku, extra = {}) => ({ id, code: sku, ebay_sku: sku, ebay_status: "active", ebay_do_not_list: false, site_only_backorder: false, ebay_item_group_key: null, ...extra });
function input(over = {}) {
  const products = over.products ?? [P("p1", "KK-0001"), P("p2", "KK-0002"), P("p3", "KK-0003")];
  return {
    products,
    sellable: over.sellable ?? new Map(products.map((p) => [p.id, 2])),
    openExperimentSkus: over.open ?? new Set(),
    trials: over.trials ?? [],
    champions: over.champions ?? [],
    scores: over.scores ?? new Map([["KK-0001", 60], ["KK-0002", 20], ["KK-0003", 40]]),
    profitPerUnit: over.ppu ?? new Map(),
  };
}
const skus = (r) => r.picks.map((p) => p.sku);

check("rank: lowest eBay score first", () => JSON.stringify(skus(N.buildNightlyCandidates(input(), NOW))) === JSON.stringify(["KK-0002", "KK-0003", "KK-0001"]));
check("rank: profit per unit breaks score ties", () => {
  const r = N.buildNightlyCandidates(input({ scores: new Map([["KK-0001", 10], ["KK-0002", 10], ["KK-0003", 10]]), ppu: new Map([["KK-0001", 500], ["KK-0002", 100], ["KK-0003", 300]]) }), NOW);
  return skus(r).join(",") === "KK-0002,KK-0003,KK-0001";
});
check("do-not-list true and null both skipped (fail closed)", () => {
  const r = N.buildNightlyCandidates(input({ products: [P("p1", "KK-0001", { ebay_do_not_list: true }), P("p2", "KK-0002", { ebay_do_not_list: null }), P("p3", "KK-0003")] }), NOW);
  return skus(r).join(",") === "KK-0003" && r.skipped.ebay_do_not_list === 1 && r.skipped.do_not_list_unknown === 1;
});
check("DNL codes skipped even if the flag reads false", () => {
  const r = N.buildNightlyCandidates(input({ products: [P("p1", "KK-0025"), P("p2", "KK-0033"), P("p3", "KK-0003")] }), NOW);
  return skus(r).join(",") === "KK-0003" && r.skipped.do_not_list_code === 2;
});
check("site-only backorder (true or unknown) skipped", () => {
  const r = N.buildNightlyCandidates(input({ products: [P("p1", "KK-0001", { site_only_backorder: true }), P("p2", "KK-0002", { site_only_backorder: null }), P("p3", "KK-0003")] }), NOW);
  return skus(r).join(",") === "KK-0003" && r.skipped.site_only_backorder === 1 && r.skipped.site_only_backorder_unknown === 1;
});
check("variation group stays eligible; no stock, open experiment, not active skipped", () => {
  const products = [P("p1", "KK-0001", { ebay_item_group_key: "G1" }), P("p2", "KK-0002"), P("p3", "KK-0003"), P("p4", "KK-0004", { ebay_status: "ended" }), P("p5", "KK-0005")];
  const r = N.buildNightlyCandidates(input({ products, sellable: new Map([["p1", 2], ["p2", 0], ["p3", 3], ["p4", 3], ["p5", 1]]), open: new Set(["KK-0003"]) }), NOW);
  return skus(r).join(",") === "KK-0001,KK-0005" && !r.skipped.variation_group && r.skipped.no_stock === 1 && r.skipped.open_experiment === 1 && r.skipped.not_active === 1;
});
check("group with product code and no parent ebay_sku stays eligible", () => {
  const r = N.buildNightlyCandidates(input({ products: [P("p1", "KK-0016", { ebay_sku: null, ebay_item_group_key: "KK-0016-GROUP" })] }), NOW);
  return skus(r).join(",") === "KK-0016";
});
check("14-day churn: a forward write 5 days ago skips; a restore does not count; test trials ignored", () => {
  const trials = [
    { product_id: "p1", field: "ebay_title", kind: "forward", status: "live", is_test: false, written_at: new Date(NOW - 5 * DAY).toISOString() },
    { product_id: "p2", field: "ebay_title", kind: "restore", status: "restored", is_test: false, written_at: new Date(NOW - 1 * DAY).toISOString() },
    { product_id: "p3", field: "ebay_title", kind: "forward", status: "live", is_test: true, written_at: new Date(NOW - 1 * DAY).toISOString() },
  ];
  const r = N.buildNightlyCandidates(input({ trials }), NOW);
  return skus(r).join(",") === "KK-0002,KK-0003" && r.skipped.churn_limit === 1;
});
check("forward write 15 days ago is eligible again", () => {
  const trials = [{ product_id: "p1", field: "ebay_title", kind: "forward", status: "reverted", is_test: false, written_at: new Date(NOW - 15 * DAY).toISOString() }];
  return skus(N.buildNightlyCandidates(input({ trials }), NOW)).includes("KK-0001");
});
check("resting title champion -> description lever; both resting -> skipped", () => {
  const later = new Date(NOW + 5 * DAY).toISOString();
  const champions = [
    { product_id: "p1", field: "ebay_title", next_challenge_at: later },
    { product_id: "p2", field: "ebay_title", next_challenge_at: later },
    { product_id: "p2", field: "ebay_description", next_challenge_at: later },
  ];
  const r = N.buildNightlyCandidates(input({ champions }), NOW);
  const p1 = r.picks.find((p) => p.sku === "KK-0001");
  return p1 && p1.lever === "ebay_description" && p1.role === "initial" && !skus(r).includes("KK-0002") && r.skipped.no_lever_open === 1;
});
check("due title champion -> challenger, ranked after fresh SKUs", () => {
  const champions = [{ product_id: "p2", field: "ebay_title", next_challenge_at: new Date(NOW - DAY).toISOString() }];
  const r = N.buildNightlyCandidates(input({ champions }), NOW);
  const last = r.picks[r.picks.length - 1];
  return last.sku === "KK-0002" && last.role === "challenger" && last.lever === "ebay_title";
});
check("pool limit honored", () => N.buildNightlyCandidates(input(), NOW, 2).picks.length === 2);
check("missing ebay_sku skipped", () => N.buildNightlyCandidates(input({ products: [P("p1", "", { ebay_sku: null })] }), NOW).skipped.no_ebay_sku === 1);

// ---------------------------------------------------------------------------
// Result classify, stop codes, budget, hour, health
// ---------------------------------------------------------------------------
check("classify written / readback_failed", () => N.classifyAutoResult(200, { ok: true, written: true, read_back: true }).kind === "written" && N.classifyAutoResult(200, { ok: true, written: true, read_back: false }).kind === "readback_failed");
check("classify preview (dry_run)", () => N.classifyAutoResult(200, { ok: true, dry_run: true, written: false }).kind === "preview");
check("classify stop codes", () => ["kill_switch_off", "act_type_disabled", "daily_cap_reached", "usage_gate", "settings_unavailable", "model_unconfigured"].every((c) => N.classifyAutoResult(200, { ok: false, error: c }).kind === "stop"));
check("classify draft failures (model + validation) and title_refused", () => {
  const a = N.classifyAutoResult(200, { ok: false, error: "model_failed", draft_failed: true });
  const b = N.classifyAutoResult(200, { ok: false, error: "draft_refused", draft_failed: true, title_refused: true });
  return a.kind === "draft_failed" && !a.title_refused && b.kind === "draft_failed" && b.title_refused;
});
check("classify plain refusal (edited_elsewhere) is not a failure", () => N.classifyAutoResult(200, { ok: false, error: "edited_elsewhere" }).kind === "refused");
check("classify 401/403 auth_failed, 500 / timeout failed", () => N.classifyAutoResult(401, { ok: false, error: "unauthorized" }).kind === "auth_failed" && N.classifyAutoResult(500, { ok: false, error: "listing_auto_failed" }).kind === "failed" && N.classifyAutoResult(null, null).kind === "failed");
check("write budget: cap remaining respected", () => N.nightlyWriteBudget(5) === 5 && N.nightlyWriteBudget(2) === 2 && N.nightlyWriteBudget(0) === 0 && N.nightlyWriteBudget(null) === 0 && N.nightlyWriteBudget(-1) === 0);
check("max calls bounded", () => N.NIGHTLY_MAX_CALLS >= 12 && N.NIGHTLY_MAX_CALLS <= 24);
check("hour: 09:00Z in December = 4 AM EST runs; 08:00Z (3 AM) skips", () => N.shouldRunAtHour(Date.parse("2026-12-14T09:00:00Z")) && !N.shouldRunAtHour(Date.parse("2026-12-14T08:00:00Z")));
check("hour: 08:00Z in July = 4 AM EDT runs; 09:00Z skips", () => N.shouldRunAtHour(Date.parse("2027-07-14T08:00:00Z")) && !N.shouldRunAtHour(Date.parse("2027-07-14T09:00:00Z")));
check("hour: dry_run and force skip the guard", () => N.shouldRunAtHour(Date.parse("2026-12-14T15:00:00Z"), { dryRun: true }) && N.shouldRunAtHour(Date.parse("2026-12-14T15:00:00Z"), { force: true }));
check("health: none on a clean run or 2 draft failures", () => N.nightlyHealthReason({ runFailures: [], readbackFailedSkus: [], draftFailures: 2 }) === null);
check("health: 3 draft failures, run failure, read-back failure", () =>
  /3 model or validation failures/.test(N.nightlyHealthReason({ runFailures: [], readbackFailedSkus: [], draftFailures: 3 }) || "") &&
  /run failed/.test(N.nightlyHealthReason({ runFailures: ["pick_failed"], readbackFailedSkus: [], draftFailures: 0 }) || "") &&
  /read-back/.test(N.nightlyHealthReason({ runFailures: [], readbackFailedSkus: ["KK-0001"], draftFailures: 0 }) || ""));
check("health dedupe key is listing-text-optimize-fail:<eastern_date>", () => C.healthDedupeKey(NOW) === "listing-text-optimize-fail:2026-12-14" && C.healthDedupeKey(Date.parse("2026-12-14T03:00:00Z")) === "listing-text-optimize-fail:2026-12-13");

// ---------------------------------------------------------------------------
// brain-ebay-pulse wiring (static)
// ---------------------------------------------------------------------------
const blockStart = PULSE.indexOf("// BEGIN brain/49-listing-text-optimizer phase 5");
const blockEnd = PULSE.indexOf("// END brain/49-listing-text-optimizer phase 5");
const BLOCK = blockStart >= 0 && blockEnd > blockStart ? PULSE.slice(blockStart, blockEnd) : "";
check("pulse: phase 5 block present", () => BLOCK.length > 0);
check("pulse: Mode type and parser include listing_text_optimize", () => /type Mode = [^;]*"listing_text_optimize"/.test(PULSE) && /body\?\.mode === "listing_text_optimize"\s*\n\s*\? "listing_text_optimize"/.test(PULSE));
check("pulse: dispatch before runAllSensors", () => {
  const d = PULSE.indexOf('if (mode === "listing_text_optimize")');
  const s = PULSE.indexOf("await runAllSensors(");
  return d > 0 && (s < 0 || d < s);
});
check("pulse: admin JWT may only dry_run (403)", () => /if \(mode === "listing_text_optimize"\) \{\s*\n\s*if \(adminUserId && !dryRun\)[\s\S]{0,300}403\)/.test(PULSE));
check("pulse: calls brain-safe-act listing_auto with x-cron-secret", () => /functions\/v1\/brain-safe-act/.test(BLOCK) && /headers\["x-cron-secret"\] = cronSecret/.test(BLOCK) && /mode: LISTING_AUTO_MODE/.test(BLOCK));
check("pulse: settle first, then write actions", () => BLOCK.indexOf('action: "settle"') > 0 && BLOCK.indexOf('action: "settle"') < BLOCK.indexOf('action: "write"'));
check("pulse: dry_run passed through and health skipped on dry_run", () => /dry_run: opts\.dryRun/.test(BLOCK) && /reason && !opts\.dryRun/.test(BLOCK));
check("pulse: write loop bounded by cap budget and NIGHTLY_MAX_CALLS", () => /written >= writeCap/.test(BLOCK) && /calls >= NIGHTLY_MAX_CALLS/.test(BLOCK) && /nightlyWriteBudget\(/.test(BLOCK));
check("pulse: health note via writeTextOptimizeHealthNote inside try", () => /try \{\s*\n\s*healthNote = await writeTextOptimizeHealthNote/.test(BLOCK));
check("pulse: hour guard via shouldRunAtHour", () => /shouldRunAtHour\(started/.test(BLOCK));
check("pulse: no buyer fields read (code lines)", () => !/buyer|ship_to|customer_name|username/i.test(BLOCK.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n")));
check("pulse: no direct eBay or model call in the block", () => !/api\.ebay|openai|chat\/completions|ebay-manage-listing/i.test(BLOCK));

// ---------------------------------------------------------------------------
// Cron files, catalog, runbook, setup placeholders
// ---------------------------------------------------------------------------
const CRON = rd("supabase", "SETUP_LISTING_TEXT_OPTIMIZE_CRON.sql");
const SCHED = rd("scripts", "supabase", "schedule-listing-text-optimize-cron.mjs");
for (const [name, src] of [["SETUP_LISTING_TEXT_OPTIMIZE_CRON.sql", CRON], ["schedule-listing-text-optimize-cron.mjs", SCHED]]) {
  check(name + ": job name, schedule, body, timeout", () => src.includes("brain-listing-text-optimize-daily") && src.includes("0 8,9 * * *") && /"mode":\s*"listing_text_optimize"|mode\\?":\s*\\?"listing_text_optimize/.test(src) && src.includes("timeout_milliseconds := 120000") && src.includes("/functions/v1/brain-ebay-pulse"));
  check(name + ": x-cron-secret header", () => /'x-cron-secret'/.test(src));
}
check("cron SQL: placeholders only (no JWT or long secret)", () => CRON.includes("'x-cron-secret', '<CRON_SECRET>'") && CRON.includes("<SUPABASE_SERVICE_ROLE_KEY>") && !/eyJ[A-Za-z0-9_-]{10,}/.test(CRON));
check("schedule script: secrets from env only, --dry-run masks", () => /process\.argv\.includes\("--dry-run"\)/.test(SCHED) && /buildSql\("<SUPABASE_SERVICE_ROLE_KEY>", "<CRON_SECRET>"\)/.test(SCHED) && !/eyJ[A-Za-z0-9_-]{10,}/.test(SCHED));
for (const f of ["SETUP_EBAY_SYNC_CRON.sql", "SETUP_EBAY_FINANCES_CRON.sql"]) {
  check(f + ": x-cron-secret placeholder header", () => /['"]x-cron-secret['"]\s*[:,]\s*['"]<CRON_SECRET>['"]/.test(rd("supabase", f)));
}
const CAT = rd("js", "admin", "brain", "crewAutomations.js");
check("crewAutomations: Title and listing text entry for plan 49", () => {
  const i = CAT.indexOf('name: "Title and listing text"');
  const seg = i >= 0 ? CAT.slice(i, CAT.indexOf("},", i)) : "";
  return seg.length > 0 && /plan: "[^"]*49[^"]*"/.test(seg) && /4:00 AM ET|4 AM ET/.test(seg);
});
check("runbook exists with cron, health and rollback", () => {
  const p = join(ROOT, "docs", "ops", "listing-text-optimizer.md");
  if (!existsSync(p)) return false;
  const md = readFileSync(p, "utf8");
  return md.includes("brain-listing-text-optimize-daily") && md.includes("listing-text-optimize-fail:") && /## Rollback/.test(md) && md.includes("listing_text_optimize");
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
