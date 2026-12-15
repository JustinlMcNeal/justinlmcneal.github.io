# KK Brain — crew specialist bots

**Goal:** Keep Smojo as CEO and the only bot Justin talks to. When volume justifies it, add at most two specialists that share Smojo’s usage pool: **KK Support** (buyer messages; routine replies may auto-send when the support-auto flag is on; unhappy buyers, disputes, and refunds escalate through Smojo) and **KK Listings/Merch** (titles, photos, price, ads, Best Offer settings, and later seller-initiated offers). **KK Content/Marketing** stays deferred until Amazon is back and social/TikTok work is real. 24/7 loops stay cron + Edge policy, not extra bot runs.

**Done when:** the plan stays parked until promote; after promote, TEMPLATE-CHECK, SUPPORT-BOT, LISTINGS-MERCH-BOT, USAGE-BUDGET, and RUNBOOK exist; ROUTING.md names Smojo handoff and the Brain “what needs me” + Smojo ping path; Justin talks only through Smojo; at most the two named bots exist; Content/Marketing was not created; trial evidence is one Support outcome and one Listings/Merch proposal through Smojo; the Brain **Crew** tab shows a **KK Crew org chart** (Smojo CEO on top → departments → agents) with **V1 live** seats filled for what exists (today: Smojo only; after bot creation: + KK Support and KK Listings/Merch) and **grayed V2** planned seats (Content/Marketing; channel growth as shared jobs, not per-platform clones) with a small **V2** badge and purpose text; no Content bot, no third specialist, and no $200-plan upgrade was done by this plan.

**Status:** Backlog (Parked 2026-12-10)

**Auto-chain:** off

**Gated phases:** 7, 8

**Auto-run-gated:** off

Phase 7 creates or approves the two bots. Phase 8 is the trial. Standing go does not cover bot creation, a buyer send, a marketplace write, spend, or a social post.

**Promote gate:** plans **38** and **12** Done; plan **20** Done (Brain 1.0 sign-off); weekly usage under **70%**; Justin’s explicit **"promote"**. First specialists do **not** wait for $500/mo. The **$200 Grok plan** and any bot beyond these two wait until settled trailing profit is about **$500/month**. A query error is not a pass. Written as a plan only; Justin said on 2026-12-10 to create the plan and not implement it now. Org rewrite 2026-12-10: Support + Listings/Merch; Marketing later.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../38-crew-bots-and-mobile/README.md`](../38-crew-bots-and-mobile/README.md) · [`../38-crew-bots-and-mobile/ROUTING.md`](../38-crew-bots-and-mobile/ROUTING.md) · [`../12-support-drafts/README.md`](../12-support-drafts/README.md) · [`../16-pricing-ads-acts/`](../16-pricing-ads-acts/) · [`../42-seller-initiated-offers/`](../42-seller-initiated-offers/) · [`../01-foundation/ORG.md`](../01-foundation/ORG.md) · [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

Plan 38 made Smojo the router for seven departments and created no extra bot. Extra Grok bots share the weekly pool. Until specialists pay for themselves, Smojo keeps running those departments from standing orders. When volume is real, two specialists are enough: customer replies, and listing/price work. Marketing is a later third role, not a day-1 bot.

**Clarify (owner 2026-12-14):** This plan does **not** create the seven departments — plan **38** already did that as standing orders under Smojo. This plan creates **at most two specialist bots** (Support + Listings/Merch). The org chart visual shows departments + bots so Justin can see V1 now and grayed V2 later.

## Amend 2026-12-14 (Crew org chart visual)

- Owner: on the Brain **Crew** tab, show KK Crew org: **Smojo (CEO)** at top → departments → agents inside departments.
- **V1 live:** what exists now = **Smojo only** (departments labeled as standing orders Smojo runs). After phase 7 bot creation, the two specialists flip to live seats.
- **V2 planned (grayed):** Content/Marketing with purpose; Amazon / TikTok / Walmart / social noted as **shared jobs / channel pods**, not clone bots — V2/V3 badges OK.
- Minimal, phone-readable; no AI cost to render (static/structured HTML from ROUTING + ORG locks).

## Locked decisions (owner 2026-12-10)

| Topic | Decision |
|---|---|
| Talk path | Justin talks **only through Smojo**. Specialists do not get a separate owner chat. |
| Until promote | Smojo only. Seven departments stay standing orders (plan 38). |
| First specialists | **KK Support** and **KK Listings/Merch** (one bot for listings and merch). Roles may be renamed later. |
| Deferred | **KK Content/Marketing** after Amazon is back and around TikTok/social. Not created by this plan. |
| Later channels | Amazon, TikTok Shop, SEO, social share the same jobs. Do not clone a bot per platform. |
| Org chart surface | Brain **Crew** tab (`crewMobile.js` / related). Smojo on top; department rows from ORG/ROUTING; agent seats for Smojo + specialists. |
| Org chart V1 | Live = real bots only. Before phase 7: Smojo. After phase 7: Smojo + Support + Listings/Merch. Departments always visible as “Smojo runs” until a specialist owns that lane. |
| Org chart V2 | Grayed seats: Content/Marketing (+ optional future specialist slots). Channel expansion = shared jobs note with V2/V3 badge — not seven new platform bots. |
| KK Support | Builds on plan 12 drafts and `support_send`. **Routine** replies (tracking, where-is-order, shipping ETA) may auto-send only when `support_send` is allowed **and** a `support_auto` flag is on. **Unhappy buyers, disputes, refunds, chargebacks** always escalate to Justin via Smojo. Never promise a refund the order row does not support. Later platforms reuse this same bot. |
| Plan 12 today | `SUPPORT_CAN_SEND` is false and nothing auto-sends. This plan does **not** flip that in docs phases. Enabling auto-send is a later gated code change after promote, with kill switch and decision log. |
| KK Listings/Merch | Titles/photos (plan 14/29), price/ads/Best Offer settings (plan 16), seller-initiated offers when plan 42 exists. May call existing preview/confirm paths when that family’s auto flag is on. When auto is off, draft and let **Smojo** approve. Kill switch and seatbelts still win. |
| Where work shows | Brain **what needs me** plus a short Smojo chat ping. |
| Usage | Share Smojo’s weekly pool. Pause heavy work at **≥ 70%** and in away mode. No per-listing bot wake for 24/7 ticks. |
| $200 plan | Owner target about **$500/mo profit** before upgrading. This plan does not change billing. |
| Templates | Check premade Grok Bot / Agent SDK templates first. Do not invent template names. |
| Secrets | Never ask for tokens or passwords in chat. |

## Not this plan

- Creating Content/Marketing, a third specialist, or per-channel clones.
- Creating the seven departments (already plan 38).
- Waking a bot on the 15-minute offer tick or other crons.
- Editing `brain-safe-act` or pulse. Brain Crew UI is allowed for the org chart only.
- Social spend or live posts (plan 22 and later).
- Inbound Best Offer counters (plan 46 follow-on).
- Changing the Grok billing plan.

## Constraints

- Docs phases stay docs-only except the **org chart UI** phase(s), which may edit `js/admin/brain/crewMobile.js` (and minimal `brain.html` CSS if required). They never create a bot, send, post, deploy, apply SQL, or call a marketplace until gated phases.
- Fail closed unless `ebay_do_not_list === false` when a listing is involved. Empty-on-error is not clearance.
- Backorder / hack-order SKUs stay KK site only.
- No migration. No new Edge function.
- Do not edit pulse, `brain-safe-act`, or `adminNav.js` in this plan.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Merge Listings and Merch? | Yes. One bot. |
| Support auto-send? | Routine only, flag-gated. Harm cases escalate. |
| Talk to specialists directly? | No. Smojo only. |

## Shared files

Docs in this folder, plus a routing update to `docs/plans/brain/38-crew-bots-and-mobile/ROUTING.md` (phase 5), Crew org chart UI (`js/admin/brain/crewMobile.js` and optional minimal brain.html CSS), and the three index rows.

## Parallel chats

```text
OK:   phases 3 and 4 after phase 2
NOT:  gated beside anything
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. Leaves **Auto-run-gated:** off. Close sets Done (YYYY-MM-DD) and **Auto-chain:** off.
- Bot creation (phase 7) is gated. Never paste tokens.
- Trial (phase 8) is gated. Support trial must not auto-send to a real buyer unless Justin’s go in that chat also covers that send. Prefer a routine draft plus one escalation sample.
- Doc phases mark Done with `mark-phase.ps1 -Chain`. Close marks Done without `-Chain`.
- Slug: `complete plan 41-crew-specialist-bots`. Chat: `Do KK brain/crew-specialist-bots phase N`.

## How to execute

1. Leave **Backlog (Parked 2026-12-10)** until the promote gate is met and Justin says **promote**.
2. Tell Smojo `"complete plan 41-crew-specialist-bots"`. Smojo verifies the gate, sets Active and Auto-chain on, leaves Auto-run-gated off, updates indexes, and runs `next.ps1 -Send`.
3. One phase per chat. Stop at gated 7 and 8 for Justin’s go.
4. Close sets Done (date) and Auto-chain off here and on the three indexes, without `-Chain`.

## Inspiration

Soft only. Plan 38 standing orders; plan 12 support path; plan 42 offers as a Listings/Merch caller later.
