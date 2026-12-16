# KK Brain activity choices — runbook

**Plan:** [README](README.md) · [PHASES](PHASES.md) · [PROMPTS](PROMPTS.md) · base runbook [56 Activity](../56-brain-activity-log/RUNBOOK.md)
**Surface:** `pages/admin/brain.html#activity` (default Brain tab)
**Code:** `js/admin/brain/activity.js` (feed, filters, choice chrome, batch), `js/admin/brain/activityBucket.js` (pure buckets), `js/admin/brain/activityCopy.js` (copy + recast titles)
**Server:** `brain-safe-act` modes `choice_preview` / `choice_confirm` / `choice_deny` (`_shared/brainChoice.ts`, `brainChoiceCore.ts`), Pulse writers, `_shared/adsOosPause.ts`, plan 48 sale-sync worker
**Data:** `brain_choice_snoozes` (migration `supabase/migrations/20270250_brain_activity_choices.sql`). `v_brain_activity` is unchanged; buckets are computed in the client.

## Default feed

- Opens on the **last 7 days**, noise and `is_test` hidden, every other Brain row shown. Nothing else is hidden; filters do the narrowing.
- All plan 56 filters stay (Type, Department, Status, Source, SKU, Date, Noise, Test, Needs attention).
- One live row per issue: writers dedupe on `issue_key` (no date). A later day updates the same open row (time, title, detail, numbers) instead of adding a new one.

## The four new filters

| Filter | Shows | Buttons |
|---|---|---|
| Needs me | Real choices the Brain will not auto-apply | Approve / Deny (or Receive / Fix + Deny / Leave off) |
| Happened | Writes, approvals and denials, experiments, auto handoffs, status events | None |
| Blocked | Holds still missing a true input after autofill | Fix / Leave off |
| Notes | Hints, coupon / health / advisor leftovers that are not choices | None |

Needs me rows show on one line: why, before → after, expected profit change (when known), and undo (or "no automatic undo").

## Auto vs Approve

| Auto (shows as Happened, no Approve) | Needs Approve (Needs me) |
|---|---|
| Price / ads / Best Offer / site price optimize (plan 54) | Under-$2 fix, one row per weak SKU (price raise inside floor, or ads cut) |
| Listing text, photos | Season tilt (applies via plan 49 / 15 / 53 handlers) |
| Qty lower | Propose-end (Approve = accepted + end on eBay yourself; never auto-end) |
| Qty raise after receive, capped, never above sellable (plan 48 `sale_sync_raise` only) | Fillable parcel (Approve before any spend) |
| Multi-buy per eligible SKU | Unreceived parcel (Receive opens the receive path; Deny snoozes) |
| Site fire sale (skips frozen coins, do-not-list, active promos) | Advisor items, one row each (Approve runs an existing act or deep-links; gate raises never auto) |
| Listing / pack create once inputs are ready | |
| Revive handoff, quiet-listing routing | |
| Ads pause at 0 sellable qty, restore when stock returns | |
| Experiment occupancy rows (recast as experiment events) | |

Never auto: end listing, supplier switch, parcel spend, gate raise, do-not-list, frozen coins, backorder, customer email or push.

Quieted Pulse writers (no more daily suggestion bells): revive-quiet, fire-sale candidate, qty mismatch, shop-wide multi-buy rate, shop-wide under-$2, coupon counts. Historical rows stay.

## Hold autofill

Before a listing or pack hold shows under Blocked, the create cores fill conservative facts and log each guess on the decision:

- Specifics from product fields, variant options, then the most common value on our live listings in the same category.
- Weight from product / variant grams when > 0, else the **heavier** weight of similar live SKUs.
- Cost from parcel / cost records, else the **higher** landed cost of similar live SKUs.
- Similar SKUs = same `category_id`, live, not do-not-list, at least 2 peers; otherwise the hold stays.
- Price must still clear the plan 54 floor after any guess.
- Always refuse (not hold): do-not-list (e.g. KK-0005), IP, frozen coins, backorder, no real photo, 0 stock. Skip create when the listing is already active.
- Packs from a 3-variant single list as a variation pack or hold with that true reason.

Remaining true gaps: **Fix** opens the product field; **Leave off** dismisses and skips that SKU until inputs change or 14 days pass.

## Deny and snooze

- Deny runs `choice_deny`: dismisses the bell (decision → dismissed) and upserts `brain_choice_snoozes` with key `SKU|lever` (or the season / advisor item key) and `until = now + 14 days`.
- Writers skip proposing a snoozed key while `until` is in the future. After expiry the issue may return if the numbers still say so.
- Activity shows **Denied by Justin**. Older deploys without `choice_deny` fall back to the plain bell dismiss (no snooze).
- Before the migration is applied, snooze reads fail open (no snoozes).

## Batch

- Checkboxes on Needs me rows. The batch bar shows Approve all / Deny all.
- Batch is enabled only when every selected row shares one lever and one confirm family; a mixed selection disables it.
- Each row still goes through its normal path (preview, then confirm; or deny + snooze). The bar reports "N of M approved/denied".

## Daily check

- [ ] Open Activity, tap **Needs me**, Approve or Deny each row (batch same-lever rows).
- [ ] Tap **Blocked**, Fix or Leave off each hold.
- [ ] Glance at **Happened** for anything odd (ads paused at 0, qty raises, fire sales).

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Deny works but the same issue comes back next day | Snooze table not applied or `choice_deny` not deployed | Phase 5: apply `20270250` via `node scripts/supabase/brain-exec-sql.mjs`; deploy `brain-safe-act` |
| Needs me empty but bells open | Bell has no confirm step / theme not mapped | Check `brainChoice` mapping and `crewMobile.hasConfirmStep` |
| Experiment row says suggestion | Copy map miss | Fix `activityBucket.js` / `activityCopy.js`; run `node scripts/brain/63-activity-choices-selftest.mjs` |
| Ads stay paused after restock | Restore did not run | Check `restoreAdsAfterRestock` in the sale-sync worker log; restore the rate from the act undo |

## Rollback

1. **UI:** revert `js/admin/brain/activity.js`, `activityCopy.js`, `activityBucket.js` and `pages/admin/brain.html` to the commit before the plan 63 push; `node --check`; load desktop + 390px; scoped push (no force).
2. **Server:** redeploy the previous `brain-safe-act` / `brain-ebay-pulse` / sale-sync builds (`supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`). Writers fall back to the old proposal rows.
3. **Ads at 0:** each pause has an undo in `brain_act_log`; restore the stored prior rate there.
4. **Snoozes:** `DELETE FROM public.brain_choice_snoozes;` clears all; `DROP TABLE IF EXISTS public.brain_choice_snoozes;` only if needed. Both via `brain-exec-sql.mjs`. `v_brain_activity` was not changed.

## Do not

- Use `supabase db push` or force push.
- Add a second approval system, a third qty-raise writer, or a new Edge function.
- Auto-end listings, spend on parcels, or raise gates without Approve.
