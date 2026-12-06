# KK Brain — site pod

**Goal:** Feed KK storefront profit, coupons, reviews, and CTA scans into Pulse, and let Justin approve site-only fire sales and site-only backorder flags without those SKUs reaching eBay or Amazon.

**Done when:** Site themes show in the daily Pulse build; one approved fire sale creates a site `promotions` row and undo deactivates it; a `site_only_backorder` flag blocks marketplace relist and qty raises; CTA rotation stays a proposal; `docs/ops/brain-site-pod.md` is linked.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 9, 10

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · endgame [`../ENDGAME.md`](../ENDGAME.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · marketing [`../01-foundation/MARKETING-CONTEXT.md`](../01-foundation/MARKETING-CONTEXT.md) · profit SOT [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · fiscal [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md)

## Why

The site is the highest-margin channel and the place backorder is allowed. eBay Pulse already runs from `brain-ebay-pulse` and `_shared/brainPulseSensors.ts`. This plan adds site sensors and two approve-then-act paths. It does not add an edge function: the project already hit the 100-function cap (`02-ebay-pulse` and `04-safe-acts` evidence).

## Not this plan

- SMS sends (`send-sms`, `sms-*`). SMS stays deprioritized (FISCAL).
- Social creative, Higgsfield, or posting (plan 22, ~$200 gate).
- eBay markdown, ads, or ending listings (end-listing stays human; eBay markdown is plan 16).
- Amazon enablement (plan 21).
- Changing the 15% offer percent or reprinting `imgs/packing-label.png`.
- Ordering a parcel (plan 13 proposes; nothing here purchases).

## Decisions / Locked

| Topic | Decision |
|---|---|
| Profit | Orders-page profit is the only profit figure. Site slice = `v_order_summary_plus.profit_cents` where `stripe_checkout_session_id` does not start with `ebay_api_` or `amazon_` (same split as `js/admin/lineItemsOrders/api.js`). `analytics_daily` channel `website` is units and revenue context, not a second profit SOT. |
| Pod shape | Policy pack plus actuators. Do not clone a site department (ORG). |
| Backorder | Intentional hack-order is site only (CHANNELS). Ordinary OOS still uses plan 04 lower-only qty. |
| Backorder wait | **Locked 4-6 weeks (owner, 2026-12-06).** Under-promise: ~7 days door time plus a consolidated parcel. Storefront copy moves from 3-4 to 4-6 weeks in phase 8 and goes live in phase 9. |
| Do-not-list | Never acted onto eBay. Site sale of those SKUs is allowed (coins already sell on the site). |
| Fire sale | Propose, then Justin confirms. Site `promotions` row only. Soft bar ~$2 profit per sale after the discount, with bundle context. |
| CTA | 15% via `direct15` (marketplace) and review unlock (KK orders). Rotation is copy and packing-insert notes, propose-only. |
| Writes | Decision log (plan 05) and kill switch plus caps (plan 09). Unreadable settings fail closed. |
| Cap | Redeploy `brain-ebay-pulse` and existing sync functions. Create zero functions. |
| Usage | Sensors and fire-sale confirms are light (rules, no model). |

## Constraints

- Confirmed surfaces to read, not rewrite: `share-coupon` and `coupon-upgrade` (`promotions`), `send-review-request` and `submit-review` (`reviews`, `review_requests`), `create-cta-label-link`, `cta-label-redirect`, `track-cta-label-print` (`cta_label_links`, `cta_label_scans`, `cta_label_prints`), `create-checkout-session`, `stripe-webhook` (source channel `kk`), `analytics-aggregate` (`analytics_daily`).
- No `site_only_backorder` column exists in repo migrations today. Phase 4 adds it. Do not invent a second flag name.
- Storefront copy in `js/shared/kkAvailableStock.js` says 3–4 weeks (`KK_BACKORDER_WEEKS`). CHANNELS and the owner lock the policy at 4–6 weeks, so phase 8 changes the copy.
- `promotions` (migration `20251221_create_promotions.sql`): `type` percentage, `scope_type` product, `scope_data` uuid array, `usage_count`. Later RLS hardening is in `20261104_security_phase4_policy_function_storage_hardening.sql`. The act uses the service role.
- Guard refuses relist and qty raises. It may still allow a lower toward 0 so plan 04 can zero an accidental live listing. It never ends a listing.
- `brain.html` does not exist yet. Plan 10 creates it. The Site panel phase waits until that file exists.
- Virtual bundle qty math (`virtualBundleChannelQty.ts`) stays untouched.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Fire-sale depth and length? | 20% off, 14 days, only when the site soft bar still clears. |
| Which SKUs are hack-order? | None until you flag them. Zero stock alone does not set `site_only_backorder`. |

## Shared files

Touches `supabase/functions/_shared/brainPulseUtils.ts`, `brainPulseSensors.ts`, `brain-ebay-pulse/index.ts`, `ebayRelistFromProduct.ts`, the eBay and Amazon qty push path next to the existing do-not-list checks, and `pages/admin/brain.html` (Site mount only). Does not touch `js/shared/adminNav.js`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phase 2 (new sensor file) with phase 4 (migration file)
NOT:  this plan beside any chat editing brain-ebay-pulse, brainPulseSensors.ts,
      brainPulseUtils.ts, or the qty/relist files. Plan 18 does not edit those.
```

## How to execute

1. Promote only after plans 06 and 10 are Done.
2. One phase per chat: `Do KK brain/site-pod phase N`.
3. Workers write files only. Phases 9 and 10 are Auto with owner go.
4. Close updates this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row.
