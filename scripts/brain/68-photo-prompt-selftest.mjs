#!/usr/bin/env node
import assert from "node:assert/strict";
import { buildShotPrompt } from "../../supabase/functions/_shared/photoCoveragePromptCore.ts";

let pass = 0;
function test(name, fn) {
  fn();
  pass++;
}

// Example 1: KK_0066 scale (no dimensions -> drops dimensions line cleanly)
test("Example 1 KK_0066 scale without dimensions", () => {
  const url = "https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/catalog/1768527116838-mcxbno.webp";
  const r = buildShotPrompt(
    "scale",
    {
      title: "8-Ball Dice Charm Keychain Black Pool Dice Bag Charm Keyring",
      product_type: "charms_keychains",
      aspects: {
        Brand: ["Unbranded"],
        Color: ["Black & Silver"],
        Theme: ["Gaming, Dice, Billiards (8-ball)"],
        Material: ["Metal hardware; acrylic/plastic charms (inferred)"],
        Features: ["Keychain, Bag Charm, Detachable Clasp, Multi-charm"],
      },
      condition: "NEW",
    },
    [url],
    [{ live_url: url, shot_type: "main" }],
  );
  assert.ok(r.prompt.includes("8-Ball Dice Charm Keychain Black Pool Dice Bag Charm Keyring"));
  assert.ok(r.prompt.includes("held in a hand or placed next to a smartphone"));
  assert.ok(!r.prompt.includes("Dimensions:"));
  assert.deepEqual(r.reference_urls, [url]);
  assert.ok(r.what_to_upload.includes("scale photo"));
});

// Scale WITH dimensions includes Dimensions line
test("scale with dimensions includes Dimensions line", () => {
  const r = buildShotPrompt(
    "scale",
    { title: "Test Charm", product_type: "charms_keychains", dimensions: "3.5 in x 1.2 in" },
    ["https://cdn.test/m.jpg"],
    [{ live_url: "https://cdn.test/m.jpg", shot_type: "main" }],
  );
  assert.ok(r.prompt.includes("Dimensions: 3.5 in x 1.2 in."));
});

// Example 2: KK-0070 lifestyle
test("Example 2 KK-0070 lifestyle", () => {
  const url = "https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/gallery/1794358170222-kk-0070-1.jpg";
  const r = buildShotPrompt(
    "lifestyle",
    {
      title: "Women's Hooded Knit Balaclava Beanie Scarf 3-in-1 Pom Pom Winter Hat Neck Warmer",
      product_type: "hats_headwear",
      aspects: { Type: ["Beanie"], Size: ["One Size"], Style: ["Balaclava"], Features: ["Coldproof", "Lined"], "Fabric Type": ["Knit"], Season: ["Fall", "Winter"] },
      condition: "NEW",
    },
    [url],
    [{ live_url: url, shot_type: "main" }],
  );
  assert.ok(r.prompt.includes("KARRY KRAZE brand atmosphere"));
  assert.ok(r.prompt.includes("Fabric Type: Knit"));
  assert.deepEqual(r.reference_urls, [url]);
});

// Example 3: KK-0006 detail_hardware
test("Example 3 KK-0006 detail_hardware", () => {
  const url = "https://yxdzvzscufkvewecvagq.supabase.co/storage/v1/object/public/products/catalog/1768168294516-2sp6y.webp";
  const r = buildShotPrompt(
    "detail_hardware",
    {
      title: "Celestial Round Crossbody Bag — Gold Chain, Heart Charms, Stars",
      product_type: "bags_belts",
      aspects: { Closure: ["Zipper"], "Hardware Color": ["Gold"], "Exterior Material": ["Faux Fur"] },
      condition: "NEW",
    },
    [url],
    [{ live_url: url, shot_type: "main" }],
  );
  assert.ok(r.prompt.includes("hardware and construction detail"));
  assert.ok(r.prompt.includes("Hardware Color: Gold"));
  assert.deepEqual(r.reference_urls, [url]);
});

// Non-New condition shot warns real camera photo only
test("non-New condition shot enforces real camera only", () => {
  const r = buildShotPrompt(
    "condition",
    { title: "Pre-Owned Bag", product_type: "bags_belts", condition: "USED_EXCELLENT" },
    ["https://cdn.test/m.jpg"],
    [{ live_url: "https://cdn.test/m.jpg", shot_type: "main" }],
  );
  assert.ok(r.prompt.includes("Real camera photo required"));
  assert.ok(r.what_to_upload.includes("real camera photo only"));
});

console.log(`68-photo-prompt-selftest: ${pass}/${pass} passed`);
