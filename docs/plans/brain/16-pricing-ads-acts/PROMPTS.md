# KK Brain pricing and ads — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/pricing-ads-acts phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/16-pricing-ads-acts-pN-selftest.mjs`.

## Phase 1 — Promote + findings

```text
Do KK brain/pricing-ads-acts phase 1. SOLO.

Read: this README + PHASES phase 1; supabase/functions/ebay-manage-ads/index.ts (normalizeBidPct, get_listing_ad, set_listing_ad, remove_listing_ad); supabase/functions/ebay-manage-listing/index.ts action update_offer only; supabase/config.toml; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md. If plan 09's brain_settings migration exists, read the flag names. Do not create it.

Do: Mark brain/16-pricing-ads-acts Active. Write findings: bid clamp is min 2 max 100; 0% must use remove_listing_ad; get_listing_ad persists ad fields; update_offer has no preview flag; the real settings flag names, or "no auto flag" if plan 09 has none; the function count.

Exit when: findings are in the README; indexes Active; phase 1 Done.
Do not: call eBay; edit normalizeBidPct; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 — Function-cap decision

```text
Do KK brain/pricing-ads-acts phase 2.

Read: README findings + PHASES phase 2; docs/plans/brain/01-foundation/USAGE.md.

Do: Record extend brain-safe-act, no new function, no new cron, usage class light.

Exit when: the note is in the README; phase 2 Done.
Do not: edit config.toml; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 — Price and ad snapshot columns

```text
Do KK brain/pricing-ads-acts phase 3.

Read: README + PHASES phase 3; supabase/migrations/20261117_brain_act_log.sql.

Do: One migration. ADD COLUMN IF NOT EXISTS before_price_cents integer, after_price_cents integer, before_ad_pct numeric, after_ad_pct numeric on public.brain_act_log. Leave RLS, grants, and the status check alone. Do not alter brain_settings.

Exit when: the file exists; phase 3 Done.
Do not: apply it.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 — Floor math module

```text
Do KK brain/pricing-ads-acts phase 4.

Read: README + PHASES phase 4; docs/plans/brain/01-foundation/FISCAL.md; js/admin/ebayListings/profitPreview.js label tiers.

Do: Add supabase/functions/_shared/brainPriceFloor.ts. Pure function. profit = price * (1 - 0.1325 - ad) - 0.40 - label - landed. Return refused when profit is negative. The $2 bar is a warning flag. If the caller passes a bundle profit that already clears, do not force the single up to $2. No network and no scrape.

Exit when: `node scripts/brain/16-pricing-ads-acts-p4-selftest.mjs` exits 0; a node self-test covers the negative refusal and the bundle-context case; phase 4 Done.
Do not: call eBay; edit brain-safe-act.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 5 — Ads and offer draft module

```text
Do KK brain/pricing-ads-acts phase 5.

Read: README findings + PHASES phase 5; brainPriceFloor.ts.

Do: Add supabase/functions/_shared/brainAdsOfferDraft.ts. One lever: ebay_price, ebay_ad_rate, or ebay_best_offer. An ad proposal of 0 is { action: "remove_listing_ad" }, never bidPercentage 0. Best Offer auto-accept is on or above the floor. No eBay client.

Exit when: `node scripts/brain/16-pricing-ads-acts-p5-selftest.mjs` exits 0; phase 5 Done.
Do not: call get_listing_ad or update_offer; change normalizeBidPct.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 — Preview and confirm

```text
Do KK brain/pricing-ads-acts phase 6. SOLO.

Read: README + PHASES phase 6; supabase/functions/brain-safe-act/index.ts; brainPriceFloor.ts; brainAdsOfferDraft.ts. Use brain_settings and brainLog.ts only if they exist.

Do: Modes price_preview and price_confirm. Preview reads the stored ad rate only and does not call get_listing_ad or update_offer. It writes theme price_draft. Confirm recomputes the floor, refuses negative profit, refuses do-not-list, refuses when settings are unreadable or acts_enabled is not true, refuses when today's absolute price delta would exceed $25 or today's listing count would exceed 5, then calls set_listing_ad, remove_listing_ad, or update_offer for that one lever. Log the snapshot columns, a decision, and an experiment whose days come only from `windowFor` for that lever. If settings or brainLog.ts is missing, mark Blocked. Do not call withdraw or delete.

Exit when: `node scripts/brain/16-pricing-ads-acts-p6-selftest.mjs` exits 0; phase 6 Done or Blocked with the missing path.
Do not: deploy; invoke the function; end a listing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 — Undo

```text
Do KK brain/pricing-ads-acts phase 7. SOLO.

Read: README + PHASES phase 7; brain-safe-act/index.ts.

Do: Mode price_undo. Restore before_price_cents, the previous ad (set_listing_ad at the old percent, or remove_listing_ad if it was off), or the previous Best Offer terms. Refuse when the live value no longer equals the logged after value, when the SKU is do-not-list, or when settings fail closed. Workers must not invoke this mode.

Exit when: `node scripts/brain/16-pricing-ads-acts-p7-selftest.mjs` exits 0; phase 7 Done.
Do not: deploy; invoke the function; undo by ending the listing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 — Bounded auto, default off

```text
Do KK brain/pricing-ads-acts phase 8. SOLO.

Read: README findings (settings flag name) + PHASES phase 8; brain-safe-act/index.ts.

Do: Mode price_auto. Return refused unless at least 20 brain_act_log rows with lever ebay_price and status applied have no undo, and the plan 09 flag from phase 1 is true. If phase 1 found no flag, return auto_not_configured and do not add a column. Do not schedule anything. Do not include ads or Best Offer.

Exit when: `node scripts/brain/16-pricing-ads-acts-p8-selftest.mjs` exits 0; README says auto ships off; phase 8 Done.
Do not: turn a flag on; deploy; add a cron.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 — Bell confirm

```text
Do KK brain/pricing-ads-acts phase 9. SOLO.

Read: README + PHASES phase 9; js/shared/adminNav.js.

Do: Theme price_draft shows the floor and before/after, then Confirm change (price_preview, then price_confirm). Applied rows get Undo. Do not add an Auto button. Leave other themes' buttons as they are.

Exit when: node syntax check passes; phase 9 Done.
Do not: call eBay from the browser; write brain_settings from the page.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 — Runbook

```text
Do KK brain/pricing-ads-acts phase 10.

Read: README + PHASES phase 10.

Do: Write RUNBOOK.md. Floor, 0% means remove, confirm each change, auto off until 20 clean price acts and the settings flag, daily caps $25 and 5 listings, never end a listing. Link it from the README.

Exit when: RUNBOOK.md is linked; phase 10 Done.
Do not: deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 — Apply and deploy (GATED: Auto, with Justin's go)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Auto runs this with Justin's go: re-check the function count, apply the snapshot-column migration, deploy brain-safe-act only. Do not change a price, ad, or offer. Do not enable price_auto. Do not add a function.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 12 — Live smoke on one listing (GATED: Justin picks it)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Justin picks one listing and one lever (price, ad rate, or Best Offer). Auto runs preview, confirm, a live read-back, undo, and a second read-back. Write EVIDENCE.md with both act ids. Do not run price_auto. Do not touch a second listing. Do not end a listing.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 13 — Indexes + plan close

```text
Do KK brain/pricing-ads-acts phase 13. SOLO.

Read: README + PHASES + EVIDENCE.md + both plan indexes + docs/plans/roadmap.md.

Do: Confirm phases 1-12 are Done. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four say Done (date); phase 13 Done.
Do not: mark Done if the smoke or the undo was skipped; start another plan.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/16-pricing-ads-acts -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
