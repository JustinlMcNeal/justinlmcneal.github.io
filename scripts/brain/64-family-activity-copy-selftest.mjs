#!/usr/bin/env node
// Plan brain/64-family-listing-learning phase 9 selftest: Activity happened copy for family transfers (pure, no network).
import assert from "node:assert/strict";
import { familyTransferInfo, familyTransferTitle, familyTransferSummary } from "../../js/admin/brain/familyTransferCopy.js";
import { describe } from "../../js/admin/brain/activityCopy.js";
import { activityBucket } from "../../js/admin/brain/activityBucket.js";

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log("ok   " + name); } catch (e) { fail++; console.log("FAIL " + name + " :: " + e.message); }
}
const NO_CHOICE = /\b(approve|deny|confirm)\b/i;

// experiment row from v_brain_activity + attached brain_family_transfers row (keep transfer, harm watch)
const transfer = {
  kind: "experiment", action_type: "experiment_running", status: "running", lever: "title", sku: "KK-1104", is_test: false,
  title_raw: "Family transfer", before_data: {}, after_data: {},
  family_transfer: { pattern_id: "p1", family_key: "beanie", lever: "title", pattern_key: "title:lead_color", teacher_sku: "KK-1101",
    receiver_sku: "KK-1104", prior_strength: "target_keep", before_text: "Knit Beanie Hat Winter Warm Black",
    after_text: "Black Knit Beanie Hat Cuffed Winter Warm Unisex", status: "active", is_test: false },
};
// same transfer seen only through experiment policy flags (no transfers row joined)
const viaFlags = {
  kind: "experiment", status: "running", lever: "title", sku: "KK-1105", is_test: false,
  experiment_data: { policy_flags: { family_watch: true, family_harm_only: true, rules_version: 2, family_key: "beanie",
    family_pattern_id: "p1", family_pattern_key: "title:lead_color", family_teacher_sku: "KK-1101" } },
  before_data: { title: "Beanie Cuffed Grey" }, after_data: { title: "Grey Knit Beanie Hat Cuffed" },
};
// weak observational prior shaping the listing's own experiment
const weak = {
  kind: "experiment", status: "running", lever: "title", sku: "KK-1106", is_test: false,
  policy_flags: { family_prior: "weak", family_key: "beanie", family_pattern_key: "title:lead_color", family_pattern_id: "p2" },
  family_transfer: { teacher_sku: "KK-1102" }, before_data: { title: "Old" }, after_data: { title: "New" },
};
const plainExp = { kind: "experiment", status: "running", lever: "title", sku: "KK-0059", is_test: false, before_data: { title: "A" }, after_data: { title: "B" } };

check("keep transfer: info fields", () => {
  const x = familyTransferInfo(transfer);
  assert.equal(x.strength, "keep"); assert.equal(x.teacher_sku, "KK-1101"); assert.equal(x.receiver_sku, "KK-1104");
  assert.equal(x.family, "beanie"); assert.equal(x.lever, "title");
});
check("keep transfer: title names teacher, lever, receiver", () => {
  assert.equal(familyTransferTitle(transfer), "Applied a proven title pattern from KK-1101 on KK-1104");
});
check("keep transfer: summary shows family, lever, prior, adapted before → after", () => {
  const s = familyTransferSummary(transfer);
  for (const w of ["Family: beanie", "title", "prior: keep (proven on KK-1101)", "Knit Beanie Hat Winter Warm Black", "→", "Black Knit Beanie Hat Cuffed Winter Warm Unisex", "Harm watch"]) assert.ok(s.includes(w), w);
});
check("describe(): transfer is a happened row with no Approve / Deny / Confirm", () => {
  const d = describe(transfer);
  assert.equal(d.bucket, "happened");
  assert.equal(d.title, familyTransferTitle(transfer));
  assert.equal(d.summary, familyTransferSummary(transfer));
  assert.ok(!NO_CHOICE.test(d.title + " " + d.summary));
});
check("policy-flag-only transfer still reads as keep with before → after", () => {
  const d = describe(viaFlags);
  assert.equal(d.bucket, "happened");
  assert.ok(d.title.startsWith("Applied a proven title pattern from KK-1101"));
  assert.ok(d.summary.includes("Beanie Cuffed Grey → Grey Knit Beanie Hat Cuffed"));
});
check("weak observational prior labeled weak, not keep", () => {
  const d = describe(weak);
  assert.equal(familyTransferInfo(weak).strength, "weak");
  assert.ok(d.summary.includes("prior: weak observational (from KK-1102)"));
  assert.ok(!d.summary.includes("keep (proven"));
  assert.equal(d.bucket, "happened");
});
check("non-family experiment unchanged (no transfer copy)", () => {
  assert.equal(familyTransferInfo(plainExp), null);
  assert.ok(!describe(plainExp).title.includes("pattern"));
});
check("plan 63 bucket rules unchanged: is_test transfer -> notes; proposals still choices", () => {
  assert.equal(activityBucket({ ...transfer, is_test: true }), "notes");
  assert.equal(activityBucket({ kind: "proposal", status: "proposed", lever: "propose_end", sku: "KK-1" }), "needs_me");
  assert.equal(activityBucket({ kind: "write", status: "acted", lever: "title", sku: "KK-1" }), "happened");
});

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
