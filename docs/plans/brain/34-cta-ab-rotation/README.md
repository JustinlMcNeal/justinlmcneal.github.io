# KK Brain — CTA and insert experiments

**Goal:** Propose one packing-insert or QR offer change at a time, and measure scans and site coupon use, while Justin keeps printing the insert by hand.

**Done when:** A phone screen shows prints, scans, and coupon redemptions for the current 15% path; one proposed test (one lever, 28-day default) exists with a decision row; `labelPrint.js` and `imgs/packing-label.png` are unchanged; no promotion row was created by the Brain; the runbook tells Justin how to swap an insert himself. Every earlier PHASES row is Done.

**Status:** Done (2026-12-15)

**Auto-chain:** off
**Gated phases:** 5 (apply, deploy, read-only evidence, proposed test), 6 (runbook, scoped push + close)
**Auto-run-gated:** on

**Owner approval:** Justin approved full run 2026-12-15 (t207u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

**Trim:** Trimmed 2026-12-15 (t207u) from 14 to 6 phases (see PHASES.md). Older phase numbers below refer to the 14-phase draft.

**Batch order (t207u):** Waiting (after 36 Done). Plan 36 phase 6 releases this plan. UI mounts as a section in the existing Tools tab.

**Needs-you:** Any live customer-facing change (a new live coupon code, a printed insert, a site banner, a promotions or labelPrint.js change) is a needs-you step. This plan stays propose/prepare-only until Justin OKs it. Internal infra (views, propose modes, Tools section, deploys, scoped push) is covered by t207u.

Phase 10 pushes this plan's files to main. Preview must not print a label or insert a promotion.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`RUNBOOK.md`](RUNBOOK.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/MARKETING-CONTEXT.md`](../01-foundation/MARKETING-CONTEXT.md) · [`../17-site-pod/`](../17-site-pod/) · [`../07-learning-loop/`](../07-learning-loop/)

## Why

MARKETING-CONTEXT already prints a thank-you insert plus a tracked QR. Marketplace labels are `channel_cta` and open `coupon.html?promo=direct15` (`js/admin/lineItemsOrders/labelPrint.js`). KK-site labels are `review_cta` and open the review page. Prints, links, and scans are `cta_label_prints`, `cta_label_links`, and `cta_label_scans` (migrations `20260517_cta_label_prints.sql` and `20260517_b_cta_label_links_scans.sql`). The check constraint allows only `review_cta` and `channel_cta`. Site orders store `orders` `coupon_code_used` (`stripe-webhook`). `promotions.usage_count` is an aggregate (`20251221_create_promotions.sql`), and `type` may be `free-shipping`. The discount column is `promotions.value`. There is no scan-to-order foreign key.

## What the 2026-12-09 audit fixed

| Gap | Fix |
|---|---|
| Depends said "plans 17 and 07 Done" without requiring the log file at promote. | Hard-stop unless plans **17** and **07** Status start with `Done` and `_shared/brainLog.ts` exists. Do not recreate the log. |
| Locks told workers to add themes on `PulseItem` / `THEME_LEVERS` in `brainPulseUtils.ts`, and solo-locked files this plan does not edit. | No new theme. Do not edit `brainPulseUtils.ts`, `brainLogCore.ts`, `adminNav.js`, `brainPulseSensors.ts`, `brainSiteSensors.ts`, `brain-safe-act`, or `labelPrint.js`. Solo locks: `brain-ebay-pulse` and `pages/admin/brain.html`. |
| `cta_propose` could be read as a live offer change, including the 15% on `direct15`. | Propose-only. The only live propose is gated phase 12. It inserts one `proposed` test and one decision. It does not UPDATE `promotions` (`code`, `type`, or `value`) and does not edit print files. |
| CTA levers were "not windowFor tokens" without naming the null result. | `canonicalLever` of `offer`, `insert_copy`, `qr_placement`, and `cta_offer` is null, so `windowFor` is null. The 28 days live only on `brain_cta_tests.window_days`. Do not copy plan 07's price window. Do not insert `brain_experiments`. |
| Gated prompts said "Auto runs…" and named no CLI. Close used `-Chain`. | Phase 10 applies the three `20270221` files, deploys pulse, runs `--unauth-check`, then pushes only the named paths. Phase 11 is read-only. Phase 12 calls `cta_propose` once and re-reads `direct15`. Close marks Done without `-Chain`. |
| Smojo slug was `complete plan brain/cta-ab-rotation`. | `"complete plan 34-cta-ab-rotation"`. |
| Prefix `20270221` was only a reservation. | Free on 2026-12-09: no `supabase/migrations/20270221*` file. Neighbors: plan 33 `20270220`, plan 35 `20270222`. |
| Gated work includes a push to main. | **Auto-run-gated** stays off. Standing go does not cover that push. |

## Not this plan

- Editing `labelPrint.js`, `packingLabelPrint.js`, or `imgs/packing-label.png`.
- Creating or editing a `promotions` row, including a free-shipping code or the `value` on `direct15` (the live 15% offer).
- Adding a third `label_type`. Offer identity stays in the experiment row, not in a new check value.
- SMS, email, or a push send. The phone path is the admin bell and the Brain tab.
- Per-SKU experiments inside `brain_experiments`. Plan 07's unique open row is per SKU. A shop-wide insert test does not use a fake SKU.
- Social creative (plan 22).

## Decisions / Locked

| Topic | Decision |
|---|---|
| Depends | Plans **17** and **07** Status start with `Done`, and `_shared/brainLog.ts` exists. Phase 1 stops and leaves Not started otherwise. Do not recreate the log. |
| Who prints | Justin. The Brain proposes the week, the lever, and the words. It measures after he says he switched. Ungated phases do not call `cta_propose`. |
| One lever | `offer`, `insert_copy`, or `qr_placement`. One open row in `brain_cta_tests`. A second open row is refused. |
| Offers named | Control stays today's `direct15` (15% off, `promotions.value`). Challengers he may print later: free-shipping, or the review-unlock path the KK label already uses. Those names are text on the test row. `cta_propose` does not INSERT or UPDATE `promotions`. |
| Window | `canonicalLever` of these levers and of `cta_offer` is null, so `windowFor` is null. Default 28 days is only `brain_cta_tests.window_days`, because volume is low. Do not copy plan 07's price window. Clock starts when he marks the test `active`, not when it is proposed. |
| Attribution | Cohort, written in `ATTRIBUTION.md`. Scans by `label_type` and week are a leading count. Purchases are `coupon_code_used` in the same window. A scan token is not joined to a later checkout. `channel_cta` means `direct15` until he records a different code on the test row. |
| Outcome | `keep`, `revert`, or `inconclusive`, copied from plan 07's words. Revert means "go back to direct15 on the next print", which he does by hand. No auto-revert and no act-log undo, because nothing was written to a marketplace. |
| Host | `mode:"cta_propose"` and `mode:"cta_close"` on `brain-ebay-pulse`, both before `runAllSensors`. Admin JWT. No HTTP. Light (counts and rules). Propose-only until gated phase 12. |
| Decision log | Lever `cta_offer`. `usage_class` light. Sku text `shop`. Platform `site`. |
| Phone | The proposal and the counts use large targets on `js/admin/brain/cta.js`. |
| Plan 17 | Its site CTA sensor may already propose a rotation. This plan does not edit `brainSiteSensors.ts`. |

## Constraints

- Do not alter the `label_type` check. Existing metadata jsonb may be read. Do not require a new key on old rows.
- `direct15` live status was unknown in MARKETING-CONTEXT. Phase 1 records whether a `promotions` row with `code = direct15` exists in the repo seed. It does not query live until phase 11.
- Workers never call `create-cta-label-link`, `cta-label-redirect`, `track-cta-label-print`, or `send-review-request`.
- No new edge function.
- Mounting the tab edits `pages/admin/brain.html` (plan 10). That phase is solo. The push is phase 10.
- Kill switch: a proposal is not a marketplace write and does not write `acts_enabled`. Still log it. Do not block the proposal when `acts_enabled` is false. Do not update `promotions.value`.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| How long is a test? | 28 days. |
| Which lever first? | `offer`, control `direct15`, challenger named free-shipping as a proposal only. |
| Test QR placement before the offer? | No. Placement is harder to see in `coupon_code_used`. |
| Change the packing-insert art in this plan? | No. You swap the paper. The Brain records the date. |

## Shared files

Touches `supabase/functions/brain-ebay-pulse/index.ts` and `pages/admin/brain.html`. Adds `supabase/functions/_shared/brainCtaProposal.ts` and `js/admin/brain/cta.js`. Does not touch `brainPulseUtils.ts`, `brainLogCore.ts`, `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brainSiteSensors.ts`, `labelPrint.js`, `imgs/packing-label.png`, `brain-safe-act`, `amazonAuthUtils.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   any 3 of phases 3, 4, 5, 6 after phase 2 (different files)
NOT:  phase 7 or 9 beside anything
```

Up to 3 chats.

## Execution locks

- Promote sets Status Active and **Auto-chain:** off. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/34-cta-ab-rotation-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`, lever `cta_offer`. Do not transition it in the propose path. Do not DELETE `brain_decisions`. Do not insert `brain_experiments`.
- This plan adds no notification theme. Do not edit `PulseItem`, `THEME_LEVERS`, or `BELL_THEME_PAGES`.
- The phase 12 row sets `is_test` true and status `proposed`. It is not marked `active`. Score and profit queries skip test rows.
- Fail closed unless `ebay_do_not_list === false` stays the act plans' rule. This plan never auto-ends a listing and never calls a marketplace.
- Solo locks for this plan: `brain-ebay-pulse/index.ts` and `pages/admin/brain.html`. Do not edit `brain-safe-act`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `brainSiteSensors.ts`, `amazonAuthUtils.ts`, `js/shared/adminNav.js`, `labelPrint.js`, or `imgs/packing-label.png`. Keep modes `preview`, `send`, and `store`. Branch `cta_propose` and `cta_close` before `runAllSensors`.
- A propose that fails validation writes zero rows.
- Reserved migration prefix `20270221`. Files: `20270221_v_brain_cta_weekly.sql`, `20270221b_v_brain_cta_purchases.sql`, `20270221c_brain_cta_tests.sql`. Phase 1 confirms no file and no other plan already uses `20270221`. Do not take plan 33's `20270220` or plan 35's `20270222`. Views set `security_invoker = true`, revoke anon and public, and grant authenticated SELECT.
- `canonicalLever("offer")`, `canonicalLever("insert_copy")`, `canonicalLever("qr_placement")`, and `canonicalLever("cta_offer")` are null, so `windowFor` is null. `WINDOW_DAYS = 28` is only the `brain_cta_tests.window_days` default. Do not copy plan 07's price window.
- `cta_propose` inserts one `brain_cta_tests` row and one decision, and zero `promotions` rows. It does not change `promotions.value` on `direct15` (the 15% offer). It does not change `labelPrint.js` or `imgs/packing-label.png`. Ungated phases do not invoke it.

## How to execute

1. Wait until plans **17** and **07** Status start with `Done` and `_shared/brainLog.ts` exists. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 34-cta-ab-rotation"`. Smojo verifies 17+07 are `Done` and no conflicting `brain-ebay-pulse` or `brain.html` plan is `Active`, sets `**Status:** Done (2026-12-15)` and `**Auto-chain:** off` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/34-cta-ab-rotation phase N` (one phase per chat).
4. **Auto-run-gated:** off. Smojo stops at gated phases 10–12 for Justin's go in that chat (standing go does not cover a push to main). After the go, run the local CLI in the PROMPTS block. Never `supabase db push`. Do not change the 15% on `direct15`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. The close mark-phase call has no `-Chain`.

## Phase 1 findings

Recorded 2026-12-15, read-only (repo files only; no live query).

- Depends: plans 17 (Done 2026-12-09), 07 (Done 2026-12-07), 45 (Done 2026-12-14) are Done; `_shared/brainLog.ts` exists. Plans 26 and 36 also Done.
- `label_type` CHECK allows only `review_cta`, `channel_cta` on `cta_label_prints` and `cta_label_links` (`20260517_cta_label_prints.sql`, `20260517_b_cta_label_links_scans.sql`). `cta_label_scans.label_type` is nullable, denormalized, indexed.
- `orders.coupon_code_used` comes from `stripe-webhook` (`kk_coupon_code` metadata); `THANKS-` codes skip the promotions usage bump. Amazon sync writes null.
- `direct15`: no `promotions` seed row in the repo. It lives only in `labelPrint.js` (QR link), `workspaceLabels.js` (`DIRECT15`), and `brainSiteSensors.ts` (flags it when missing, never creates it). Live status checked in phase 5.
- `promotions`: `type` in percentage / fixed / bogo / free-shipping; discount is `value`; `usage_count` aggregate.
- Plan 45 framework to reuse: `brain_experiments` and `v_brain_experiments_history` (`20261220_brain_experiments.sql`), `v_brain_experiments_active` (redefined in `20270230_brain_experiment_review.sql`). This plan reads, never inserts, `brain_experiments`.
- Plan 26 views available: `v_brain_traffic_summary` (`20270229`), `v_brain_sku_*` / `v_brain_listing_health` (`20270241`). None cover CTA; phase 2 adds its own views.
- Prefix `20270221`: no migration file uses it; only plan 35's README names it as plan 34's reservation.
- No existing `cta_offer` / `insert_copy` / `qr_placement` lever in `supabase/functions`.
- Attribution contract: [ATTRIBUTION.md](ATTRIBUTION.md).

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#34-cta-ab-rotation](../INSPIRATION.md#34-cta-ab-rotation). Sources: [../inspiration/](../inspiration/).
