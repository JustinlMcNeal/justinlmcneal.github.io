# KK Brain — crew bots and mobile

**Goal:** Make KK Crew a real routing layer under Smojo: one department set, standing orders, a scoreboard, and phone-first approvals Justin can do one-handed, including an away mode that pauses heavy work.

**Done when:** TEMPLATE-DECISION.md and STANDING-ORDERS.md cover Pulse/Analytics, Listings, Merch/Pricing, Inventory/Parcel, Marketing, Support, and Advisor; ROUTING.md names the brain mode or plan for each request type; the Brain page shows a department scoreboard and a "what needs me" list that works at 390px; a push action opens the confirm screen and does not act by itself; away mode refuses a heavy or money act and still allows a light confirm; EVIDENCE.md records that phone pass; no new edge function and no new Grok bot was created unless Justin named one.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 12, 13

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
| Scoreboard | View `v_brain_dept_scoreboard` counts `brain_decisions` by the lever map in ROUTING.md (proposed, approved, acted, reverted). Dismissed bell rows count as dismissed. |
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

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/crew-bots-and-mobile phase N` — one phase per chat.
3. Mark a row Done only when its Exit is true.
4. Phases 12 and 13 wait for Justin's go and are run by Auto.
5. Close sets Status Done (date) here, in `docs/plans/README.md`, in `docs/plans/brain/README.md`, and on the roadmap row.

## Phase 1 findings

Not filled yet.
