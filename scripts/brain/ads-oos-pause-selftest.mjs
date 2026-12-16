#!/usr/bin/env node
// Ads hygiene pause at 0 sellable — pure core + source checks.
// Run: node scripts/brain/ads-oos-pause-selftest.mjs

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "adsOosPauseCore.ts");
const SRC = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const IO = readFileSync(join(ROOT, "supabase", "functions", "_shared", "adsOosPause.ts"), "utf8");
const WORKER = readFileSync(join(ROOT, "supabase", "functions", "process-sale-channel-sync-queue", "index.ts"), "utf8");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const base = {
  code: "KK-0001",
  listingId: "377129618512",
  adRatePct: 12,
  doNotList: false,
  protectedCoin: false,
  sellableKnown: true,
  sellable: 0,
  actsEnabled: true,
  awayMode: false,
};

check("core has no imports", () => !SRC.split("\n").some((l) => /^\s*import\s/.test(l)));
check("no Deno, node:, URL imports or fetch in core", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:/.test(SRC));
check("sum known sellable adds colors", () => eq(C.sumKnownSellable([0, 0, 0]), { known: true, sellable: 0 }));
check("any unknown qty fails closed", () => C.sumKnownSellable([0, null]).known === false);
check("empty qty list is unknown", () => C.sumKnownSellable([]).known === false);
check("pause when advertised and sellable 0", () => eq(C.decideAdsOosPause(base), { action: "pause", reason: "sellable_zero" }));
check("skip when any color still sellable", () => C.decideAdsOosPause({ ...base, sellable: 1 }).reason === "in_stock");
check("skip unknown sellable", () => C.decideAdsOosPause({ ...base, sellableKnown: false }).reason === "unknown_sellable");
check("skip rate 0", () => C.decideAdsOosPause({ ...base, adRatePct: 0 }).reason === "no_ad");
check("skip do-not-list", () => C.decideAdsOosPause({ ...base, doNotList: true }).reason === "do_not_list");
check("skip protected coin", () => C.decideAdsOosPause({ ...base, protectedCoin: true }).reason === "protected_coin");
check("skip missing listing", () => C.decideAdsOosPause({ ...base, listingId: "" }).reason === "no_listing");
check("skip kill switch", () => C.decideAdsOosPause({ ...base, actsEnabled: false }).reason === "kill_switch_off");
check("skip away mode", () => C.decideAdsOosPause({ ...base, awayMode: true }).reason === "away_mode");
check("dedupe key is per SKU per Eastern date", () => C.adsOosPauseDedupeKey("KK-0001", "2026-12-16") === "ads-oos-pause:KK-0001:2026-12-16");
check("I/O removes ads and never restores a rate", () => /remove_listing_ad/.test(IO) && !/set_listing_ad/.test(IO) && !/proposeOrMatchExperiment/.test(IO) && !/brain_experiments/.test(IO) && !/price_auto_apply/.test(IO));
check("I/O uses channel sellable, not raw variant available", () => /v_inventory_channel_sync_candidates/.test(IO) && /available_qty_nonneg/.test(IO) && !/v_kk_variant_available_stock/.test(IO));
check("I/O respects kill switch and away mode", () => /acts_enabled/.test(IO) && /away_mode/.test(IO));
check("worker calls hygiene pause", () => /pauseAdsAtZeroSellable\(/.test(WORKER));
check("run cap is 5", () => C.ADS_OOS_PAUSE_CAP === 5);

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("ads_oos_pause_selftest_passed");
