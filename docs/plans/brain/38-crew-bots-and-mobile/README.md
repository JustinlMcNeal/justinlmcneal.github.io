# KK Brain — crew bots and mobile

**Goal:** Make KK Crew a real routing layer under Smojo: one department set, standing orders, a scoreboard, and phone-first approvals Justin can do one-handed, including an away mode that pauses heavy work.

**Done when:** TEMPLATE-DECISION.md and STANDING-ORDERS.md cover Pulse/Analytics, Listings, Merch/Pricing, Inventory/Parcel, Marketing, Support, and Advisor; ROUTING.md names the brain mode or plan for each request type; the Brain page shows a department scoreboard and a "what needs me" list that works at 390px; a push action opens the confirm screen and does not act by itself; away mode refuses a heavy or money act and still allows a light confirm; EVIDENCE.md records that phone pass; no new edge function and no new Grok bot was created unless Justin named one.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 12, 13
**Auto-run-gated:** off

Phase 12 pushes admin JS and sw.js to main. No customer push and no new Grok bot.

Phase 12 deploys and is the owner push of admin JS (live on push to main). Phase 13 is the phone evidence, including one away-mode toggle. Workers do not run them.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · org [`../01-foundation/ORG.md`](../01-foundation/ORG.md) · architecture [`../01-foundation/ARCHITECTURE.md`](../01-foundation/ARCHITECTURE.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · standing [`../01b-dispatch-bridge/SMOJO-STANDING.md`](../01b-dispatch-bridge/SMOJO-STANDING.md) · dispatch [`../../../scripts/kk-crew-dispatch/README.md`](../../../scripts/kk-crew-dispatch/README.md)

## Why

ORG.md already locks one shared department set and Smojo as CEO. The work still lives in functions, the dispatch bridge, and admin pages with no routing table and no phone pass. Justin operates from his phone. Approvals that need a hover or a desktop-only control are not done.

## Not this plan

- New marketplace acts, price logic, or listing copy (plans 14, 16, 30).
- A second org chart per channel. Pods stay policy packs plus actuators (CHANNELS.md, plan 27).
- Creating seven Grok bots in this plan. The default is Smojo only, following the standing orders.
- A new edge function, a new cron, or a new scheduler. Plan 18's weekly Advisor stays a Smojo dispatch task.
- Rewriting `send-push-notification` auth (plan 11). This plan only changes what the click opens.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 10, 11, and 18 Done. Phase 1 stops if `pages/admin/brain.html` or `scripts/kk-crew-dispatch/next.ps1` is missing. |
| Departments | The seven in ORG.md. Not eBay-Listings plus Amazon-Listings. |
| Templates | Check premade Grok Bot / Agent SDK templates before scratch. The repo has no template catalog. Phase 2 records "not in repo" per department and does not invent template names. |
| Bots | Smojo remains the only bot until Justin names a template. Workers never call the Grok bot API. |
| Routing | Smojo routes. Examples: qty lower -> Inventory + `brain-safe-act`; title -> Listings + plan 14; parcel -> Inventory + plan 13 theme `restock`; price/ads -> Merch + plan 16; buyer reply -> Support + plan 12; cash question -> plan 37; weekly digest -> Advisor dispatch task. |
| Standing orders | Each department: may read, may propose, may act, never. Never includes end-listing, do-not-list, backorder on marketplaces, spend, and gate raises. |
| Scoreboard | View `v_brain_dept_scoreboard` counts `brain_decisions` by the lever map in ROUTING.md (proposed, approved, acted, reverted, inconclusive, dismissed, failed, expired), excluding `is_test` rows. `dismissed` comes from the decision log (plan 05 triggers). |
| Phone | Touch targets big enough for a thumb. "What needs me" is a short list of open action bell rows. Confirm still uses the existing preview-then-confirm path. |
| Push actions | `sw.js` already shows `data.actions` and treats `dismiss` as close. Approve and Undo append `action` and the notification id to the page URL. The service worker does not call `brain-safe-act`. |
| Offline retry | A failed confirm stores the notification id in localStorage key `kk-brain-retry` and retries on `online`. The retry still hits `brain-safe-act`. No success without a 200 from that function. |
| Away mode | Columns on `brain_settings`: `away_mode` boolean default false. While on: heavy work pauses (Advisor, chat model, image gen); money acts (price, ads) refuse; light confirms such as `ebay_qty_lower` still work from the phone; end-listing stays human. Escalation is the existing action bell. Toggle writes a decision and refuses if the log write fails. |
| Usage | Away check is light. The weekly department digest is not a new job; Advisor already has the weekly task. |
| Admin JS | Changes to `brain.html`, `adminNav.js`, and `sw.js` go live on push to main. That push is phase 12, owner go. |

## Constraints

- Workers never apply, deploy, push, spend, print secrets, or call a marketplace.
- Do not edit `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not run beside another plan editing `js/shared/adminNav.js`, `pages/admin/brain.html`, `sw.js`, `brain-safe-act`, or `brainGovernor.ts`.
- `send-push-notification` already accepts an `actions` array (default Open and Dismiss). Do not remove the stripe-webhook call shape.
- Evidence records no service-role key and no `bots.json` contents.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Create specialist bots now? | No. Smojo routes from the standing orders until you name a template. |
| Away mode on by default? | Off. You turn it on from the phone. |
| Should a push Approve button perform the act? | No. It opens the confirm screen. The act still needs the existing confirm. |
| Which acts stay allowed while away? | Light confirms only (`ebay_qty_lower` if that flag is already on). Price and ads wait. |

## Shared files

Edits `pages/admin/brain.html`, `js/shared/adminNav.js`, `sw.js`, `supabase/functions/brain-safe-act/index.ts`, and `supabase/functions/_shared/brainGovernor.ts` (must already exist from plan 09). Adds `js/admin/brain/crewMobile.js`. Does not edit `brain-ebay-pulse`, `brainPulseSensors.ts`, `js/shared/pwa.js`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 2 and 3 (both P); phases 5 and 6 (both D); phases 7 and 8 (both U, different files)
NOT:  solo beside anything; this plan beside 37 (brain.html) or 39 (brain-safe-act)
```

Up to 3 chats.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/38-crew-bots-and-mobile-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270225`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Away mode refuses price and ads acts. `ebay_qty_lower` still requires its own flag. Unreadable settings fail closed. The smoke turns away mode off again.
- Do not create a Grok bot. Do not send a customer push. `stock_sync` confirm rules stay as they are.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/crew-bots-and-mobile`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Phase 1 findings

Not filled yet.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#38-crew-bots-and-mobile`](../INSPIRATION.md#38-crew-bots-and-mobile). Sources: [`../inspiration/`](../inspiration/).
