# KK Brain — crew bots and mobile

**Goal:** Make KK Crew a real routing layer under Smojo: one department set, standing orders, a scoreboard, and phone-first approvals Justin can do one-handed, including an away mode that pauses heavy work.

**Done when:** TEMPLATE-DECISION.md and STANDING-ORDERS.md cover Pulse/Analytics, Listings, Merch/Pricing, Inventory/Parcel, Marketing, Support, and Advisor; ROUTING.md names the brain mode or plan for each request type; the Brain page shows a department scoreboard and a "what needs me" list that works at 390px; a push action opens the confirm screen and does not act by itself; away mode refuses a heavy or money act and still allows a light confirm; EVIDENCE.md records that phone pass; no new edge function and no new Grok bot was created unless Justin named one.

**Status:** Active

**Auto-chain:** on

**Gated phases:** 12, 13

**Auto-run-gated:** off

Phase 12 applies SQL, deploys `brain-safe-act`, and pushes admin JS and `sw.js` to `main`. Phase 13 is the phone pass, including one away-mode toggle that is restored off. Standing go does not cover a push to `main`, a customer push, a marketplace write, spend, or customer email. **Auto-run-gated** stays off.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · org [`../01-foundation/ORG.md`](../01-foundation/ORG.md) · architecture [`../01-foundation/ARCHITECTURE.md`](../01-foundation/ARCHITECTURE.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · standing [`../01b-dispatch-bridge/SMOJO-STANDING.md`](../01b-dispatch-bridge/SMOJO-STANDING.md) · dispatch [`../../../scripts/kk-crew-dispatch/README.md`](../../../scripts/kk-crew-dispatch/README.md)

## Why

ORG.md already locks one shared department set and Smojo as CEO. The work still lives in functions, the dispatch bridge, and admin pages with no routing table and no phone pass. Justin operates from his phone. Approvals that need a hover or a desktop-only control are not done.

## What the 2026-12-09 audit fixed

| Gap | Fix |
|---|---|
| How to execute said `complete plan brain/crew-bots-and-mobile` and treated promote as a soft "once Depends are Done." | Hard-stop unless plans **10**, **11**, and **18** Status start with `Done`. Slug is `"complete plan 38-crew-bots-and-mobile"`. |
| Execution locks told workers to add themes on `brainPulseUtils.ts` and solo-locked pulse, sensors, and `amazonAuthUtils.ts`. This plan adds no theme. | No new theme. Do not edit `PulseItem` or `brainLogCore` `THEME_LEVERS`. Solo locks are `brain.html`, `adminNav.js`, `sw.js`, `brain-safe-act`, and `brainGovernor.ts`. |
| Gated prompts said "Auto runs…" and pasted Pulse, Cron, and rollback CLI this plan does not use. Close used `-Chain`. | Owner-go CLI: apply `20270225` and `20270225b`, deploy `brain-safe-act`, then push only the named admin files. Phone evidence restores `away_mode`. Close marks Done without `-Chain`. |
| Phase 12 pushes admin JS to `main`. Flipping standing go would cover that push. | **Auto-run-gated** stays off. Standing go does not cover marketplace writes, spend, customer email or push, or push to `main`. Same rule as `01b-dispatch-bridge/SMOJO-STANDING.md`. |
| Prefix `20270225` was only a reservation. | Free on 2026-12-09: no `supabase/migrations/20270225*` file and no other plan README reserves it. Neighbors: plan 37 `20270224`, plan 39 `20270226`. |

## Not this plan

- New marketplace acts, price logic, or listing copy (plans 14, 16, 30).
- A second org chart per channel. Pods stay policy packs plus actuators (CHANNELS.md, plan 27).
- Creating seven Grok bots in this plan. The default is Smojo only, following the standing orders.
- A new edge function, a new cron, or a new scheduler. Plan 18's weekly Advisor stays a Smojo dispatch task.
- Rewriting `send-push-notification` auth (plan 11). This plan only changes what the click opens.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **10**, **11**, and **18** Status start with `Done`. `pages/admin/brain.html`, `scripts/kk-crew-dispatch/next.ps1`, and `_shared/brainGovernor.ts` exist, and `brain_settings` exists. Phase 1 stops otherwise. Do not create the governor or the settings table. |
| Departments | The seven in ORG.md. Not eBay-Listings plus Amazon-Listings. |
| Templates | Check premade Grok Bot / Agent SDK templates before scratch. The repo has no template catalog. Phase 2 records "not in repo" per department and does not invent template names. |
| Bots | Smojo remains the only bot until Justin names a template. Workers never call the Grok bot API. |
| Routing | Smojo routes. Examples: qty lower -> Inventory + `brain-safe-act`; title -> Listings + plan 14; parcel -> Inventory + plan 13 theme `restock`; price/ads -> Merch + plan 16; buyer reply -> Support + plan 12; cash question -> plan 37; weekly digest -> Advisor dispatch task. |
| Standing orders | Each department: may read, may propose, may act, never. Never includes end-listing, do-not-list, backorder on marketplaces, spend, and gate raises. |
| Scoreboard | View `v_brain_dept_scoreboard` counts `brain_decisions` by the lever map in ROUTING.md (proposed, approved, acted, reverted, inconclusive, dismissed, failed, expired), excluding `is_test` rows. `dismissed` comes from the decision log (plan 05 triggers). |
| Phone | Touch targets big enough for a thumb. "What needs me" is a short list of open action bell rows. Confirm still uses the existing preview-then-confirm path. |
| Push actions | `sw.js` already shows `data.actions` and treats `dismiss` as close. Approve and Undo append `action` and the notification id to the page URL. The service worker does not call `brain-safe-act`. |
| Offline retry | A failed confirm stores the notification id in localStorage key `kk-brain-retry` and retries on `online`. The retry still hits `brain-safe-act`. No success without a 200 from that function. |
| Away mode | Column on `brain_settings`: `away_mode` boolean not null default false. While on: heavy work pauses (Advisor, chat model, image gen); money acts (price, ads) refuse; light confirms such as `ebay_qty_lower` still work from the phone when that flag is already on; end-listing stays human. Escalation is the existing action bell. The toggle is existing `settings_update` (decision before write). Smoke passes `is_test: true`. Refuse if the log write fails. Do not raw-UPDATE the row. |
| Usage | Away check is light. The weekly department digest is not a new job; Advisor already has the weekly task. |
| Admin JS | Changes to `brain.html`, `crewMobile.js`, `adminNav.js`, and `sw.js` go live on push to main. That push is phase 12, after Justin's go in that chat. Standing go does not cover it. |

## Constraints

- Workers never apply, deploy, push, spend, print secrets, or call a marketplace.
- No new notification theme. Do not edit `brainPulseUtils.ts` or `brainLogCore.ts`. Do not add a `BELL_THEME_PAGES` key.
- Do not edit `brain-ebay-pulse`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not run beside another plan editing `js/shared/adminNav.js`, `pages/admin/brain.html`, `sw.js`, `brain-safe-act`, or `brainGovernor.ts`.
- `send-push-notification` already accepts an `actions` array (default Open and Dismiss). Do not remove the stripe-webhook call shape. Do not send a customer push.
- Evidence records no service-role key and no `bots.json` contents. Do not DELETE `brain_decisions`.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Create specialist bots now? | No. Smojo routes from the standing orders until you name a template. |
| Away mode on by default? | Off. You turn it on from the phone. |
| Should a push Approve button perform the act? | No. It opens the confirm screen. The act still needs the existing confirm. |
| Which acts stay allowed while away? | Light confirms only (`ebay_qty_lower` if that flag is already on). Price and ads wait. |

## Shared files

Edits `pages/admin/brain.html`, `js/shared/adminNav.js` (phone confirm, dismiss, and undo only; no new `BELL_THEME_PAGES` key), `sw.js`, `supabase/functions/brain-safe-act/index.ts`, and `supabase/functions/_shared/brainGovernor.ts` (must already exist from plan 09). Adds `js/admin/brain/crewMobile.js`. Does not edit `brain-ebay-pulse`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `amazonAuthUtils.ts`, `js/shared/pwa.js`, `ebay-manage-listing`, or `ebay-manage-ads`. No `PulseItem` theme. No `THEME_LEVERS` key.

## Parallel chats

```text
OK:   phases 2 and 3 (both P); phases 5 and 6 (both D); phases 7 and 8 (both U, different files)
NOT:  solo beside anything; this plan beside 37 (brain.html) or 39 (brain-safe-act)
```

Up to 3 chats.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24. Phase 11 runs `node scripts/brain/38-crew-bots-and-mobile-p11-selftest.mjs`. UI files use `node --check`. Do not require `deno check` or `deno test`. The self-test reads edge source and does not import the edge file. No `node:` import anywhere under `supabase/functions/`.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. Phase 12 runs `--audit-rls brain_settings` and requires `RLS_AUDIT_PASSED`.
- Deploy is `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root. Do not deploy `brain-ebay-pulse`. Unauthenticated check is `node scripts/supabase/invoke-brain-pulse.mjs --fn brain-safe-act --unauth-check` (expects 401).
- The away toggle uses existing `settings_update`. Do not raw-UPDATE `brain_settings`. Do not DELETE `brain_decisions`.
- This plan adds no `brain_notifications` theme. Do not edit `PulseItem["theme"]` or `THEME_LEVERS`. Do not add a `BELL_THEME_PAGES` key. Phone edits in `adminNav.js` keep the `stock_sync` confirm path.
- Away smoke passes `is_test: true` on `settings_update`. The scoreboard skips `is_test` decision rows. Restore `away_mode` false in the same visit.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing. Unreadable settings fail closed. Away mode refuses price and ads. `ebay_qty_lower` still requires its own flag.
- Solo locks: `pages/admin/brain.html`, `js/shared/adminNav.js`, `sw.js`, `brain-safe-act/index.ts`, `brainGovernor.ts`. Do not edit `brain-ebay-pulse`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, or `amazonAuthUtils.ts`.
- A preview that finds nothing writes zero rows. The service worker does not call `brain-safe-act`.
- Reserved migration prefix `20270225`. Files: `20270225_v_brain_dept_scoreboard.sql`, `20270225b_brain_settings_away_mode.sql`. Phase 1 confirms no file and no other plan already uses `20270225`. Neighbors: plan 37 `20270224`, plan 39 `20270226`. Do not take those.
- Do not create a Grok bot. Do not send a customer push. Do not push to `main` except phase 12 after Justin's go in that chat, and only the named admin files. Standing go does not cover that push. **Auto-run-gated** stays off.

## How to execute

1. Wait until plans **10**, **11**, and **18** are `Done`, and `pages/admin/brain.html`, `scripts/kk-crew-dispatch/next.ps1`, and `_shared/brainGovernor.ts` exist. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 38-crew-bots-and-mobile"`. Smojo verifies 10, 11, and 18 are `Done` and no conflicting plan is `Active` on `brain.html`, `adminNav.js`, `sw.js`, `brain-safe-act`, or `brainGovernor.ts`. Sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/crew-bots-and-mobile phase N` (one phase per chat).
4. **Auto-run-gated:** off. Smojo stops at gated phases 12 and 13 for Justin's go in that chat. Standing go does not cover a push to `main`, a customer push, a marketplace write, spend, or customer email. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. The close mark-phase call has no `-Chain`.

## Phase 1 findings

Not filled yet.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#38-crew-bots-and-mobile`](../INSPIRATION.md#38-crew-bots-and-mobile). Sources: [`../inspiration/`](../inspiration/).
