# KK Brain — CTA and insert experiments

**Goal:** Propose one packing-insert or QR offer change at a time, and measure scans and site coupon use, while Justin keeps printing the insert by hand.

**Done when:** A phone screen shows prints, scans, and coupon redemptions for the current 15% path; one proposed test (one lever, 28-day default) exists with a decision row; `labelPrint.js` and `imgs/packing-label.png` are unchanged; no promotion row was created by the Brain; the runbook tells Justin how to swap an insert himself. Every earlier PHASES row is Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 10, 11, 12

Gated phases apply SQL, deploy `brain-ebay-pulse`, push the admin tab, and read live counts. Auto runs them with Justin's go. Workers write files only. No phase prints a label or sends SMS.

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
| Window | Default 28 days because volume is low. Longer than plan 07's 14-21 day price window. Clock starts when he marks the test `active`, not when it is proposed. |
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

## How to execute

1. Promote only after plans 17 and 07 are Done.
2. `Do KK brain/cta-ab-rotation phase N`.
3. Workers write files only. Phases 10, 11, and 12 are Auto with owner go.
4. Close updates this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row.
