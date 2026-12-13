#!/usr/bin/env node
// KK Brain restock raise acts -- rule fixtures self-test (brain/30-restock-raise-acts phase 11).
// Run: node scripts/brain/30-restock-raise-acts-p11-selftest.mjs  (Node 24 runs the pure .ts modules directly)
// Fixtures across the pure raise / parcel-gap / governor / experiment modules, plus source scans of
// brain-safe-act (a Deno edge file: only READ as source, never imported). No network, no DB, no secrets.
// Exits 1 on any failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as Q from "../../supabase/functions/_shared/brainQtyRaise.ts";
import * as G from "../../supabase/functions/_shared/brainParcelReceiveGap.ts";
import { ACT_FAMILY_OF, actFamilyOf, checkActGate, parseGovernorSettings } from "../../supabase/functions/_shared/brainGovernorCore.ts";
import { windowFor, canonicalLever } from "../../supabase/functions/_shared/brainExperimentCore.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'\\])\/\/.*$/gm, "$1");

const qtySrc = strip(read("supabase/functions/_shared/brainQtyRaise.ts"));
const gapSrc = strip(read("supabase/functions/_shared/brainParcelReceiveGap.ts"));
const syncRaw = read("supabase/functions/_shared/inventoryEbaySyncUtils.ts");
const edge = read("supabase/functions/brain-safe-act/index.ts");
const edgeCode = strip(edge);
const secStart = edge.indexOf("// brain/30-restock-raise-acts phase 6: raise_preview / raise_confirm / raise_undo / relist_preview.");
const secEnd = edge.indexOf("// support_send (brain/12-support-drafts phase 10)");
const raiseSection = secStart > 0 && secEnd > secStart ? strip(edge.slice(secStart, secEnd)) : "";

let failed = 0, passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

const CLEAR = { allowed: true, flag: "clear", reason: "not_site_only_backorder" };
const FLAGGED = { allowed: false, flag: "flagged", reason: "refuse_site_only_backorder" };
const UNREADABLE = { allowed: false, flag: "unreadable", reason: "refuse_flag_unreadable" };
const raiseIn = { listingStatus: "active", liveQty: 1, sellableQty: 5, ebayDoNotList: false, backorderAction: "qty_set", backorderDecision: CLEAR };
const relistIn = { listingStatus: "ended", liveQty: 0, sellableQty: 3, ebayDoNotList: false, backorderAction: "relist", backorderDecision: CLEAR };
const raise = (o) => Q.decideQtyRaise({ ...raiseIn, ...o });
const relist = (o) => Q.decideQtyRaise({ ...relistIn, ...o });

// 1) do-not-list fails closed
check("do-not-list null / undefined / non-false refuse (raise and relist)", () => {
  for (const f of [null, undefined, "false", 0, "", "no"]) {
    assert.equal(raise({ ebayDoNotList: f }).code, "do_not_list_unknown", "raise " + String(f));
    assert.equal(relist({ ebayDoNotList: f }).code, "do_not_list_unknown", "relist " + String(f));
  }
  assert.equal(raise({ ebayDoNotList: true }).code, "do_not_list");
  assert.equal(relist({ ebayDoNotList: true }).code, "do_not_list");
});
check("do-not-list lookup error refuses even when flag reads false", () => {
  assert.equal(raise({ doNotListLookupFailed: true }).code, "do_not_list_lookup_failed");
  assert.equal(relist({ doNotListLookupFailed: true }).code, "do_not_list_lookup_failed");
  assert.equal(raise({ ebayDoNotList: null, doNotListLookupFailed: true }).code, "do_not_list_lookup_failed");
  assert.equal(Q.checkDoNotList(false, false), null);
});

// 2) ended -> relist_proposal, never a raise
check("ended statuses become relist_proposal, never raise", () => {
  for (const s of ["ended", "out_of_stock", "withdrawn", "inactive", "ENDED", " Inactive "]) {
    const r = relist({ listingStatus: s, liveQty: 0, sellableQty: 9 });
    assert.equal(r.outcome, "relist_proposal", s);
    assert.equal(r.code, "ended_relist_proposal");
    assert.ok(!("actType" in r), "relist proposal carries no act type");
    assert.notEqual(r.outcome, "raise");
  }
  assert.equal(Q.expectedBackorderAction("withdrawn"), "relist");
});

// 3) target never above sellable
check("target never above sellable (grid)", () => {
  let raises = 0;
  for (const sell of [0, 1, 2, 3, 4.5, 7, 10, 99.99]) {
    for (const live of [0, 1, 3, 6, 50]) {
      const r = raise({ sellableQty: sell, liveQty: live });
      if (r.outcome === "raise") {
        raises++;
        assert.ok(r.targetQty <= sell, "target " + r.targetQty + " > sellable " + sell);
        assert.ok(r.targetQty > r.beforeQty, "raise must go up");
        assert.equal(r.targetQty, Math.floor(sell));
      } else {
        assert.equal(r.outcome, "refuse");
        assert.ok(Math.floor(sell) <= live, "refused although sellable above live");
      }
      const p = relist({ sellableQty: sell });
      if (p.outcome === "relist_proposal") assert.ok(p.targetQty <= sell);
    }
  }
  assert.ok(raises > 5, "grid produced raises");
});

// 4) backorder guard refuses raise and relist
check("backorder guard flagged / unreadable refuse raise and relist", () => {
  for (const bo of [FLAGGED, UNREADABLE, { allowed: true, flag: "unreadable" }, { allowed: true, flag: "flagged" }, { allowed: false, flag: "clear" }, null, undefined]) {
    assert.equal(raise({ backorderDecision: bo }).code, "site_backorder_refused", "raise " + JSON.stringify(bo));
    assert.equal(relist({ backorderDecision: bo }).code, "site_backorder_refused", "relist " + JSON.stringify(bo));
  }
  assert.equal(raise({ backorderAction: "relist" }).code, "site_backorder_refused");
  assert.equal(relist({ backorderAction: "qty_set" }).code, "site_backorder_refused");
  assert.equal(raise({}).outcome, "raise");
  assert.equal(relist({}).outcome, "relist_proposal");
});

// 5) old lower confirm still raise_not_allowed
check("old lower confirm still returns raise_not_allowed above cache (both routes)", () => {
  const marker = 'reason: "raise_not_allowed (restock sync is propose-only)"';
  const hits = edgeCode.split(marker).length - 1;
  assert.ok(hits >= 2, "raise_not_allowed lines " + hits);
  assert.ok(/if \(afterQty > childQty\) \{\s*lines\.push\(\{ \.\.\.line, reason: "raise_not_allowed \(restock sync is propose-only\)" \}\);\s*continue;/.test(edgeCode), "variation child guard");
  assert.ok(/if \(afterQty > cacheQty\) \{\s*lines\.push\(\{ \.\.\.base, reason: "raise_not_allowed \(restock sync is propose-only\)" \}\);\s*continue;/.test(edgeCode), "single-SKU guard");
  assert.ok("raise_not_allowed" in Q.QTY_RAISE_REFUSAL_CODES);
});

// 6) parcel gap uses PARCEL_RECEIVE_GAP_DAYS
check("approved-import gap uses PARCEL_RECEIVE_GAP_DAYS", () => {
  const DAY = 86400000;
  const now = Date.parse("2026-12-13T17:00:00Z");
  const days = G.PARCEL_RECEIVE_GAP_DAYS;
  assert.equal(days, 2);
  const row = (ageMs, extra = {}) => ({ id: "imp-" + ageMs, parcel_id: "P1", status: "approved", approved_at: new Date(now - ageMs).toISOString(), inventory_received_at: null, ...extra });
  assert.equal(G.isApprovedNotReceived(row(days * DAY - 3600000), now), false, "just under gap");
  assert.equal(G.isApprovedNotReceived(row(days * DAY + 3600000), now), true, "just over gap");
  assert.equal(G.isApprovedNotReceived(row(days * DAY + 3600000, { inventory_received_at: "2026-12-12T00:00:00Z" }), now), false, "received");
  assert.equal(G.isApprovedNotReceived(row(days * DAY + 3600000, { status: "pending" }), now), false, "not approved");
  const res = G.selectParcelReceiveGaps({ viewExists: false, imports: { rows: [row(days * DAY - 3600000), row(days * DAY + 3600000)] }, now });
  assert.equal(res.source, "approved_rule");
  assert.equal(res.gaps.length, 1);
  assert.equal(G.selectParcelReceiveGaps({ viewExists: false, imports: { error: "boom" }, now }).gaps.length, 0, "read error -> no rows");
  const p = G.buildParcelReceiveGapPayload(res.gaps[0], "2026-12-13");
  assert.equal(p.data.gap_days, days);
  assert.equal(p.propose_only, true);
  assert.equal(p.can_confirm, false);
  assert.ok(/PARCEL_RECEIVE_GAP_DAYS = 2;/.test(gapSrc), "single named home");
  assert.equal((gapSrc.match(/PARCEL_RECEIVE_GAP_DAYS = /g) || []).length, 1);
});

// 7) missing settings fail closed
check("missing / unreadable settings fail closed on ebay_qty_raise and its undo", () => {
  const counts = { used: 0 };
  for (const st of [null, undefined, parseGovernorSettings(null), parseGovernorSettings(undefined), parseGovernorSettings({}, "read failed"), parseGovernorSettings("nope")]) {
    for (const t of [Q.RAISE_ACT_TYPE, Q.RAISE_UNDO_ACT_TYPE]) {
      const g = checkActGate(st, t, counts);
      assert.equal(g.ok, false);
      assert.equal(g.code, "settings_unavailable", t);
    }
  }
  const ok = { id: 1, acts_enabled: true, act_type_enabled: { ebay_qty_raise: true }, daily_caps: { ebay_qty_raise: 3 }, fail_streak_limit: 3, streak_reset_at: "2026-12-01T00:00:00Z" };
  const st = parseGovernorSettings(ok);
  assert.equal(checkActGate(st, Q.RAISE_ACT_TYPE, counts).ok, true, "control passes");
  assert.equal(checkActGate(parseGovernorSettings({ ...ok, act_type_enabled: {} }), Q.RAISE_ACT_TYPE, counts).code, "act_type_disabled", "flag missing");
  assert.equal(checkActGate(parseGovernorSettings({ ...ok, daily_caps: {} }), Q.RAISE_ACT_TYPE, counts).code, "daily_cap_unconfigured", "cap missing");
  assert.equal(checkActGate(parseGovernorSettings({ ...ok, acts_enabled: false }), Q.RAISE_ACT_TYPE, counts).code, "kill_switch_off");
  assert.equal(checkActGate(st, Q.RAISE_ACT_TYPE, null).code, "settings_unavailable", "uncountable");
  assert.ok(raiseSection.length > 0, "raise section found in brain-safe-act");
  assert.ok(raiseSection.includes('refuseRaise("settings_unavailable"'), "raise modes refuse settings_unavailable");
});

// 8) no windowFor day count
check("no windowFor / experiment day count for qty raise", () => {
  for (const t of ["qty", "ebay_qty_raise", "qty_raise", "restock_parcel", "parcel_not_received"]) {
    assert.equal(windowFor(t), null, "windowFor(" + t + ")");
    assert.equal(canonicalLever(t), null, "lever " + t);
  }
  for (const [name, src] of [["brainQtyRaise.ts", qtySrc], ["brainParcelReceiveGap.ts", gapSrc], ["brain-safe-act raise section", raiseSection]]) {
    assert.ok(!/windowFor/.test(src), name + " calls windowFor");
    assert.ok(!/brain_experiments|experiment_window|window_days/i.test(src), name + " writes an experiment window");
  }
});

// 9) ACT_FAMILY_OF
check("ACT_FAMILY_OF maps ebay_qty_raise_undo -> ebay_qty_raise (not ebay_qty_undo)", () => {
  assert.equal(ACT_FAMILY_OF.ebay_qty_raise_undo, "ebay_qty_raise");
  assert.equal(actFamilyOf(Q.RAISE_UNDO_ACT_TYPE), Q.RAISE_ACT_TYPE);
  assert.equal(actFamilyOf(Q.RAISE_ACT_TYPE), Q.RAISE_ACT_TYPE);
  assert.equal(ACT_FAMILY_OF.ebay_qty_undo, "ebay_qty_lower", "lower undo untouched");
  assert.notEqual(actFamilyOf(Q.RAISE_UNDO_ACT_TYPE), "ebay_qty_lower");
});

// 10) ended-set copy matches sync utils
check("ENDED_STATUSES copy matches inventoryEbaySyncUtils.ts", () => {
  const mt = syncRaw.match(/const ENDED_STATUSES = new Set\(\[([^\]]*)\]\)/);
  assert.ok(mt, "ENDED_STATUSES not found in sync utils");
  const src = [...mt[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]).sort();
  assert.deepEqual([...Q.ENDED_STATUSES].sort(), src);
  for (const s of src) assert.equal(Q.isEndedStatus(s), true);
  assert.equal(Q.isEndedStatus("active"), false);
});

check("modules under test stay pure (no Deno / URL / node: imports, no fetch)", () => {
  for (const [name, src] of [["brainQtyRaise.ts", qtySrc], ["brainParcelReceiveGap.ts", gapSrc]]) {
    assert.ok(!/\bDeno\b/.test(src), name + " Deno");
    assert.ok(!/from\s+["']https?:/.test(src), name + " URL import");
    assert.ok(!/["']node:/.test(src), name + " node: import");
    assert.ok(!/\bfetch\s*\(/.test(src), name + " fetch");
  }
});

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
console.log("30-restock-raise-acts p11 selftest PASSED");
