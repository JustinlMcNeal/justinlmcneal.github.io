# KK Brain bundles engine — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/bundles-engine phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/15-bundles-engine-pN-selftest.mjs`.

## Phase 1 — Promote + findings

```text
Do KK brain/bundles-engine phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/ebay/01-bundles/MATH.md; DISCOUNTS-AUDIT.md; STOCK.md; supabase/functions/_shared/virtualBundleChannelQty.ts; supabase/functions/ebay-manage-listing/index.ts actions create_item, create_offer, publish, get_volume_discount, update_volume_discount, create_volume_discount, withdraw; supabase/functions/_shared/ebayDoNotList.ts; supabase/config.toml; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: If plan 07 or 09 Status does not start with Done, or `_shared/brainLog.ts` / brain_experiments / brain_settings are missing, stop and leave Not started. Otherwise mark brain/15-bundles-engine Active on the plan README, both indexes, and the roadmap; set **Auto-chain:** on and leave **Auto-run-gated:** off. Write "Phase 1 findings": which of those actions exist and that they are live writes; the component table name if the virtual-bundle migration names one; three locked pack prices; that loadEbayDoNotListProductIds returns empty on error (guard must fail closed); [functions.*] count; prefix 20270202 free.

Exit when: findings are in the README; indexes Active iff deps Done; phase 1 Done.
Do not: call eBay; edit ebay-manage-listing; deploy; promote if deps missing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. Confirm reserved migration prefix 20270202 is unused before writing SQL.
```

## Phase 2 — Function-cap decision

```text
Do KK brain/bundles-engine phase 2.

Read: README findings + PHASES phase 2; docs/plans/brain/01-foundation/USAGE.md.

Do: Record extend brain-safe-act, no new function, no new cron, usage class light, verify_jwt stays false.

Exit when: the note is in the README; phase 2 Done.
Do not: edit config.toml; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 — Candidate SQL file

```text
Do KK brain/bundles-engine phase 3.

Read: README findings + PHASES phase 3; supabase/migrations/20260930_inventory_phase10ac_virtual_bundle_channel_qty.sql; supabase/migrations/20261117_brain_act_log.sql for grant style.

Do: Write supabase/migrations/20270202_brain_bundle_candidates.sql (NOT APPLIED). Function public.brain_bundle_candidates(), SECURITY INVOKER. Exclude ebay_do_not_list products and KK-0016B, KK-0017B, KK-0059B. Sellable qty from get_channel_sync_available_qty. Use the component table only if phase 1 named it. rule_type = 'virtual_bundle'. Revoke public and anon. Grant execute to authenticated and service_role. Do not create a table.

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

Do: Add supabase/functions/_shared/brainBundleDraft.ts. One proposal per call: buy-2 percent on Beanies or Charms, or a new pack. Refuse a do-not-list component (fail closed unless ebay_do_not_list === false; on lookup error refuse — never treat loadEbayDoNotListProductIds empty-on-error as clear). Do not emit Mix & match. No eBay client.

Exit when: `node scripts/brain/15-bundles-engine-p5-selftest.mjs` exits 0; phase 5 Done.
Do not: call eBay; edit brain-safe-act; treat empty do-not-list set on error as clearance.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 — Discount preview, confirm, and undo

```text
Do KK brain/bundles-engine phase 6. SOLO.

Read: README + PHASES phase 6; supabase/functions/brain-safe-act/index.ts; brainBundleDraft.ts; brainPulseUtils.ts; brainLogCore.ts. Require brain_settings, brain_experiments, and brainLog.ts — if missing, mark Blocked and do not create those files.

Do: Modes bundle_preview (no eBay), bundle_confirm_discount, and bundle_undo_discount. Preview writes theme bundle_draft with decision_id + idempotent dedupe_key. Add bundle_draft to PulseItem["theme"] in brainPulseUtils.ts and THEME_LEVERS.bundle_draft = "bundle" in brainLogCore.ts. Confirm re-checks do-not-list (fail closed), settings fail-closed, cap, and one open experiment, then calls update_volume_discount or create_volume_discount and stores the previous percent on the act row. Undo writes that percent back and does not end a listing. Log a discount lever token that canonicalLever maps to bundle; experiment days only from windowFor('bundle') — do not hardcode 14 or 21. Do not call publish or withdraw.

Exit when: `node scripts/brain/15-bundles-engine-p6-selftest.mjs` exits 0; every refusal has a reason; phase 6 Done or Blocked with the missing path.
Do not: deploy; invoke the function; recreate settings/log modules.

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

Read: README + PHASES phase 8; js/shared/adminNav.js (wireBell); brain-safe-act request shapes.

Do: Add BELL_THEME_PAGES.bundle_draft (deep-link Justin can open). Theme bundle_draft shows the profit math and a Confirm button calling bundle modes. Discount rows get Undo (bundle_undo_discount only if phase 6 stored the previous percent; otherwise hide Undo). Create rows show "No automatic undo" and no End control. Do not change stock_sync or listing_draft confirm paths. Escape all text.

Exit when: node --check passes; phase 8 Done.
Do not: call eBay from the browser; edit brain-safe-act, brain-ebay-pulse, or brainPulseSensors.ts.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 — Runbook

```text
Do KK brain/bundles-engine phase 9.

Read: README + PHASES phase 9.

Do: Write RUNBOOK.md. Math bar, groups left alone, undo only for discount percents, create has no auto-undo, never end a listing, discount lever maps to canonicalLever bundle / windowFor('bundle'). Link it from the README.

Exit when: RUNBOOK.md is linked; phase 9 Done.
Do not: deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 — Apply and deploy (GATED)

```text
Do KK brain/bundles-engine phase 10. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover this phase.

Read: PHASES phase 10; the phase 3 migration; supabase/config.toml.

Do:
1. Re-check `[functions.*]` count (must not add a function).
2. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270202_brain_bundle_candidates.sql` (use the real phase-3 filename; never `supabase db push`).
3. If a table was touched, `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` — require `RLS_AUDIT_PASSED`.
4. `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` (never `functions download` in repo root).
5. Unauthenticated POST and forged unsigned `service_role` JWT against bundle_preview → 401; record in EVIDENCE.md.
Do not: publish a listing; change a discount; deploy brain-ebay-pulse.

Exit when: migration applied; function deployed; 401s recorded; phase 10 Done.
On hard failure: `mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 10 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 11 — Live smoke, one act (GATED)

```text
Do KK brain/bundles-engine phase 11. SOLO.
**Auto-run-gated:** off — wait for Justin's explicit go (standing go does NOT cover a live marketplace write).

Read: README + PHASES phase 11; brain-safe-act bundle_preview / bundle_confirm_discount / bundle_undo_discount / bundle_confirm_create shapes.

Do: Default smoke — Justin confirms one buy-2 percent change on one existing Beanies or Charms group. Run bundle_preview → bundle_confirm_discount → get_volume_discount read-back → bundle_undo_discount → second read-back. A new listing runs only if Justin names that SKU; EVIDENCE.md must say there is no undo. Prefer payload.is_test true on synthetic rows; do not DELETE brain_decisions. One target. Do not end a listing. Write EVIDENCE.md with act id(s).

Exit when: both directions verified on that one discount (or create evidence with no-undo note); phase 11 Done.
On hard failure: Blocked without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 12 — Indexes + plan close

```text
Do KK brain/bundles-engine phase 12. SOLO.

Read: README + PHASES + EVIDENCE.md + both plan indexes + docs/plans/roadmap.md.

Do: Confirm phases 1-11 are Done. Set Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README; Done (date) on docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Leave Auto-run-gated unchanged.

Exit when: those four say Done (date); phase 12 Done.
Do not: mark Done without the smoke; start another plan.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/15-bundles-engine -Phase 12 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
