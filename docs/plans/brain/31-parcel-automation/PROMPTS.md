# KK Brain parcel automation — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/parcel-automation phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/31-parcel-automation-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/parcel-automation phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 31); docs/plans/brain/01-foundation/FUTURE.md (Baestao and 7-day door time); supabase/migrations/20260818_create_parcel_imports.sql; supabase/migrations/20260821_receive_parcel_import_inventory.sql; js/admin/parcelImports/utils/parcelPlanMath.js (fitShippingModel); supabase/config.toml.

Do: If plan 13 is not Done, stop and leave this plan Not started. Otherwise mark this plan and the indexes Active. Under "Phase 1 findings", record status values, weight columns, the receive RPC name, and whether any tracking column or raw_footer key already exists. Count [functions.*]. Read only.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: add a column; call Baestao or a carrier; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Baestao risk note

```text
Do KK brain/parcel-automation phase 2.

Read: README + FUTURE.md Baestao section + PHASES phase 2.

Do: Write BAESTAO-RISK.md. Forbid scrape, login automation, and orders. Say phase 14 writes no client unless the README contains the exact line Owner approves Baestao read-only MCP. Read-only means weights and tracking the owner already has.

Exit when: the file exists and forbids scrape and order; phase 2 is Done.
Do not: fetch Baestao; create an MCP config; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Tracking and receipt tables

```text
Do KK brain/parcel-automation phase 3.

Read: README + PHASES phase 3; supabase/migrations/20261117_brain_act_log.sql.

Do: Add one migration creating brain_parcel_tracking (parcel_import_id, tracking_number, shipper, shipped_at, arrived_at, status check label_created/in_transit/delivered/exception/unknown, source default manual, expected_door_at) and brain_parcel_receipts (parcel_import_id, counts jsonb, damage_note, weight_actual_grams, charged_grams, delta_grams). RLS on, admin SELECT via COALESCE(public.is_admin(), false), service role all, revoke anon/public, grant authenticated SELECT only. Do not alter parcel_imports.status.

Exit when: the file matches that RLS shape; phase 3 is Done.
Do not: apply it; call a carrier; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Door-time and late views

```text
Do KK brain/parcel-automation phase 4.

Read: README decisions; PHASES phase 4; the phase 3 migration.

Do: Add one migration creating v_brain_parcel_door_time (median days by shipper, else 7 when the sample is under 3), v_brain_parcel_late, v_brain_parcel_receive_gap (delivered and inventory_received_at is null), and v_brain_sku_inbound (unreceived units and an ETA). Revoke anon and public. Grant authenticated SELECT.

Exit when: the file exists and names those four views; phase 4 is Done.
Do not: apply it; edit parcelPlanMath.js; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - ETA module

```text
Do KK brain/parcel-automation phase 5.

Read: README + PHASES phase 5.

Do: Add supabase/functions/_shared/brainParcelEta.ts. Median door days when the sample is at least 3, otherwise 7. Late when status is label_created or in_transit and now is past expected door. No fetch.

Exit when: `node scripts/brain/31-parcel-automation-p5-selftest.mjs` exits 0; phase 5 is Done.
Do not: call a carrier; edit brain-ebay-pulse; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 - Receive checklist module

```text
Do KK brain/parcel-automation phase 6.

Read: README + PHASES phase 6; parcel_import_items columns from Phase 1 findings.

Do: Add supabase/functions/_shared/brainParcelReceive.ts. Compare counted qty to expected qty, keep a damage note, and set delta_grams to weighed grams minus xls charged grams. Return a payload. Do not call receive_parcel_import_inventory.

Exit when: `node scripts/brain/31-parcel-automation-p6-selftest.mjs` exits 0; phase 6 is Done.
Do not: receive stock; edit the receive RPC; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 - Module fixtures

```text
Do KK brain/parcel-automation phase 7.

Read: brainParcelEta.ts; brainParcelReceive.ts; PHASES phase 7.

Do: Node self-test (no Deno): under 3 samples returns 7 days, a past expected door is late, a short count is flagged, and neither module names receive_parcel_import_inventory. Run those tests only.

Exit when: `node scripts/brain/31-parcel-automation-p7-selftest.mjs` exits 0; phase 7 is Done.
Do not: call a carrier; deploy; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Inbound contract

```text
Do KK brain/parcel-automation phase 8.

Read: README + PHASES phase 8; docs/plans/brain/13-restock-parcel/README.md; docs/plans/brain/30-restock-raise-acts/README.md.

Do: Write INBOUND-CONTRACT.md. Plan 13 reads v_brain_sku_inbound. Plan 06 may read it for days of cover. Plan 30 reads v_brain_parcel_receive_gap. Charged-versus-actual lives on brain_parcel_receipts. Do not edit those plans.

Exit when: the doc names the three views and the three readers; phase 8 is Done.
Do not: edit parcelProposal.ts or brainPulseSensors.ts; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Pulse late and inbound mode

```text
Do KK brain/parcel-automation phase 9. SOLO.

Read: README + PHASES phase 9; brain-ebay-pulse/index.ts; brainParcelEta.ts; brainParcelReceive.ts; brainLog.ts if it exists.

Do: Add modes parcel_inbound and parcel_receipt_save, admin JWT or x-cron-secret. Inbound inserts parcel_late bells, deduped per parcel per day. Save inserts one brain_parcel_receipts row and must not call receive_parcel_import_inventory. Write a decision lever parcel_inbound. If brainLog.ts is missing, stop Blocked on plan 05. No new function.

Exit when: `node scripts/brain/31-parcel-automation-p9-selftest.mjs` exits 0; a search of the save path shows no receive call; phase 9 is Done.
Do not: deploy; call a carrier; receive stock; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 10 - Phone checklist page

```text
Do KK brain/parcel-automation phase 10.

Read: README phone decision; PHASES phase 10; one existing admin page shell.

Do: Add pages/admin/parcel-receive.html and js/admin/brainParcelReceive.js. Fields: tracking number, shipper, counted qty, damage note, weighed grams. Save posts parcel_receipt_save. Leave any receive control disabled until a receipt id comes back. Do not call the receive RPC. Large fields.

Exit when: node --check passes; count, damage, and weight are on the page; phase 10 is Done.
Do not: edit adminNav.js; push to main; receive stock; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Bell deep link

```text
Do KK brain/parcel-automation phase 11. SOLO.

Read: js/shared/adminNav.js; PHASES phase 11.

Do: Theme parcel_late links to /pages/admin/parcel-receive.html. Do not change stock_sync.

Exit when: the theme exists and stock_sync is unchanged; phase 11 is Done.
Do not: push to main; send push; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Apply, deploy, and push (gated)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/parcel-automation phase 12. SOLO.
Auto runs this with Justin's go.

Read: README + PHASES phase 12 + both migration files.

Do: Confirm no new function. Apply both migrations. Deploy brain-ebay-pulse. Push only the parcel-receive page, its script, and the adminNav.js parcel_late link. Record 401 and an unchanged function count.

Exit when: SQL is applied, the function is deployed, the page is pushed, and phase 12 is Done.
Do not: insert a tracking number; call Baestao; receive stock.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 13 - Live tracking and checklist evidence (gated)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/parcel-automation phase 13. SOLO.
Auto runs this with Justin's go.

Read: README + PHASES phase 13 + the phone page.

Do: Justin types one tracking number, or write that he has none. Save one checklist on a parcel he names. Call receive_parcel_import_inventory only if his go contains the words receive this parcel. Query v_brain_parcel_late and record the count. Write EVIDENCE.md with ids and counts.

Exit when: evidence has the tracking note, the receipt result, and the late-view count; phase 13 is Done.
Do not: scrape a carrier; place an order; invent a tracking number.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 14 - Baestao build or park (gated)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/parcel-automation phase 14. SOLO.
Auto runs this with Justin's go.

Read: README + BAESTAO-RISK.md + PHASES phase 14.

Do: If the README does not contain the exact line Owner approves Baestao read-only MCP, write BAESTAO-EVAL.md as parked and add no config. If that line is present, list a read-only scope in BAESTAO-EVAL.md and still add no client, no login, and no order call.

Exit when: BAESTAO-EVAL.md exists and contains no client code; phase 14 is Done.
Do not: fetch Baestao; store a password; place an order.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 14 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 15 - Ops runbook

```text
Do KK brain/parcel-automation phase 15.

Read: README, EVIDENCE.md, BAESTAO-EVAL.md, INBOUND-CONTRACT.md.

Do: Write RUNBOOK.md: type a tracking number on the phone, how late is decided, checklist before the existing receive button, which views feed plans 13, 06, and 30, and that Baestao is parked. Link the evidence and the eval.

Exit when: the runbook exists and links the evidence; phase 15 is Done.
Do not: deploy; receive stock; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/parcel-automation phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 12, 13, and 14. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with a gated phase still open; start another plan's code.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/31-parcel-automation -Phase 16 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
