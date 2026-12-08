#!/usr/bin/env node
// KK Brain decision log — pure-logic self-test (brain/05-decision-log phase 5).
// Run: node scripts/brain/brain-log-selftest.mjs   (Node 24+ runs the .ts core directly)
// No network, no DB, no secrets. Prints one line per check; exits 1 on any failure.

import assert from "node:assert/strict";
import {
  STATUSES,
  LEGAL_MOVES,
  canMove,
  assertMove,
  leverForTheme,
  issueKeyFromItemId,
  buildProposalRow,
  buildActMetrics,
  validateDecisionInsert,
} from "../../supabase/functions/_shared/brainLogCore.ts";

let failed = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e && e.message ? e.message : e}`);
  }
}

const EXPECTED_MOVES = {
  proposed: ["approved", "dismissed", "expired"],
  approved: ["acted", "failed", "inconclusive"],
  acted: ["reverted", "inconclusive"],
  failed: ["approved", "inconclusive"],
  reverted: ["approved"],
  inconclusive: [],
  dismissed: [],
  expired: [],
};

check("eight statuses", () => {
  assert.deepEqual([...STATUSES].sort(), Object.keys(EXPECTED_MOVES).sort());
});

check("legal-move map matches README lock", () => {
  for (const s of STATUSES) assert.deepEqual([...LEGAL_MOVES[s]].sort(), [...EXPECTED_MOVES[s]].sort(), s);
});

for (const [from, tos] of Object.entries(EXPECTED_MOVES)) {
  for (const to of tos) {
    check(`legal ${from} -> ${to}`, () => {
      assert.equal(canMove(from, to), true);
      assertMove(from, to);
    });
  }
}

check("every non-listed move is rejected", () => {
  for (const from of STATUSES) {
    for (const to of STATUSES) {
      if (!EXPECTED_MOVES[from].includes(to)) assert.equal(canMove(from, to), false, `${from} -> ${to}`);
    }
  }
});

for (const [from, to] of [
  ["dismissed", "acted"],
  ["acted", "proposed"],
  ["expired", "approved"],
  ["reverted", "acted"],
]) {
  check(`illegal ${from} -> ${to}`, () => {
    assert.equal(canMove(from, to), false);
    assert.throws(() => assertMove(from, to), /illegal status move/);
  });
}

check("unknown status rejected", () => {
  assert.equal(canMove("proposed", "done"), false);
  assert.equal(canMove("bogus", "approved"), false);
  assert.throws(() => assertMove("proposed", "done"), /unknown status/);
  assert.throws(
    () => validateDecisionInsert({ actor: "pulse", lever: "qty", usage_class: "light", status: "done" }),
    /unknown status/,
  );
});

check("missing usage_class rejected", () => {
  assert.throws(() => validateDecisionInsert({ actor: "pulse", lever: "qty" }), /usage_class is required/);
  assert.throws(
    () => validateDecisionInsert({ actor: "pulse", lever: "qty", usage_class: "medium" }),
    /usage_class must be light or heavy/,
  );
  assert.doesNotThrow(() => validateDecisionInsert({ actor: "pulse", lever: "qty", usage_class: "heavy" }));
});

const bell = {
  id: "00000000-0000-0000-0000-000000000001",
  dedupe_key: "2026-12-07:stock-over-live-KK-0002",
  theme: "stock_sync",
  severity: "action",
  sku: "KK-0002",
  title: "eBay qty above sellable",
  detail: "live 3, sellable 0",
  payload: { source: "brain-ebay-pulse", item_id: "stock-over-live-KK-0002", propose_only: false },
};

check("same notification yields same dedupe_key twice", () => {
  const a = buildProposalRow(bell, "pulse");
  const b = buildProposalRow(structuredClone(bell), "pulse");
  assert.equal(a.dedupe_key, bell.dedupe_key);
  assert.equal(a.dedupe_key, b.dedupe_key);
  assert.deepEqual(a, b);
});

check("proposal row shape mirrors backfill", () => {
  const r = buildProposalRow(bell, "pulse");
  assert.equal(r.actor, "pulse");
  assert.equal(r.lever, "qty");
  assert.equal(r.usage_class, "light");
  assert.equal(r.status, "proposed");
  assert.equal(r.platform, "ebay");
  assert.equal(r.proposal, bell.title);
  assert.equal(r.rationale, bell.detail);
  assert.equal(r.issue_key, "stock-over-live-KK-0002");
  assert.equal(r.is_test, false);
  assert.deepEqual(r.metrics_before, { severity: "action", item_id: "stock-over-live-KK-0002" });
  assert.throws(() => buildProposalRow({ ...bell, dedupe_key: "" }, "pulse"), /dedupe_key is required/);
});

check("smoke key is a test row", () => {
  const r = buildProposalRow({ ...bell, dedupe_key: "2026-12-07-smoke:stock-over-live-KK-0002", payload: {} }, "pulse");
  assert.equal(r.is_test, true);
  assert.equal(r.issue_key, "stock-over-live-KK-0002");
});

check("issue key strips the date", () => {
  assert.equal(issueKeyFromItemId("2026-12-05:vel-KK-0010"), "vel-KK-0010");
  assert.equal(issueKeyFromItemId("vel-KK-0010"), "vel-KK-0010");
  assert.equal(issueKeyFromItemId(""), null);
  assert.equal(issueKeyFromItemId(null), null);
});

check("theme map mirrors backfill and unknown -> other", () => {
  const map = {
    stock_sync: "qty", multi_buy: "promo", listing_health: "listing", ads: "ads",
    soft_profit: "price", velocity: "price", revive: "relist", support: "support", gates: "gates",
  };
  for (const [t, l] of Object.entries(map)) assert.equal(leverForTheme(t), l, t);
  assert.equal(leverForTheme("other"), "other");
  assert.equal(leverForTheme("brand_new_theme"), "other");
  assert.equal(leverForTheme(undefined), "other");
  assert.equal(leverForTheme("toString"), "other");
});

check("act metrics keep only locked keys", () => {
  const m = buildActMetrics(
    { ebay_qty: 3, sellable_qty: "0", ctr: 0.5 },
    { ebay_qty: 0, verify_source: "recheck", read_at: "2026-12-07T17:00:00.000Z", impressions: 9 },
  );
  assert.deepEqual(m, {
    metrics_before: { ebay_qty: 3, sellable_qty: 0 },
    metrics_after: { ebay_qty: 0, verify_source: "recheck", read_at: "2026-12-07T17:00:00.000Z" },
  });
  assert.equal(buildActMetrics({}, { verify_source: "patch_ok" }).metrics_after.verify_source, "patch_ok");
  assert.equal(buildActMetrics({}, { verify_source: "patch_ok" }).metrics_before.ebay_qty, null);
  const inc = buildActMetrics({}, {});
  assert.equal("verify_source" in inc.metrics_after, false);
  assert.equal(inc.metrics_after.ebay_qty, null);
  assert.throws(() => buildActMetrics({}, { verify_source: "yes" }), /verify_source must be/);
  assert.throws(() => buildActMetrics({}, { verify_source: "false" }), /verify_source must be/);
  assert.throws(() => buildActMetrics({}, { verify_source: false }), /verify_source must be/);
});

if (failed > 0) {
  console.log(`brain_log_selftest_failed (${failed})`);
  process.exit(1);
}
console.log("brain_log_selftest_passed");
