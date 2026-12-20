#!/usr/bin/env node
// Plan brain/66-listing-diagnosis-agent phase 18 selftest: Activity cause copy for diagnosis write and hold rows (pure, no network).
import assert from "node:assert/strict";
import { diagnosisInfo, diagnosisCauseLine, diagnosisHoldInfo } from "../../js/admin/brain/diagnosisActivityCopy.js";
import { describe, holdInfo } from "../../js/admin/brain/activityCopy.js";
import { activityBucket } from "../../js/admin/brain/activityBucket.js";

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log("ok   " + name); } catch (e) { fail++; console.log("FAIL " + name + " :: " + e.message); }
}
const NO_CHOICE = /\b(approve|deny|confirm)\b/i;
const strip = (r) => ({ ...r, before_data: {}, after_data: {}, rationale: null });

// text optimizer write picked by the reviewed diagnosis lever (plan 66 phase 8)
const write = {
  kind: "write", action_type: "listing_text_apply", status: "acted", lever: "title", sku: "KK-1201", source: "cron", is_test: false,
  before_data: { title: "Old Beanie", diagnosis: { cause: "low_ctr", lever: "title", rank: 2, review_status: "confirmed" } },
  after_data: { title: "Black Knit Beanie Hat Cuffed" },
};
// money consumer write with flat fields and an agent lever change (plan 66 phase 10)
const money = {
  kind: "write", action_type: "ebay_ads_apply", status: "acted", lever: "ads", sku: "KK-1202", source: "cron", is_test: false,
  before_data: { ad_pct: 6, diagnosis_cause: "ad_cost", diagnosis_lever: "ads", diagnosis_rank: 1, diagnosis_review_status: "changed" },
  after_data: { ad_pct: 3 },
};
// text run held because today's diagnosis is missing
const hold = {
  kind: "notice", action_type: "listing_text_optimize", status: "skipped", lever: "title", sku: "KK-1203", source: "cron", is_test: false,
  title_raw: "Text run held", before_data: { reason: "diagnosis_hold:missing_diagnosis" }, after_data: {},
};
// money run held: labeled-loss wait (label pending) with a named cause
const labelHold = {
  kind: "notice", action_type: "price_offer_optimize", status: "skipped", lever: "price", sku: "KK-1204", source: "cron", is_test: false,
  before_data: { diagnosis: { cause: "label_pending", lever: "none", rank: 5, held: { reason: "label_pending", missing: [] } } }, after_data: {},
};
const plain = { kind: "write", action_type: "ebay_price_apply", status: "acted", lever: "price", sku: "KK-1", before_data: { price_cents: 1000 }, after_data: { price_cents: 1100 } };

check("diagnosisInfo reads nested and flat fields", () => {
  assert.deepEqual(diagnosisInfo(write), { cause: "low_ctr", lever: "title", rank: 2, hold: null, reviewed: "confirmed" });
  assert.equal(diagnosisInfo(money).cause, "ad_cost");
  assert.equal(diagnosisInfo(hold).hold, "missing_diagnosis");
  assert.equal(diagnosisInfo(plain), null);
});
check("diagnosis write row: summary names cause, rank and the one lever written", () => {
  const d = describe(write);
  assert.ok(d.summary.startsWith("Cause: low click-through (rank 2). Wrote the title change only."), d.summary);
  assert.equal(d.hold, null);
  assert.equal(d.chip, "ok");
  assert.ok(!NO_CHOICE.test(d.title + " " + d.summary));
});
check("money write row: cause + lever change note + before/after kept", () => {
  const s = describe(money).summary;
  assert.ok(s.includes("Cause: ad fee ate the profit (rank 1)"), s);
  assert.ok(s.includes("Wrote the ad rate change only."), s);
  assert.ok(s.includes("Lever changed at review with a data reason."), s);
  assert.ok(s.includes("Ad rate 6% → 3%"), s);
});
check("previewed diagnosis write says nothing written", () => {
  assert.ok(diagnosisCauseLine({ ...write, status: "previewed" }).includes("Previewed the title change (nothing written)."));
});
check("diagnosis hold row: info hold, held reason, nothing written, no Approve", () => {
  const d = describe(hold);
  assert.equal(d.hold.type, "diagnosis_hold");
  assert.equal(d.chip, "info");
  assert.equal(d.title, "Held by diagnosis: title for KK-1203");
  assert.ok(d.summary.startsWith("Held: today's diagnosis is missing for some listings."), d.summary);
  assert.ok(d.summary.includes("Nothing was written"));
  assert.ok(!NO_CHOICE.test(d.title + " " + d.summary));
});
check("label-pending hold names the cause and does not call it a loss", () => {
  const h = diagnosisHoldInfo(labelHold);
  assert.ok(h.summary.includes("unlabeled sale is not called a loss"), h.summary);
  assert.ok(h.summary.includes("Cause: label cost not in yet (rank 5)."), h.summary);
  assert.equal(holdInfo(labelHold).type, "diagnosis_hold");
});
check("non-diagnosis rows unchanged", () => {
  assert.equal(diagnosisCauseLine(plain), null);
  assert.equal(diagnosisHoldInfo(plain), null);
  assert.equal(describe(plain).summary, "Price $10.00 → $11.00");
});
check("plan 63 buckets unchanged by diagnosis copy", () => {
  for (const r of [write, money, hold, labelHold]) assert.equal(activityBucket(r), activityBucket(strip(r)), r.sku);
  assert.equal(describe(write).bucket, "happened");
  assert.equal(activityBucket({ kind: "proposal", status: "proposed", lever: "propose_end", sku: "KK-1" }), "needs_me");
});

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
