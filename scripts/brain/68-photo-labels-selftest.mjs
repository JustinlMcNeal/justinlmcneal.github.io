#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateLabelEntries } from "./68-photo-labels-import.mjs";

let pass = 0;
function test(name, fn) {
  fn();
  pass++;
}

test("valid entries + confidence < 0.8 -> unconfirmed", () => {
  const r = validateLabelEntries([
    { product_id: "00000000-0000-0000-0000-000000000001", live_url: "https://cdn.test/1.jpg", shot_type: "main", origin: "real", confidence: 0.95 },
    { product_id: "00000000-0000-0000-0000-000000000001", live_url: "https://cdn.test/2.jpg", shot_type: "back", origin: "generated", confidence: 0.65 },
  ]);
  assert.equal(r.ok, true);
  assert.equal(r.valid.length, 2);
  assert.equal(r.valid[0].confirmed, true);
  assert.equal(r.valid[1].confirmed, false);
  assert.equal(r.unconfirmedCount, 1);
  assert.deepEqual(r.countsByShot, { main: 1, back: 1 });
});

test("rejects bad shot_type, missing URL, and duplicate", () => {
  const r = validateLabelEntries([
    { product_id: "00000000-0000-0000-0000-000000000001", live_url: "https://cdn.test/1.jpg", shot_type: "bogus", origin: "real", confidence: 0.9 },
    { product_id: "00000000-0000-0000-0000-000000000001", live_url: "", shot_type: "main", origin: "real", confidence: 0.9 },
    { product_id: "00000000-0000-0000-0000-000000000001", live_url: "https://cdn.test/1.jpg", shot_type: "main", origin: "real", confidence: 0.9 },
  ]);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("invalid shot_type")));
  assert.ok(r.errors.some((e) => e.includes("missing live_url")));
  assert.ok(r.errors.some((e) => e.includes("duplicate")));
});

test("CLI dry run prints counts and writes nothing", () => {
  const tmp = join(tmpdir(), `plan68-labels-fixture-${Date.now()}.json`);
  writeFileSync(tmp, JSON.stringify([
    { product_id: "00000000-0000-0000-0000-000000000001", live_url: "https://cdn.test/a.jpg", shot_type: "main", origin: "real", confidence: 0.9 },
  ]));
  try {
    const out = execFileSync("node", ["scripts/brain/68-photo-labels-import.mjs", "--file", tmp], { encoding: "utf8" });
    assert.ok(out.includes('"mode": "dry_run"'));
    assert.ok(out.includes("Dry run complete; 0 rows written."));
  } finally {
    try { unlinkSync(tmp); } catch {}
  }
});

console.log(`68-photo-labels-selftest: ${pass}/${pass} passed`);
