#!/usr/bin/env node
import assert from "node:assert/strict";
import { photoCoverageDetailHtml, isPhotoCoverageRow } from "../../js/admin/brain/photoCoverage.js";

const row = {
  lever: "photo_coverage",
  before_data: {
    kind: "photo_coverage",
    product_id: "p1",
    live_count: 1,
    slot_max: 24,
    present: 1,
    required: 7,
    shots: [
      { shot_type: "back", shot_label: "Back / reverse", prompt: "Prompt for back", reference_urls: ["https://cdn.test/m.jpg"], reference_labels: ["main"], what_to_upload: "Upload back shot" },
      { shot_type: "scale", shot_label: "Scale / size reference", prompt: "Prompt for scale", reference_urls: ["https://cdn.test/m.jpg"], reference_labels: ["main"], what_to_upload: "Upload scale shot" },
    ],
  },
};

assert.equal(isPhotoCoverageRow(row), true);
assert.equal(isPhotoCoverageRow({ lever: "price" }), false);
assert.equal(photoCoverageDetailHtml({ lever: "price" }), "");

const html = photoCoverageDetailHtml(row, {
  "p1::back": { status: "queued" },
  "p1::scale": { status: "added", act_log_id: "act-123" },
});
assert.ok(html.includes("Prompt for back"));
assert.ok(html.includes("data-pc-copy"));
assert.ok(html.includes("data-pc-na"));
assert.ok(html.includes("data-pc-upload"));
assert.ok(html.includes('data-pc-status="queued"'));
assert.ok(html.includes('data-pc-status="added"'));
assert.ok(html.includes('data-pc-undo="act-123"'));

console.log("68-photo-coverage-ui-selftest: 4/4 passed");
