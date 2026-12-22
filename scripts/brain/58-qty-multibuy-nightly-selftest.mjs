#!/usr/bin/env node
// KK Brain plan 58 follow-up selftest: qty lower + multi-buy wired into nightly pulse evaluate (offline, no network).
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (p) => readFileSync(join(ROOT, p), "utf8");
let passed = 0, failed = 0;
const check = (name, fn) => { let ok = false; try { ok = !!fn(); } catch (e) { ok = false; } console.log((ok ? "ok   " : "FAIL ") + name); ok ? passed++ : failed++; };
const PULSE = rd("supabase/functions/brain-ebay-pulse/index.ts");
const AUTO = rd("supabase/functions/_shared/brainQtyMultiBuyAuto.ts");
const SYNC = rd("supabase/functions/_shared/inventoryEbaySyncUtils.ts");
const VAR = rd("supabase/functions/_shared/inventoryEbayVariationSyncUtils.ts");
const CORE = rd("supabase/functions/_shared/brainQtyMultiBuyCore.ts");
const evalBlock = PULSE.slice(PULSE.indexOf("Plan 58 phase 5: automatic site fire sales"), PULSE.indexOf('mode: "evaluate"') + 400);
check("pulse imports the runner", () => PULSE.includes('import { runQtyMultiBuyAuto } from "../_shared/brainQtyMultiBuyAuto.ts"'));
check("runner hooked into evaluate after fire sales, fail-open, skipped on include_test", () => /runAutoFireSales[\s\S]*runQtyMultiBuyAuto\(service, \{ dryRun, now: evalNow/.test(evalBlock) && evalBlock.includes("skip_qty_multibuy") && evalBlock.includes("!includeTest"));
check("evaluate response reports qty_multibuy_auto", () => PULSE.includes("qty_multibuy_auto: qtyMultiBuyAuto"));
check("flags: ebay_qty_lower_auto needs acts_enabled + ebay_qty_lower; ebay_multibuy_auto needs acts_enabled + ebay_bundle_discount", () =>
  /acts_enabled === true && ate\.ebay_qty_lower === true && ate\[QTY_LOWER_AUTO_FLAG\] === true/.test(AUTO) &&
  /acts_enabled === true && ate\.ebay_bundle_discount === true && ate\[MULTIBUY_AUTO_FLAG\] === true/.test(AUTO) &&
  AUTO.includes('"ebay_qty_lower_auto"') && AUTO.includes('"ebay_multibuy_auto"'));
check("writes only when not dry run and flag on", () => AUTO.includes("!opts.dryRun && Q.enabled && Q.planned.length") && AUTO.includes("!opts.dryRun && M.enabled"));
check("qty only ever goes down: planner lower-only + live lowerOnly guard in patch processor (single + variation)", () =>
  CORE.includes("if (target >= ebay) continue") && SYNC.includes("lowerOnly?: boolean") && SYNC.includes("!(item.targetQty < live)") &&
  AUTO.includes("lowerOnly: true") && VAR.includes("lowerOnly: request.lowerOnly === true") && AUTO.includes("!(l.target < l.ebay_qty)"));
check("qty respects live patch switch", () => AUTO.includes('EBAY_ENABLE_LIVE_QUANTITY_PATCH'));
check("qty skips frozen coins, do-not-list, backorder (core + runner)", () => AUTO.includes("frozen_coin") && CORE.includes("do_not_list_or_unknown") && CORE.includes("backorder_site_only"));
check("multi-buy uses core picker (plan 70: no holdback; floor, coins/DNL/backorder/variation skips)", () => AUTO.includes("pickMultiBuy(") && AUTO.includes("is_variation: isVar") && !CORE.includes("holdback_20pct") && CORE.includes("floor_no_room_at_5pct") && CORE.includes("multi_variation_skip"));
check("multi-buy skips listings in a volume or group discount", () => AUTO.includes("coveredByGroupDiscount(cov, p.id, p.ebay_listing_id)") && AUTO.includes("!!p.ebay_volume_promo_id"));
check("plan 70: waits only on open price / best_offer / ads experiment levers, and open revive", () => AUTO.includes("open_experiment_levers: openLevers.get(up(p.code))") && AUTO.includes("open_revive: openRev.has") && CORE.includes('MULTI_BUY_BLOCKING_LEVERS: readonly string[] = ["price", "best_offer", "ads"]'));
check("multi-buy applies via ebay-manage-listing create_volume_discount (p6 live-proof path)", () => AUTO.includes('action: "create_volume_discount"') && AUTO.includes("/functions/v1/ebay-manage-listing"));
check("only floor-ok plans are applied", () => AUTO.includes('plan.status !== "plan" || plan.floor_ok !== true'));
check("every change logged with undo; qty lower keeps its plan 45 experiment, multi-buy is hygiene (plan 70, no experiment)", () => (AUTO.match(/undo/g) || []).length >= 6 && (AUTO.match(/await logExperiment\(sb/g) || []).length === 1 && AUTO.includes('lever: "multi_buy"') && AUTO.includes('lever: "qty_lower"') && AUTO.includes("hygiene: true, experiment: false"));
check("runner never calls listing-ending actions", () => !/withdraw|delete_item|end_item|delete_offer|publish/.test(AUTO));
check("no node:* imports in runner", () => !/from "node:/.test(AUTO));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);