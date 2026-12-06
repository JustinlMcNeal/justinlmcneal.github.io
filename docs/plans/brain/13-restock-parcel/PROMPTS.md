# KK Brain restock and parcel — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/restock-parcel phase N`.

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs; never apply migrations or deploy; never spend money; never commit or push to main; never print secrets. Phases 8 and 9 are gated. Workers do not run them.

## Phase 1 — Promote + findings

```text
Do KK brain/restock-parcel phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/roadmap.md; docs/plans/README.md; docs/plans/brain/README.md; js/admin/parcelImports/utils/parcelPlanMath.js; js/admin/ebayListings/profitPreview.js (label tiers only); supabase/migrations/20261115_parcel_plan_items.sql (parcel_planner_restock_suggestions); supabase/migrations/20260930_inventory_phase10ac_virtual_bundle_channel_qty.sql; supabase/migrations/20261116_brain_notifications.sql; supabase/functions/_shared/brainPulseUtils.ts (PulseItem theme union and buildNotificationRows); supabase/config.toml function count.

Do: Mark brain/13-restock-parcel Active on the plan README, both indexes, and the roadmap. In a README section "Phase 1 findings", record: the date column used to sum v_order_summary_plus.profit_cents; label-cost tiers; whether any season or backorder column exists (do not invent one); that line_items_raw.product_id is joined to products.code by the old function; that live virtual parents live in inventory_bundle_rules; whether supabase/functions/_shared/brainLog.ts and brain_sku_scores exist; the [functions.*] count. Read only.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: change code; apply SQL; call a marketplace or supplier.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 — Function-cap decision

```text
Do KK brain/restock-parcel phase 2.

Read: README Phase 1 findings + PHASES phase 2; docs/plans/brain/01-foundation/USAGE.md.

Do: Record in the README: no new edge function; restock is a sensor inside the existing pulse; verify_jwt stays false; auth stays in code; usage class is light; the 2026-12-05 function-count 402 means do not add a function to get past the cap.

Exit when: that decision is written; phase 2 is Done.
Do not: edit config.toml; deploy; add [functions.brain-restock].

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 — Days-of-cover SQL file

```text
Do KK brain/restock-parcel phase 3.

Read: README findings + PHASES phase 3; supabase/migrations/20261115_parcel_plan_items.sql; supabase/migrations/20261117_brain_act_log.sql for revoke and grant style; the get_channel_sync_available_qty function.

Do: Write ONE new migration. Create or replace public.brain_restock_cover() as SECURITY INVOKER. Return product id, code, sellable qty, units_30d, units_90d, days_of_cover, unit weight grams, last unit price CNY, sell price USD. Per-day rate is units_30d/30, or units_90d/90 when units_30d is 0. Sellable is the sum of get_channel_sync_available_qty for variants that are not live virtual parents. Exclude products.ebay_do_not_list = true. Also return one row or a second result the module can read for trailing 30-day sum of profit_cents (use the date column named in Phase 1 findings, not an unbounded latest-500 scan). Revoke from public and anon. Grant execute to authenticated and service_role. Do not alter parcel_planner_restock_suggestions.

Exit when: the migration file exists and the old function text is unchanged; phase 3 is Done.
Do not: apply the migration; drop a function; invent columns.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 — Proposal math module

```text
Do KK brain/restock-parcel phase 4.

Read: README decisions + PHASES phase 4; js/admin/parcelImports/utils/parcelPlanMath.js (fit and fallbacks only).

Do: Add supabase/functions/_shared/parcelProposal.ts with pure functions. charged grams = raw grams * volumeFactor (fallback 1.25). Shipping CNY = fixedCny + perKgCny * chargedKg (fallbacks 300 and 55). Hard cap: if physical or charged grams would exceed 8500, drop the lowest profit-per-charged-gram line and say why. Soft cap USD = min(500, 0.5 * last30dProfitUsd); if profit is missing or <= 0, return an empty proposal. Reserve about $50 of the cap as 2 to 4 empty trial slots (no product ids). Holiday windows from the README: themed share 25% when a window is open, using only the beanie codes listed there for Nov-Feb, otherwise empty themed slots. Fill remaining cap by expected profit per charged gram, skipping lines whose expected profit is <= 0. Expected profit uses the phase 1 label tiers plus FVF 13.25%, fixed fee $0.40, and ad 8% unless the caller passes other rates. No network, no database.

Exit when: deno check passes and a deno test shows (a) a line over 8500 g is refused and (b) negative profit yields an empty list; phase 4 is Done.
Do not: import the browser parcelPlanMath.js into Deno; call an API; edit the pulse index.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 — Pulse sensor and bell payload

```text
Do KK brain/restock-parcel phase 5. SOLO.

Read: README + PHASES phase 5; supabase/functions/_shared/brainPulseSensors.ts; supabase/functions/_shared/brainPulseUtils.ts; supabase/functions/_shared/parcelProposal.ts; the phase 3 migration. Use _shared/brainLog.ts only if it exists.

Do: Add theme "restock" to the PulseItem union. Copy proposal lines and a same-site Parcel Planner path into the notification payload inside buildNotificationRows. Add sensorRestockParcel and call it from runAllSensors. One action item, id restock-parcel, proposeOnly true, detail lists qty, landed, and expected profit. Never set theme stock_sync. If brain_sku_scores exists, use overall score only as a tie-break. Insert one decision through brainLog.ts: lever restock_parcel, status proposed, usage_class light, platform none. If brainLog.ts is absent, mark this phase Blocked on plan 05 and do not create that file.

Exit when: deno check passes on the touched files; README describes the payload keys; phase 5 is Done (or Blocked with the missing path named).
Do not: deploy; send email; edit brain-ebay-pulse/index.ts; edit adminNav.js; call eBay.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 — Parcel Planner read-only panel

```text
Do KK brain/restock-parcel phase 6.

Read: README payload notes + PHASES phase 6; js/admin/parcelImports/ui/parcelPlanner.js.

Do: Render the latest brain_notifications row with theme restock (admin select already allowed). Show each line's product, variant, qty, landed cost, and expected profit, plus weight, cash, trial slots, and themed slots. If the row is missing, show a quiet empty state. Keep the existing 90-day suggestion list. No button that places an order.

Exit when: node syntax check passes; phase 6 is Done.
Do not: edit pulse files or adminNav.js; call a supplier.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 — Runbook

```text
Do KK brain/restock-parcel phase 7.

Read: README + PHASES phase 7.

Do: Add RUNBOOK.md in this folder. Cover how to read the bell item, both caps, the empty-profit case, trial slots, and that Justin places the supplier order himself. Link it from the README.

Exit when: RUNBOOK.md exists and the README links it; phase 7 is Done.
Do not: change product code; deploy.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 — Apply SQL and deploy pulse (GATED: Auto, with Justin's go)

```text
Not dispatched to workers. Auto runs this with Justin's go: re-check the Supabase function count, apply the brain_restock_cover migration, deploy brain-ebay-pulse only, confirm an unauthenticated call fails closed. Do not add a function. Do not store a bell row yet. Do not call eBay or a supplier. Do not send email.
```

## Phase 9 — Live proposal evidence (GATED: Auto, with Justin's go)

```text
Not dispatched to workers. Auto runs this with Justin's go: one dry run, then one store. Write EVIDENCE.md with the bell id, weight, cash, trial reserve, decision id, and a note that no supplier or marketplace API was called. Stop after that one parcel proposal.
```

## Phase 10 — Indexes + plan close

```text
Do KK brain/restock-parcel phase 10. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-9 are Done. Set Status Done (date) on this README, both indexes, and the roadmap row.

Exit when: those four say Done (date); phase 10 is Done.
Do not: mark Done if phase 9 has no evidence; start another plan.
Stop.
```
