# KK Brain — CTA and insert experiments

**Goal:** Propose one packing-insert or QR offer change at a time, and measure scans and site coupon use, while Justin keeps printing the insert by hand.

**Done when:** A phone screen shows prints, scans, and coupon redemptions for the current 15% path; one proposed test (one lever, 28-day default) exists with a decision row; `labelPrint.js` and `imgs/packing-label.png` are unchanged; no promotion row was created by the Brain; the runbook tells Justin how to swap an insert himself. Every earlier PHASES row is Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 10, 11, 12
**Auto-run-gated:** off

Phase 10 pushes this plan's files to main. Preview must not print a label or insert a promotion.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/MARKETING-CONTEXT.md`](../01-foundation/MARKETING-CONTEXT.md) · [`../17-site-pod/`](../17-site-pod/) · [`../07-learning-loop/`](../07-learning-loop/)

## Why

MARKETING-CONTEXT already prints a thank-you insert plus a tracked QR. Marketplace labels are `channel_cta` and open `coupon.html?promo=direct15` (`js/admin/lineItemsOrders/labelPrint.js`). KK-site labels are `review_cta` and open the review page. Prints, links, and scans are `cta_label_prints`, `cta_label_links`, and `cta_label_scans` (migrations `20260517_cta_label_prints.sql` and `20260517_b_cta_label_links_scans.sql`). The check constraint allows only `review_cta` and `channel_cta`. Site orders store `orders` `coupon_code_used` (`stripe-webhook`). `promotions.usage_count` is an aggregate (`20251221_create_promotions.sql`), and `type` may be `free-shipping`. There is no scan-to-order foreign key.

## Not this plan

- Editing `labelPrint.js`, `packingLabelPrint.js`, or `imgs/packing-label.png`.
- Creating or editing a `promotions` row, including a free-shipping code.
- Adding a third `label_type`. Offer identity stays in the experiment row, not in a new check value.
- SMS, email, or a push send. The phone path is the admin bell and the Brain tab.
- Per-SKU experiments inside `brain_experiments`. Plan 07's unique open row is per SKU. A shop-wide insert test does not use a fake SKU.
- Social creative (plan 22).

## Decisions / Locked

| Topic | Decision |
|---|---|
| Depends | Plans 17 and 07 Done before promote. |
| Who prints | Justin. The Brain proposes the week, the lever, and the words. It measures after he says he switched. |
| One lever | `offer`, `insert_copy`, or `qr_placement`. One open row in `brain_cta_tests`. A second open row is refused. |
| Offers named | Control is today's `direct15` (15% off). Challengers he may print later: free-shipping, or the review-unlock path the KK label already uses. The Brain does not create those codes. |
| Window | Default 28 days in one CTA constant because volume is low. These levers are not plan 07 `windowFor` tokens. Clock starts when he marks the test `active`, not when it is proposed. |
| Attribution | Cohort, written in `ATTRIBUTION.md`. Scans by `label_type` and week are a leading count. Purchases are `coupon_code_used` in the same window. A scan token is not joined to a later checkout. `channel_cta` means `direct15` until he records a different code on the test row. |
| Outcome | `keep`, `revert`, or `inconclusive`, copied from plan 07's words. Revert means "go back to direct15 on the next print", which he does by hand. No auto-revert and no act-log undo, because nothing was written to a marketplace. |
| Host | `mode:"cta_propose"` and `mode:"cta_close"` on `brain-ebay-pulse`. Admin JWT. No HTTP. Light (counts and rules). |
| Decision log | Lever `cta_offer`. `usage_class` light. Sku text `shop`. Platform `site`. |
| Phone | The proposal and the counts use large targets on `js/admin/brain/cta.js`. |
| Plan 17 | Its site CTA sensor may already propose a rotation. This plan does not edit `brainSiteSensors.ts`. |

## Constraints

- Do not alter the `label_type` check. Existing metadata jsonb may be read. Do not require a new key on old rows.
- `direct15` live status was unknown in MARKETING-CONTEXT. Phase 1 records whether a `promotions` row with `code = direct15` exists in the repo seed. It does not query live until phase 11.
- Workers never call `create-cta-label-link`, `cta-label-redirect`, `track-cta-label-print`, or `send-review-request`.
- No new edge function.
- Mounting the tab edits `pages/admin/brain.html` (plan 10). That phase is solo. The push is phase 10.
- Kill switch: a proposal is not a marketplace write. Still log it. Do not block the proposal when `acts_enabled` is false. Do block nothing else.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| How long is a test? | 28 days. |
| Which lever first? | `offer`, control `direct15`, challenger named free-shipping as a proposal only. |
| Test QR placement before the offer? | No. Placement is harder to see in `coupon_code_used`. |
| Change the packing-insert art in this plan? | No. You swap the paper. The Brain records the date. |

## Shared files

Touches `supabase/functions/brain-ebay-pulse/index.ts` and `pages/admin/brain.html`. Adds `supabase/functions/_shared/brainCtaProposal.ts` and `js/admin/brain/cta.js`. Does not touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brainSiteSensors.ts`, `labelPrint.js`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   any 3 of phases 3, 4, 5, 6 after phase 2 (different files)
NOT:  phase 7 or 9 beside anything
```

Up to 3 chats.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/34-cta-ab-rotation-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270221`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- CTA levers (`offer`, `insert_copy`, `qr_placement`) are not `windowFor` tokens. One constant `WINDOW_DAYS = 28` lives in the CTA module and the column default. Do not also write plan 07's price window.
- `cta_propose` inserts one `brain_cta_tests` row and one decision, and zero `promotions` rows. It does not change `labelPrint.js` or `imgs/packing-label.png`.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/cta-ab-rotation`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#34-cta-ab-rotation](../INSPIRATION.md#34-cta-ab-rotation). Sources: [../inspiration/](../inspiration/).
