# KK Brain bundles engine — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/bundles-engine phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/15-bundles-engine-pN-selftest.mjs`.

## Phase 1 — Promote + findings

```text
Do KK brain/bundles-engine phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/ebay/01-bundles/MATH.md; DISCOUNTS-AUDIT.md; STOCK.md; supabase/functions/_shared/virtualBundleChannelQty.ts; supabase/functions/ebay-manage-listing/index.ts actions create_item, create_offer, publish, get_volume_discount, update_volume_discount, create_volume_discount, withdraw; supabase/config.toml; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Mark brain/15-bundles-engine Active. Write findings: which of those actions exist, that they are live writes, the component table name if the virtual-bundle migration names one, and whether brainLog.ts, brain_experiments, and brain_settings exist. Record the function count.

Exit when: findings are in the README; indexes Active; phase 1 Done.
Do not: call eBay; edit ebay-manage-listing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 — Function-cap decision

```text
Do KK brain/bundles-engine phase 2.

Read: README findings + PHASES phase 2; docs/plans/brain/01-foundation/USAGE.md.

Do: Record extend brain-safe-act, no new function, no new cron, usage class light.

Exit when: the note is in the README; phase 2 Done.
Do not: edit config.toml; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 — Candidate SQL file

```text
Do KK brain/bundles-engine phase 3.

Read: README findings + PHASES phase 3; supabase/migrations/20260930_inventory_phase10ac_virtual_bundle_channel_qty.sql; supabase/migrations/20261117_brain_act_log.sql for grant style.

Do: One migration with function public.brain_bundle_candidates(), SECURITY INVOKER. Exclude ebay_do_not_list products and KK-0016B, KK-0017B, KK-0059B. Sellable qty from get_channel_sync_available_qty. Use the component table only if phase 1 named it. Revoke public and anon. Grant execute to authenticated and service_role. Do not create a table.

Exit when: the file exists; phase 3 Done.
Do not: apply it; invent a table.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 — Bundle math module

```text
Do KK brain/bundles-engine phase 4.

Read: README + PHASES phase 4; docs/plans/ebay/01-bundles/MATH.md (fee and label assumptions); js/admin/ebayListings/profitPreview.js label tiers.

Do: Add supabase/functions/_shared/brainBundleMath.ts. Pure function. Profit = price * (1 - 0.1325 - ad) - 0.40 - label - landed. A candidate clears only when that profit is at least $2 and it beats two singles that each pay their own label. No network.

Exit when: `node scripts/brain/15-bundles-engine-p4-selftest.mjs` exits 0; a node self-test shows a sub-$2 case refused and a shared-label win accepted; phase 4 Done.
Do not: call eBay; edit brain-safe-act; change the locked $24.99 or $19.99 prices.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 5 — Bundle draft module

```text
Do KK brain/bundles-engine phase 5.

Read: README + PHASES phase 5; brainBundleMath.ts; the phase 3 SQL.

Do: Add supabase/functions/_shared/brainBundleDraft.ts. One proposal per call: buy-2 percent on Beanies or Charms, or a new pack. Refuse a do-not-list component. Do not emit Mix & match. No eBay client.

Exit when: `node scripts/brain/15-bundles-engine-p5-selftest.mjs` exits 0; phase 5 Done.
Do not: call eBay; edit brain-safe-act.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 — Discount preview, confirm, and undo

```text
Do KK brain/bundles-engine phase 6. SOLO.

Read: README + PHASES phase 6; supabase/functions/brain-safe-act/index.ts; brainBundleDraft.ts. Use brain_settings, brain_experiments, and brainLog.ts only if present.

Do: Modes bundle_preview (no eBay), bundle_confirm_discount, and bundle_undo_discount. Preview writes theme bundle_draft. Confirm re-checks do-not-list, settings fail-closed, cap, and one open experiment, then calls update_volume_discount or create_volume_discount and stores the previous percent on the act row. Undo writes that percent back and does not end a listing. Log lever bundle_discount. If settings or brainLog.ts is missing, mark Blocked and do not create those files. Do not call publish or withdraw.

Exit when: `node scripts/brain/15-bundles-engine-p6-selftest.mjs` exits 0; phase 6 Done or Blocked with the missing path.
Do not: deploy; invoke the function.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 — Create confirm, no auto-undo

```text
Do KK brain/bundles-engine phase 7. SOLO.

Read: README + PHASES phase 7; brain-safe-act/index.ts; virtualBundleChannelQty.ts.

Do: Mode bundle_confirm_create. Quantity is get_channel_sync_available_qty; null or error refuses. Then create_item, create_offer, and publish. Decision lever new_bundle. The act row's error or note field must say no_undo: create is not reversed by ending the listing. Do not implement withdraw, delete_item, or delete_offer.

Exit when: `node scripts/brain/15-bundles-engine-p7-selftest.mjs` exits 0; README states the no-undo rule; phase 7 Done.
Do not: deploy; invoke the function; add an end-listing path.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 — Bell approve

```text
Do KK brain/bundles-engine phase 8. SOLO.

Read: README + PHASES phase 8; js/shared/adminNav.js.

Do: Theme bundle_draft shows the profit math and a Confirm button. Discount rows get Undo (bundle undo mode only if phase 6 stored the previous percent; otherwise hide Undo). Create rows show "No automatic undo" and no End control. Do not change stock_sync confirm.

Exit when: node syntax check passes; phase 8 Done.
Do not: call eBay from the browser; edit pulse files.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 — Runbook

```text
Do KK brain/bundles-engine phase 9.

Read: README + PHASES phase 9.

Do: Write RUNBOOK.md. Math bar, groups left alone, undo only for discount percents, create has no auto-undo, never end a listing. Link it from the README.

Exit when: RUNBOOK.md is linked; phase 9 Done.
Do not: deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 — Apply and deploy (GATED: Auto, with Justin's go)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Auto runs this with Justin's go: re-check the function count, apply brain_bundle_candidates, deploy brain-safe-act only. Do not publish a listing or change a discount. Do not add a function.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 10 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 11 — Live smoke, one act (GATED: Justin picks it)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Default smoke: Justin confirms one buy-2 percent change on one existing Beanies or Charms group. Auto reads it back with get_volume_discount, then undo restores the previous percent. A new listing runs only if Justin names that SKU, and the evidence must say there is no undo. One target. Do not end a listing. Write EVIDENCE.md.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 12 — Indexes + plan close

```text
Do KK brain/bundles-engine phase 12. SOLO.

Read: README + PHASES + EVIDENCE.md + both plan indexes + docs/plans/roadmap.md.

Do: Confirm phases 1-11 are Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four say Done (date); phase 12 Done.
Do not: mark Done without evidence; start another plan.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
