#!/usr/bin/env node
import assert from "node:assert/strict";
import { runPhotoCoverageQueuedAdds } from "../../supabase/functions/_shared/photoCoverageLoad.ts";

function makeMock(state) {
  function builder(table) {
    const filters = [];
    const chain = {
      select(_c, opts) { chain._opts = opts; return chain; },
      eq(col, val) { filters.push((r) => r[col] === val); return chain; },
      is(col, val) { filters.push((r) => (r[col] ?? null) === val); return chain; },
      in(col, vals) { filters.push((r) => vals.includes(r[col])); return chain; },
      gte(col, val) { filters.push((r) => String(r[col] || "9999") >= String(val)); return chain; },
      order() { return chain; },
      maybeSingle() {
        const rows = (state[table] || []).filter((r) => filters.every((f) => f(r)));
        return Promise.resolve({ data: rows[0] || null, error: null });
      },
      then(resolve) {
        const rows = (state[table] || []).filter((r) => filters.every((f) => f(r)));
        if (chain._opts?.count === "exact") resolve({ count: rows.length, data: null, error: null });
        else resolve({ data: rows, error: null });
      },
    };
    return chain;
  }
  return { from: builder };
}

// 1) Queued upload waits while experiment is open, applies after it closes, and respects cap=1
const state = {
  brain_settings: [{ id: 1, acts_enabled: true, act_type_enabled: { photo_coverage_ebay: true }, daily_caps: { photo_coverage: 1 } }],
  brain_photo_labels: [
    { id: "q1", product_id: "p1", live_url: "https://cdn.test/1.jpg", shot_type: "back", queued_for_add: true, added_at: null, queued_at: "2026-12-20T01:00:00Z" },
    { id: "q2", product_id: "p2", live_url: "https://cdn.test/2.jpg", shot_type: "scale", queued_for_add: true, added_at: null, queued_at: "2026-12-20T02:00:00Z" },
    { id: "q3", product_id: "p3", live_url: "https://cdn.test/3.jpg", shot_type: "back", queued_for_add: true, added_at: null, queued_at: "2026-12-20T03:00:00Z" },
  ],
  brain_experiments: [{ product_id: "p1", status: "active" }],
  brain_act_log: [],
};

const calls = [];
const r1 = await runPhotoCoverageQueuedAdds(makeMock(state), { dryRun: false }, {
  callCoverageAdd: async (b) => { calls.push(b.product_id); return { http: 200, body: { ok: true, written: true } }; },
});
assert.equal(r1.ok, true);
assert.equal(r1.skipped_open_experiment, 1); // p1 waited
assert.equal(r1.applied, 1); // p2 applied
assert.equal(r1.skipped_cap, 1); // p3 stopped by cap=1
assert.deepEqual(calls, ["p2"]);

// Close p1's experiment and raise cap -> p1 now applies
state.brain_experiments = [];
state.brain_photo_labels = [state.brain_photo_labels[0]];
state.brain_settings[0].daily_caps.photo_coverage = 5;
const r2 = await runPhotoCoverageQueuedAdds(makeMock(state), { dryRun: false }, {
  callCoverageAdd: async (b) => { calls.push(b.product_id); return { http: 200, body: { ok: true, written: true } }; },
});
assert.equal(r2.applied, 1);
assert.deepEqual(calls, ["p2", "p1"]);

console.log("68-photo-coverage-queued-selftest: 2/2 passed");
