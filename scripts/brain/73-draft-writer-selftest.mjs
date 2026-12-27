#!/usr/bin/env node
// Plan 73 draft writer source checks. No DB. Run: node scripts/brain/73-draft-writer-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const writer = read("supabase/functions/_shared/parcelDraftWrite.ts");
const pulse = read("supabase/functions/brain-ebay-pulse/index.ts");
const proposal = read("supabase/functions/_shared/parcelProposal.ts");

let failed = 0;
let passed = 0;
function check(name, cond) {
  if (cond) {
    passed++;
    console.log("ok   " + name);
  } else {
    failed++;
    console.log("FAIL " + name);
  }
}

check("writer has no node: import", !/from\s+["']node:/.test(writer) && !/from\s+["']node:/.test(proposal));
check("dry_run defaults true", /dryRun !== false/.test(writer) && /dry_run !== false/.test(pulse));
check("no write when flag off or dry", /canWrite = dryRun === false && flags.auto === true && flags.acts === true/.test(writer));
check("never updates source = manual", /\.eq\("source", "brain"\)/.test(writer) && !/\.eq\("source", "manual"\)/.test(writer));
check("updates require untouched planned crew rows", /\.eq\("status", "planned"\)/.test(writer) && /\.eq\("owner_edited", false\)/.test(writer));
check("pulse registers parcel_draft", /parcel_draft/.test(pulse) && /PARCEL_DRAFT_MODE/.test(pulse));
check("store calls draft after sensors", /runAllSensors\(service\)/.test(pulse) && /runParcelDraft\(service, \{ dryRun \}\)/.test(pulse));
check("proposal reads cover v2 with v1 fallback", /brain_restock_cover_v2/.test(proposal) && /falling back to brain_restock_cover v1/.test(proposal));
check("proposal uses price and weight ladders", /resolveUnitPrice/.test(proposal) && /resolveWeight/.test(proposal));
check("needs_data on meta and payload", /needs_data/.test(proposal));

console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
