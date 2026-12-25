// Selftest for supabase/functions/_shared/bundleListingCleanup.ts
// Verifies resolved bundle marks (refused / skipped / published) close open
// bundle_listing_hold notifications & new_bundle decisions and cancel Revive
// plan53_bundle_mark experiments so stale proposals stop lingering on Performance.

import assert from "node:assert/strict";
import { closeResolvedBundleArtifacts } from "../../supabase/functions/_shared/bundleListingCleanup.ts";

function makeFakeService(state, opts = {}) {
  const updates = [];
  function query(table) {
    const filters = [];
    let pendingUpdate = null;
    const api = {
      select() { return api; },
      eq(col, val) { filters.push((r) => col.includes("->>") ? getJson(r, col) === val : r[col] === val); return api; },
      is(col, val) { filters.push((r) => (r[col] ?? null) === val); return api; },
      like(col, pat) {
        const prefix = pat.replace(/%$/, "");
        filters.push((r) => typeof r[col] === "string" && r[col].startsWith(prefix));
        return api;
      },
      in(col, vals) { filters.push((r) => vals.includes(r[col])); return api; },
      update(patch) { pendingUpdate = patch; return api; },
      then(resolve, reject) {
        if (opts.throwOn === table) return Promise.reject(new Error("boom:" + table)).then(resolve, reject);
        const rows = (state[table] || []).filter((r) => filters.every((fn) => fn(r)));
        if (pendingUpdate) {
          for (const r of rows) {
            Object.assign(r, pendingUpdate);
            updates.push({ table, id: r.id, patch: { ...pendingUpdate } });
          }
        }
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      },
    };
    return api;
  }
  function getJson(r, expr) {
    const [col, key] = expr.split("->>");
    return r[col] && typeof r[col] === "object" ? r[col][key] : undefined;
  }
  return { from: query, updates };
}

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log("ok  ", name);
  passed++;
}

await test("refused mark dismisses hold bell, expires new_bundle decisions, cancels Revive plan53_bundle_mark only", async () => {
  const state = {
    brain_notifications: [
      { id: "n1", theme: "bundle_draft", payload: { item_id: "KK-0028B", kind: "bundle_listing_hold" }, dismissed_at: null, acted_at: null, decision_id: "d1" },
      { id: "n2", theme: "bundle_draft", payload: { item_id: "KK-0010B", kind: "bundle_listing_hold" }, dismissed_at: null, acted_at: null, decision_id: "d_other" },
    ],
    brain_decisions: [
      { id: "d1", lever: "new_bundle", status: "proposed", is_test: false, dedupe_key: "bundle-listing-create-hold:KK-0028B:2026-12-23" },
      { id: "d2", lever: "new_bundle", status: "proposed", is_test: false, dedupe_key: "bundle-listing-create-hold:KK-0028B:2026-12-16" },
      { id: "d_other", lever: "new_bundle", status: "proposed", is_test: false, dedupe_key: "bundle-listing-create-hold:KK-0010B:2026-12-24" },
    ],
    brain_experiments: [
      { id: "e1", sku: "KK-0028", lever: "bundle", status: "proposed", is_test: false, policy_flags: { revive: true, revive_route: "plan53_bundle_mark" } },
      { id: "e2", sku: "KK-0028", lever: "bundle", status: "proposed", is_test: false, policy_flags: { revive: false } },
      { id: "e3", sku: "KK-0010", lever: "bundle", status: "proposed", is_test: false, policy_flags: { revive: true, revive_route: "plan53_bundle_mark" } },
    ],
  };
  const sb = makeFakeService(state);
  const res = await closeResolvedBundleArtifacts(sb, {
    packKey: "KK-0028B",
    singleSku: "KK-0028",
    outcome: "refused",
    reason: "below_floor",
    nowMs: Date.parse("2026-12-25T10:30:00Z"),
  });
  assert.deepEqual(res, { notificationsDismissed: 1, decisionsExpired: 2, experimentsCancelled: 1 });
  assert.equal(state.brain_notifications[0].dismissed_at, "2026-12-25T10:30:00.000Z");
  assert.equal(state.brain_notifications[1].dismissed_at, null);
  assert.equal(state.brain_decisions[0].status, "expired");
  assert.equal(state.brain_decisions[0].status_note, "bundle_mark_refused:below_floor");
  assert.equal(state.brain_decisions[1].status, "expired");
  assert.equal(state.brain_decisions[2].status, "proposed");
  assert.equal(state.brain_experiments[0].status, "cancelled");
  assert.equal(state.brain_experiments[0].closed_reason, "bundle_mark_refused");
  assert.equal(state.brain_experiments[0].status_note, "bundle_mark_refused:below_floor");
  assert.equal(state.brain_experiments[1].status, "proposed");
  assert.equal(state.brain_experiments[2].status, "proposed");
});

await test("published mark closes hold artifacts and cancels plan53_bundle_mark with bundle_mark_published", async () => {
  const state = {
    brain_notifications: [
      { id: "n1", theme: "bundle_draft", payload: { item_id: "KK-0067B", kind: "bundle_listing_hold" }, dismissed_at: null, acted_at: null, decision_id: null },
    ],
    brain_decisions: [],
    brain_experiments: [
      { id: "e1", sku: "KK-0067", lever: "bundle", status: "proposed", is_test: false, policy_flags: { revive: true, revive_route: "plan53_bundle_mark" } },
    ],
  };
  const sb = makeFakeService(state);
  const res = await closeResolvedBundleArtifacts(sb, {
    packKey: "KK-0067B",
    singleSku: "KK-0067",
    outcome: "published",
    reason: "KK-0067B",
  });
  assert.deepEqual(res, { notificationsDismissed: 1, decisionsExpired: 0, experimentsCancelled: 1 });
  assert.equal(state.brain_experiments[0].closed_reason, "bundle_mark_published");
  assert.equal(state.brain_experiments[0].status_note, "bundle_mark_published:KK-0067B");
});

await test("isTest skips all writes", async () => {
  const state = {
    brain_notifications: [{ id: "n1", theme: "bundle_draft", payload: { item_id: "KK-0028B", kind: "bundle_listing_hold" }, dismissed_at: null, acted_at: null }],
    brain_decisions: [{ id: "d1", lever: "new_bundle", status: "proposed", is_test: false, dedupe_key: "bundle-listing-create-hold:KK-0028B:2026-12-23" }],
    brain_experiments: [{ id: "e1", sku: "KK-0028", lever: "bundle", status: "proposed", is_test: false, policy_flags: { revive: true, revive_route: "plan53_bundle_mark" } }],
  };
  const sb = makeFakeService(state);
  const res = await closeResolvedBundleArtifacts(sb, { packKey: "KK-0028B", singleSku: "KK-0028", outcome: "refused", isTest: true });
  assert.deepEqual(res, { notificationsDismissed: 0, decisionsExpired: 0, experimentsCancelled: 0 });
  assert.equal(sb.updates.length, 0);
});

await test("DB errors fail open without throwing", async () => {
  const sb = makeFakeService({}, { throwOn: "brain_notifications" });
  const res = await closeResolvedBundleArtifacts(sb, { packKey: "KK-0028B", singleSku: "KK-0028", outcome: "refused" });
  assert.deepEqual(res, { notificationsDismissed: 0, decisionsExpired: 0, experimentsCancelled: 0 });
});

console.log(`\n${passed} passed, 0 failed`);
