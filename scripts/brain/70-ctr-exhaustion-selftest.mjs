#!/usr/bin/env node
// KK Brain plan 70 phase 4 -- CTR exhaustion core selftest.
// Run: node scripts/brain/70-ctr-exhaustion-selftest.mjs
// Pure: no network, no eBay, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE = join(ROOT, "supabase", "functions", "_shared", "listingCtrExhaustionCore.ts");
const SRC = readFileSync(CORE, "utf8");
const X = await import(pathToFileURL(CORE).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const NOW = "2026-12-21T12:00:00Z";
const daysAgo = (n) => new Date(Date.parse(NOW) - n * 86400000).toISOString();
let n = 0;
const row = (o) => ({ id: "e" + (++n), sku: "KK-T", status: "reverted", is_test: false, closed_at: daysAgo(10), ...o });
const title = (o = {}) => row({ lever: "title", change_text: "title: New Better Title", ...o });
const hero = (o = {}) => row({ lever: "image", change_text: "swap hero photo", policy_flags: { edit: "crop" }, ...o });
const ex = (rows) => X.ctrExhaustion(rows, NOW, { ctr_exhaust_window_days: 90, ctr_exhaust_max_fails: 2 });

check("1 failure -> not exhausted", () => { const r = ex([title()]); return !r.exhausted && r.experiment_ids.length === 1; });
check("2 title failures -> exhausted", () => { const r = ex([title(), title({ status: "inconclusive" })]); return r.exhausted && r.experiment_ids.length === 2; });
check("hero + title -> exhausted with both targets", () => { const r = ex([hero(), title()]); return r.exhausted && r.reasons.includes("hero_and_title_failed") && r.failed_targets.join() === "hero,title"; });
check("keep does not count", () => !ex([title({ status: "kept", outcome: "keep" }), title()]).exhausted);
check("cancelled does not count", () => !ex([title({ status: "cancelled" }), title()]).exhausted);
check("skipped does not count", () => !ex([title({ status: "skipped" }), title()]).exhausted);
check("description edit never counts", () => !X.isSearchCardChange(row({ lever: "description", change_text: "new desc" })));
check("ebay_description edit never counts", () => !X.isSearchCardChange(row({ lever: "ebay_description", change_text: "x" })));
check("aspects / item_specifics edit never counts", () => !X.isSearchCardChange(row({ lever: "aspects" })) && !X.isSearchCardChange(row({ lever: "item_specifics" })) && !X.isSearchCardChange(row({ lever: "ebay_aspects" })));
check("title row whose text is a description never counts", () => !X.isSearchCardChange(title({ change_text: "description: long new body" })));
check("title row with listing_lever ebay_description never counts", () => !X.isSearchCardChange(title({ change_text: "Better words", policy_flags: { listing_lever: "ebay_description" } })));
check("gallery append (unused_real_append) never counts", () => !X.isSearchCardChange(row({ lever: "image", change_text: "add photos", policy_flags: { edit: "unused_real_append" } })));
check("reorder never counts (flag only, text silent)", () => !X.isSearchCardChange(row({ lever: "image", change_text: "photo update", policy_flags: { edit: "reorder" } })));
check("brighten never counts", () => !X.isSearchCardChange(row({ lever: "image", change_kind: "brighten" })));
check("image row with no hero hint never counts", () => !X.isSearchCardChange(row({ lever: "image", change_text: "revive photos" })));
check("hero crop counts", () => X.isSearchCardChange(hero()));
check("true title counts", () => X.isSearchCardChange(title()));
check("price / ads / best_offer / multi_buy / category never count", () => ["price", "ads", "best_offer", "multi_buy", "category"].every((l) => !X.isSearchCardChange(row({ lever: l }))));
check("91-day-old row is outside window", () => !ex([title({ closed_at: daysAgo(91) }), title()]).exhausted);
check("test row does not count", () => !ex([title({ is_test: true }), title()]).exhausted);
check("2 description + 1 title = not exhausted", () => { const r = ex([row({ lever: "description" }), title({ change_text: "description: body" }), title()]); return !r.exhausted && r.experiment_ids.length === 1; });
check("cfg max_fails 3 needs 3 title failures", () => !X.ctrExhaustion([title(), title()], NOW, { ctr_exhaust_window_days: 90, ctr_exhaust_max_fails: 3 }).exhausted);
check("default cfg works", () => X.ctrExhaustion([title(), title()], NOW).exhausted);
check("module has no I/O", () => !/\b(fetch|Deno\.|from\s+["']node:|createClient|supabase\.from|\.from\(\s*["']brain_)/.test(SRC));
check("module never uses canonicalLever / LEVER_ALIASES", () => !/canonicalLever|LEVER_ALIASES/.test(SRC.replace(/\/\*[\s\S]*?\*\//g, "")));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
