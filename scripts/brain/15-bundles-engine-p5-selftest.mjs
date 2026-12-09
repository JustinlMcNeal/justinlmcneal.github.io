#!/usr/bin/env node
// KK Brain bundles engine -- bundle draft self-test (brain/15-bundles-engine phase 5).
// Run: node scripts/brain/15-bundles-engine-p5-selftest.mjs  (Node 24 runs the .ts module directly)
// Pure-module tests of supabase/functions/_shared/brainBundleDraft.ts plus a source scan
// (no Deno, no URL imports, no node: imports, no eBay client). No network, no DB, no secrets.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as d from "../../supabase/functions/_shared/brainBundleDraft.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FN_DIR = join(ROOT, "supabase", "functions");
const SRC_RAW = readFileSync(join(FN_DIR, "_shared", "brainBundleDraft.ts"), "utf8");
const SRC = SRC_RAW.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// Example fixture rows (test data, not live catalog numbers).
const row = (id, code, price, cost, qty, extra = {}) => ({
  product_id: id, code, name: code, price, ebay_price_cents: Math.round(price * 100), unit_cost: cost,
  ebay_status: "active", sellable_qty: qty, is_virtual_bundle_parent: false, live_bundle_parent_count: 0, ...extra,
});
const beanies = [row("b1", "KK-0001", 13.99, 4.30, 6), row("b2", "KK-0035", 13.99, 4.30, 4)];
const charms = [row("c1", "KK-0008", 12.99, 1.50, 5), row("c2", "KK_0066", 12.99, 1.50, 5)];
const all = [...beanies, ...charms];
const weightG = Object.fromEntries(all.map((r) => [r.product_id, 210]));
const clearAll = { ok: true, flags: Object.fromEntries(all.map((r) => [r.product_id, false])) };
const groups = [
  { key: "beanies", promotionId: "1116287599607@EBAY_US", currentPercent: 10, memberCodes: ["KK-0001", "KK-0035"] },
  { key: "charms", promotionId: "1116296193607@EBAY_US", currentPercent: 10, memberCodes: ["KK-0008", "KK_0066"] },
];
const opts = { adRate: 0.10, weightG };

check("auto: one buy-2 discount proposal on Beanies or Charms", () => {
  const r = d.draftBundleProposal({ candidates: all, doNotList: clearAll, groups, options: opts });
  assert.equal(r.ok, true, r.reason);
  const p = r.proposal;
  assert.equal(p.kind, "buy2_discount");
  assert.ok(["beanies", "charms"].includes(p.groupKey));
  assert.equal(p.previousPercent, 10);
  assert.equal(p.proposedPercent, 15);
  assert.equal(p.lever, "bundle_discount");
  assert.equal(p.theme, "bundle_draft");
  assert.equal(p.undo, "restore_previous_percent");
  assert.equal(p.math.clears, true);
  assert.ok(p.math.bundleProfit >= 2 && p.math.bundleProfit > p.math.singlesProfit);
  assert.ok(typeof p.dedupeKey === "string" && p.dedupeKey.startsWith("bundle_draft:"));
});

check("never emits Mix & match (by key or promotion id)", () => {
  const mix = [
    { key: "mix", promotionId: "x", currentPercent: 10, memberCodes: ["KK-0001"] },
    { key: "beanies", promotionId: d.MIX_AND_MATCH_PROMOTION_ID, currentPercent: 10, memberCodes: ["KK-0001"] },
  ];
  const r = d.draftBundleProposal({ candidates: all, doNotList: clearAll, groups: mix, options: { ...opts, prefer: "discount" } });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "no_discount_clears");
  assert.ok(r.refusals.every((x) => x.reason === "mix_and_match_excluded"));
});

check("unknown group key is refused", () => {
  const r = d.draftBundleProposal({ candidates: all, doNotList: clearAll, groups: [{ ...groups[0], key: "bags" }], options: { ...opts, prefer: "discount" } });
  assert.equal(r.ok, false);
  assert.equal(r.refusals[0].reason, "group_not_allowed");
});

check("do-not-list lookup error refuses everything (fail closed)", () => {
  const r = d.draftBundleProposal({ candidates: all, doNotList: { ok: false, error: "boom" }, groups, options: opts });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "do_not_list_lookup_error");
});

check("empty-on-error style set (ok:true, no flags) is NOT clearance", () => {
  const r = d.draftBundleProposal({ candidates: all, doNotList: { ok: true, flags: {} }, groups, options: opts });
  assert.equal(r.ok, false);
  assert.ok(r.refusals.length > 0 && r.refusals.every((x) => /do_not_list_not_clear/.test(x.reason)), JSON.stringify(r.refusals));
});

check("one flagged or unknown member refuses that whole group", () => {
  const flags = { ...clearAll.flags, b2: true, c2: null };
  const r = d.draftBundleProposal({ candidates: all, doNotList: { ok: true, flags }, groups, options: { ...opts, prefer: "discount" } });
  assert.equal(r.ok, false);
  const reasons = r.refusals.map((x) => x.ref + "=" + x.reason);
  assert.ok(reasons.includes("group:beanies=do_not_list_not_clear:KK-0035"), reasons.join(","));
  assert.ok(reasons.includes("group:charms=do_not_list_not_clear:KK-0066"), reasons.join(","));
});

check("row-level ebay_do_not_list true/null overrides a clear lookup", () => {
  const a = d.isDoNotListClear(row("z", "KK-0099", 10, 1, 3, { ebay_do_not_list: true }), { ok: true, flags: { z: false } });
  const b = d.isDoNotListClear(row("z", "KK-0099", 10, 1, 3, { ebay_do_not_list: null }), { ok: true, flags: { z: false } });
  const c = d.isDoNotListClear(row("z", "KK-0099", 10, 1, 3, { ebay_do_not_list: false }), { ok: true, flags: { z: false } });
  assert.deepEqual([a, b, c], [false, false, true]);
});

check("new pack proposal when preferred: qty from channel qty, no undo, lever new_bundle", () => {
  const r = d.draftBundleProposal({ candidates: charms, doNotList: clearAll, options: { ...opts, prefer: "pack" } });
  assert.equal(r.ok, true, r.reason);
  const p = r.proposal;
  assert.equal(p.kind, "new_pack");
  assert.equal(p.lever, "new_bundle");
  assert.equal(p.undo, "none");
  assert.equal(p.packSize, 2);
  assert.equal(p.qtySource, "get_channel_sync_available_qty");
  assert.equal(p.channelQty, 2); // floor(5 / 2)
  assert.ok(Math.abs((p.packPrice * 100) % 100 - 99) < 0.5, "x.99 price: " + p.packPrice);
  assert.equal(p.math.clears, true);
});

check("pack refusals: locked shipped packs, bundle parents, live components, qty < 2", () => {
  const rows = [
    row("l1", "KK-0017B", 24.99, 8.6, 9), row("l2", "KK-0059B", 19.99, 3, 9),
    row("p1", "KK-0101", 12.99, 1.5, 9, { is_virtual_bundle_parent: true }),
    row("p2", "KK-0102", 12.99, 1.5, 9, { live_bundle_parent_count: 1 }),
    row("p3", "KK-0103", 12.99, 1.5, 1),
  ];
  const flags = Object.fromEntries(rows.map((r) => [r.product_id, false]));
  const wg = Object.fromEntries(rows.map((r) => [r.product_id, 210]));
  const r = d.draftBundleProposal({ candidates: rows, doNotList: { ok: true, flags }, options: { adRate: 0.1, weightG: wg, prefer: "pack" } });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "no_pack_clears");
  const m = Object.fromEntries(r.refusals.map((x) => [x.ref, x.reason]));
  assert.equal(m["pack:KK-0017B"], "locked_shipped_pack");
  assert.equal(m["pack:KK-0059B"], "locked_shipped_pack");
  assert.equal(m["pack:KK-0101"], "is_bundle_parent");
  assert.equal(m["pack:KK-0102"], "already_in_live_bundle");
  assert.equal(m["pack:KK-0103"], "qty_below_two");
});

check("math refusals propagate (below $2 bar, missing weight -> label unknown)", () => {
  const cheap = [row("x1", "KK-0201", 6.99, 2.5, 6)];
  const r1 = d.draftBundleProposal({ candidates: cheap, doNotList: { ok: true, flags: { x1: false } }, options: { adRate: 0.1, weightG: { x1: 60 }, prefer: "pack" } });
  assert.equal(r1.ok, false);
  assert.equal(r1.refusals[0].reason, "below_min_profit");
  const r2 = d.draftBundleProposal({ candidates: cheap, doNotList: { ok: true, flags: { x1: false } }, options: { adRate: 0.1, prefer: "pack" } });
  assert.equal(r2.refusals[0].reason, "bundle_label_unknown");
});

check("input guards: bad ad rate, no candidates", () => {
  assert.equal(d.draftBundleProposal({ candidates: all, doNotList: clearAll, groups, options: { adRate: NaN } }).reason, "bad_ad_rate");
  assert.equal(d.draftBundleProposal({ candidates: [], doNotList: clearAll, groups, options: opts }).reason, "no_candidates");
  assert.equal(d.draftBundleProposal({ doNotList: clearAll, options: opts }).reason, "missing_candidates");
});

check("exactly one proposal per call (object, not a list)", () => {
  const r = d.draftBundleProposal({ candidates: all, doNotList: clearAll, groups, options: opts });
  assert.ok(r.ok && !Array.isArray(r.proposal) && typeof r.proposal.kind === "string");
});

check("source scan: no Deno, no URL import, no node:, no eBay client / network", () => {
  const imports = [...SRC.matchAll(/^\s*import\s[^;]*from\s+["']([^"']+)["']/gm)].map((x) => x[1]);
  assert.deepEqual(imports, ["./brainBundleMath.ts"]);
  assert.ok(!/\bDeno\b/.test(SRC), "Deno reference");
  assert.ok(!/https?:\/\//.test(SRC), "URL reference");
  assert.ok(!/["']node:/.test(SRC) && !/require\(/.test(SRC), "node: import");
  assert.ok(!/\bfetch\s*\(/.test(SRC), "network call");
  assert.ok(!/ebay-manage-listing|create_item|create_offer|publish|withdraw|delete_item|update_volume_discount|create_volume_discount/.test(SRC), "eBay action in draft");
  assert.ok(!/24\.99|19\.99/.test(SRC), "locked price hard-coded");
});

check("brain-safe-act not importing the draft yet (phase 6 wires it)", () => {
  const src = readFileSync(join(FN_DIR, "brain-safe-act", "index.ts"), "utf8");
  assert.ok(!/brainBundleDraft/.test(src));
});

check("no node: import anywhere under supabase/functions", () => {
  const bad = [];
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|js|mjs|tsx)$/.test(f) && /(from\s+|import\s*\(\s*)["']node:/.test(readFileSync(p, "utf8"))) bad.push(p);
    }
  };
  walk(FN_DIR);
  assert.deepEqual(bad, []);
});

console.log((failed ? "FAILED" : "PASSED") + " " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
