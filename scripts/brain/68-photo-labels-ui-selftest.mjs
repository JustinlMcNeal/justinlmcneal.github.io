#!/usr/bin/env node
import assert from "node:assert/strict";
import { photoCoverageBadgeHtml, photoLabelsPanelHtml, savePhotoLabel } from "../../js/admin/brain/photoLabels.js";

const badge = photoCoverageBadgeHtml({ present: 6, required: 8, live_count: 9, slot_max: 24 });
assert.ok(badge.includes("Shots 6 of 8 · 9 of 24 slots"));

const panelHtml = photoLabelsPanelHtml([
  { product_id: "p1", sku: "KK_0066", live_url: "https://cdn.test/1.jpg", shot_type: "back", confidence: 0.65 },
  { product_id: "p2", sku: "KK-0070", live_url: "https://cdn.test/2.jpg", shot_type: null, confidence: null },
]);
assert.ok(panelHtml.includes("Photo labels to confirm (2)"));
assert.ok(panelHtml.includes("Unconfirmed (65%)"));
assert.ok(panelHtml.includes("Unlabeled"));

// Round-trip fixture save
const saved = [];
const mockSb = {
  from(tbl) {
    return {
      upsert(row) {
        saved.push({ tbl, row });
        return Promise.resolve({ data: row, error: null });
      },
    };
  },
};
const res = await savePhotoLabel(mockSb, { product_id: "p1", live_url: "https://cdn.test/1.jpg", shot_type: "scale" });
assert.equal(res.ok, true);
assert.equal(saved[0].tbl, "brain_photo_labels");
assert.equal(saved[0].row.label_source, "owner");
assert.ok(saved[0].row.confirmed_at);

console.log("68-photo-labels-ui-selftest: 3/3 passed");
