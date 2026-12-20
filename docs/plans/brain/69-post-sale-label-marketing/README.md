# KK Brain — post-sale labels and a simple marketing page

**Goal:** Find out why the post-sale QR label is not producing coupon sales, track every step of that funnel separately, show it on a small Marketing admin page, and run one offer or label test at a time that has passed a profit check.

**Done when:** The QR on a printed label has been scanned on a phone and lands on the intended offer; `FUNNEL-AUDIT.md` and `DIAGNOSIS.md` name the cause of low performance (technical, offer, design, placement, or volume); the coupon page logs page views and code claims with no PII; one funnel view shows prints → scans → page views → claims → phone opt-ins → purchases by week, label type, and offer; `pages/admin/marketing.html` shows that funnel plus read-only SMS counts; `OFFERS.md` shows the profit math for every offer considered; one test has been started through plan 34's `brain_cta_tests` and closed as keep, revert, or inconclusive; `REVIEWS-IMPORT.md` records a go/no-go on importing marketplace reviews; the ops runbook exists; every PHASES row is Done.

**Status:** Backlog (Not started) — drafted 2026-12-20 from the owner's brainstorm in `docs/tempPlan.md`; promote when Justin says marketing is relevant

**Auto-chain:** off

**Gated phases:** 14 (apply, deploy, push), 15 (technical fix to a live print or redirect), 17 (start a live offer or label test), 18 (close the test)

**Auto-run-gated:** off

Any live customer-facing change waits for Justin's go in that chat: a new coupon code, a printed label change, a coupon page change on `main`, a redirect change, or an SMS send. Standing go does not cover these.

**Depends:** Plans **34** (CTA A/B rotation) and **44** (traffic and impressions) Done — both are. Plan **59** (site marketing campaigns) is not required; this plan's Marketing page is the place plan 59 later mounts campaigns.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · CTA tests [`../34-cta-ab-rotation/`](../34-cta-ab-rotation/) ([`ATTRIBUTION.md`](../34-cta-ab-rotation/ATTRIBUTION.md), [`RUNBOOK.md`](../34-cta-ab-rotation/RUNBOOK.md), [`EVIDENCE.md`](../34-cta-ab-rotation/EVIDENCE.md)) · reviews [`../35-reviews-and-ugc/`](../35-reviews-and-ugc/) · campaigns + SMS consent [`../59-site-marketing-campaigns/`](../59-site-marketing-campaigns/) · profit floor [`../65-true-profit-floor/`](../65-true-profit-floor/) · QR doc [`../../../coupons/qrImplementation.md`](../../../coupons/qrImplementation.md) · policy [`../27-policy-guard/`](../27-policy-guard/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why (owner 2026-12-20)

Labels go in every box, but Justin sees almost no coupon sales from them. Plan 34's evidence (2026-12-15) recorded **0 prints and 0 scans in the prior 30 days** in `v_brain_cta_weekly`, and 0 coupon orders in `v_brain_cta_purchases`. That is either a real zero, a print-logging gap, or a broken scan path. Nobody has checked which.

Brainstorm items this plan covers: QR works end to end; scan / claim / purchase counts; where the funnel is visible today (order workspace scan history); cause of low performance; 15% vs 20% phone upgrade vs a fixed-dollar offer, with a profit check first; label design and placement; a simple Marketing admin page that starts with labels and adds SMS later; and whether marketplace reviews can be imported.

## What exists today (read 2026-12-20, repo only)

| Funnel step | Where it lives | Gap |
|---|---|---|
| Print | `cta_label_prints` (`label_type` `review_cta` or `channel_cta`), written by `track-cta-label-print` from `labelPrint.js` / `ctaPrintFlow.js` | Plan 34 saw 0 prints in 30 days; unknown if printing skips the log |
| Link | `cta_label_links` (token per print), `create-cta-label-link` | — |
| Scan | `cta_label_scans`, written by `cta-label-redirect` | Visible per order in the order workspace (`js/admin/lineItemsOrders/api.js` ~202); no shop-wide page outside the Brain Tools CTA section (`js/admin/brain/cta.js`) |
| Page view | `pages/coupon.html` + `js/coupon/index.js` | **Not logged** |
| Claim (code shown / copied) | `js/coupon/index.js` | **Not logged** |
| Phone opt-in (upgrade) | `coupon-upgrade` edge function → `coupon_upgrades`, `promotions.coupon_upgrade_value` (the 20% path) | Has phone (PII); count only |
| Purchase | `orders.coupon_code_used` via `stripe-webhook` | Cohort only; no scan-to-order key |

Offer today: `channel_cta` labels open `coupon.html?promo=direct15` (15% off). Upgrade codes use prefix `VIP`.

## Not this plan

- Building a marketplace review importer. This plan researches it and records go/no-go. A go becomes its own plan.
- Social media, email marketing, ad spend, or influencer work (plan 22 and later).
- Campaign records, fire sales, or banners (plan 59 / plan 58).
- Sending any SMS or email. The SMS section is read-only counts. Consent fixes stay in plan 59.
- Paying for or rewarding marketplace reviews or feedback (eBay and Amazon policy; plan 27).
- Joining a scan to a specific order through checkout metadata. Purchases stay cohort-level per plan 34's `ATTRIBUTION.md`.
- A new `label_type` value or a change to the `label_type` check.
- More than one open test at a time.

## Locked decisions

| Topic | Decision | Date |
|---|---|---|
| Test engine | Reuse plan 34: `brain_cta_tests`, `cta_propose`, `cta_close`, one open row, keep / revert / inconclusive. No second test table. | 2026-12-20 |
| Attribution | Prints, scans, page views, claims, and opt-ins are counted per step. Purchases are `coupon_code_used` in the same window (cohort), case-insensitive, excluding `THANKS-` codes. | 2026-12-20 |
| Scan → claim link | `cta-label-redirect` may append the scan token to the coupon URL so page events carry it. This links scan to claim, not to an order. | 2026-12-20 |
| Page events | New table `coupon_page_events` (event `view` or `claim`, promo code, optional scan token, created_at). No IP, phone, email, or user agent. Anon INSERT only through a check-constrained policy; no anon SELECT. | 2026-12-20 |
| Offer gate | No offer is tested unless `OFFERS.md` shows it keeps at least plan 65's $2 floor per order at the average coupon order basket. | 2026-12-20 |
| Offers considered | 15% (`direct15`, control), 20% phone upgrade (existing `coupon_upgrade_value`), fixed $3 off, $3 off with $5 phone upgrade, free shipping (plan 34's named challenger). | 2026-12-20 |
| One lever | Each test changes one of `offer`, `insert_copy`, or `qr_placement`. | 2026-12-20 |
| Minimum volume | A test is not closed as keep or revert under 30 prints in its window; it closes `inconclusive` or extends once. | 2026-12-20 |
| Who prints | Justin. The Brain and this plan never print, never edit `imgs/packing-label.png` without his go, and never create a live coupon code. | 2026-12-20 |
| Marketing page | New `pages/admin/marketing.html`, sections: Labels (funnel) and SMS (read-only counts). Social and email are later, not stubs. | 2026-12-20 |
| PII | Views and the Marketing page show counts only. `coupon_upgrades.phone` and `customer_contacts` phones are never selected into a view. | 2026-12-20 |
| Migration prefix | `20270255` (plan 68 claimed `20270254`). Phase 1 confirms it is free. | 2026-12-20 |
| Parallel | Up to 3 chats when PHASES allows; `solo` never shares. | 2026-12-20 |

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Which test first: offer, copy, or placement? | Whatever `DIAGNOSIS.md` names. If the cause is unclear, test copy and placement before discounting deeper. |
| Raise the phone upgrade above 20%? | No. |
| Test window? | 28 days (plan 34 default), minimum 30 prints. |
| Show review imports on product pages if allowed? | Decide after `REVIEWS-IMPORT.md`. |

## Shared files

Adds `supabase/migrations/20270255_coupon_page_events.sql`, `20270255b_v_marketing_label_funnel.sql`, `pages/admin/marketing.html`, `js/admin/marketing/*.js`, `docs/ops/marketing-labels.md`, and this folder's research docs. Edits `js/coupon/index.js` (events), `supabase/functions/cta-label-redirect/index.ts` (append token), and the admin nav file phase 1 identifies (one link). Phase 15 may edit `labelPrint.js`, `ctaPrintFlow.js`, or `track-cta-label-print` only if `DIAGNOSIS.md` names a technical fault there.

Does not edit `brain-ebay-pulse`, `brainCtaProposal.ts`, `stripe-webhook`, `coupon-upgrade`, `send-sms`, `brainLogCore.ts`, or `promotions` rows.

## Parallel chats

```text
OK:   any 3 of phases 3, 4, 5 after phase 2
OK:   phases 8 and 9 together after 7 (different files)
NOT:  phase 12 (admin nav) or 14 (apply/deploy/push) beside anything
NOT:  phases 10 and 11 together (same marketing.html)
```

See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## Execution locks

- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit on `coupon_page_events` must print `RLS_AUDIT_PASSED`. Views set `security_invoker = true`, revoke anon and public, grant authenticated SELECT.
- Deploy is `supabase functions deploy cta-label-redirect --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Proof is Node 24: `node scripts/brain/69-post-sale-label-marketing-pN-selftest.mjs`. No `node:` import under `supabase/functions/`.
- Test rows written during smoke set `is_test` true.
- Never print phone numbers, `.env`, or `bots.json`.

## How to execute

1. Wait for Justin to say marketing is relevant. Leave **Auto-chain:** off.
2. Promote with phase 1: Status Active on this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.
3. Chat slug: `Do KK brain/post-sale-label-marketing phase N` (one phase per chat, up to three when Parallel allows).
4. Gated phases 14, 15, 17, 18 stop for Justin's go in that chat.
5. Close (phase 20) sets Done (date) here and on all three indexes. No `-Chain`.

## Phase 1 findings

Empty until promote.
