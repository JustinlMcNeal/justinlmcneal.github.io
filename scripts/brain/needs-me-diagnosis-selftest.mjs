// Selftest: brain/66-listing-diagnosis-agent phase 17 needs-me exceptions.
// Run: node scripts/brain/needs-me-diagnosis-selftest.mjs
import assert from "node:assert/strict";
import { diagnosisExceptions, exceptionKind, EXCEPTION_KINDS } from "../../js/admin/brain/needsMeDiagnosis.js";

const sale = (p) => ({ newest_sale: { label_known: true, profit_usd: p }, needs_me: p < 0 });
const rows = [
  { id: 1, sku: "KK-H1", ebay_listing_id: "1", cause: "healthy", lever: null, label_status: "no_sale", evidence: {}, review_status: "confirmed", reviewed_by: "smojo" },
  { id: 2, sku: "KK-T1", ebay_listing_id: "2", cause: "low_ctr", lever: "title", label_status: "no_sale", evidence: {}, review_status: "pending" },
  { id: 3, sku: "KK-P1", ebay_listing_id: "3", cause: "label_pending", lever: null, label_status: "pending", evidence: { newest_sale: { label_known: false, profit_usd: 2.5 } }, review_status: "pending" },
  { id: 4, sku: "KK-O1", ebay_listing_id: "4", cause: "open_experiment", lever: null, label_status: "no_sale", evidence: {}, review_status: "skipped" },
  { id: 5, sku: "KK-S1", ebay_listing_id: "5", cause: "low_ctr", lever: "title", label_status: "no_sale", evidence: {}, review_status: "changed", reviewed_by: "smojo", reviewed_lever: "title", review_reason: "rank moved" },
  { id: 6, sku: "KK-A1", ebay_listing_id: "6", cause: "low_ctr", lever: "title", label_status: "no_sale", evidence: {}, review_status: "changed", reviewed_by: "kk_listings", reviewed_lever: "photos", review_reason: "ctr below cohort, photo 1 dark" },
  { id: 7, sku: "KK-L1", ebay_listing_id: "7", cause: "ad_cost", lever: null, label_status: "labeled", hold_reason: "open_experiment", evidence: sale(-3.1), review_status: "pending" },
  { id: 8, sku: "KK-L2", ebay_listing_id: "8", cause: "under_floor", lever: "price", label_status: "labeled", evidence: sale(-1.2), review_status: "pending" },
  { id: 9, sku: "KK-U1", ebay_listing_id: "9", cause: "label_pending", lever: null, label_status: "pending", evidence: { newest_sale: { label_known: false, profit_usd: -4 } }, review_status: "pending" },
];

const out = diagnosisExceptions({ rows, diagDate: "2026-12-20", hourEt: 9 });
const kinds = out.map((r) => r.payload.kind + ":" + r.sku).sort();
assert.deepEqual(kinds, ["agent_lever_change:KK-A1", "loss_no_legal_lever:KK-L1", "unlabeled_loss_wait:KK-U1"]);
for (const s of ["KK-H1", "KK-T1", "KK-P1", "KK-O1", "KK-S1", "KK-L2"]) assert.equal(out.some((r) => r.sku === s), false, s + " is routine and must stay off");
for (const r of out) {
  assert.equal(r.severity, "action");
  assert.equal(r.payload.view_only, true);
  assert.equal(r.payload.url.startsWith("/pages/admin/brain.html"), true);
}
assert.match(out.find((r) => r.sku === "KK-A1").detail, /ctr below cohort/);

const fail = diagnosisExceptions({ rows: [], diagDate: "2026-12-20", hourEt: 9 });
assert.equal(fail.length, 1);
assert.equal(fail[0].payload.kind, "diagnosis_failure");
assert.deepEqual(diagnosisExceptions({ rows: [], diagDate: "2026-12-20", hourEt: 3 }), [], "before the 3:15 run is not a failure");
assert.deepEqual(diagnosisExceptions({ missing: true }), [], "unapplied table is quiet");
assert.equal(exceptionKind(rows[0]), null);

const seen = new Set([...out, ...fail].map((r) => r.payload.kind));
for (const k of EXCEPTION_KINDS) assert.ok(seen.has(k), "kind covered: " + k);
console.log("needs-me diagnosis selftest ok:", [...seen].join(", "), "| healthy/routine rows off: 6");
