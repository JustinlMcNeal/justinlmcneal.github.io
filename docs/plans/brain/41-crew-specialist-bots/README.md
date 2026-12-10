# KK Brain — crew specialist bots

**Goal:** Add two specialist Grok Bots under Smojo, who stays CEO and router: **KK Support** (buyer-reply drafts for eBay and the KK site, returns and returns-policy questions, flags unhappy buyers or big refunds to Justin; never sends without Justin's OK) and **KK Content/Marketing** (listing photo and title ideas, social post drafts for TikTok, Instagram and Pinterest, promo ideas; never posts or launches a promo live without Justin's go). Pricing, Inventory/Parcel, Pulse/Analytics and Advisor stay with Smojo.

**Done when:** the two bots exist only after Justin's go, each has a standing-orders doc that matches the locks (DO-NOT-LIST, backorder SKUs site-only, no live send or post without Justin), `ROUTING.md` (plan 38) says what Smojo hands to each bot and how the reply comes back, a per-bot usage budget is written, one trial draft from each bot was approved by Justin, and a runbook exists. No customer reply was sent and no social post or promo went live from this plan without Justin's OK.

**Status:** Backlog (Parked 2026-12-10)

**Auto-chain:** off

**Gated phases:** 7, 8

**Auto-run-gated:** off

Phase 7 creates or approves the two bots (bot creation needs Justin's go). Phase 8 is the trial week: one draft from each bot, approved by Justin. Standing go does not cover bot creation, a buyer send, a social post, or a live promo. **Auto-run-gated** stays off.

**Promote gate:** plan 38 Done, plan 12 Done, plan 20 Done (Justin's Brain 1.0 sign-off), settled trailing 30-day profit at least **$150** from `v_brain_gate_tracker`, weekly usage under **70%** (USAGE.md), plus Justin's explicit **"promote"**. Written as a plan only; Justin said on 2026-12-10 "create that plan but i dont think we impliment it now".

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · crew bots [`../38-crew-bots-and-mobile/README.md`](../38-crew-bots-and-mobile/README.md) · routing [`../38-crew-bots-and-mobile/ROUTING.md`](../38-crew-bots-and-mobile/ROUTING.md) · support drafts [`../12-support-drafts/README.md`](../12-support-drafts/README.md) · org [`../01-foundation/ORG.md`](../01-foundation/ORG.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md)

## Why

Plan 38 made Smojo the router for seven departments but created no new bot ("Smojo routes from the standing orders until you name a template"). Two departments are mostly writing work that does not touch guarded acts: buyer replies and content/social drafts. Giving each its own specialist keeps Smojo free for guarded acts (pricing, qty, settings) while every outbound message still waits for Justin.

**Only two, not 40:** The viral "40-bot social media team" setups split one job across dozens of agents. Each bot run spends from the same shared weekly usage pool (USAGE.md), and handoffs multiply context and review. The Brain page is already the command center: bell, Crew tab, and department scoreboard. So this plan adds two draft-only specialists and leaves routing, approvals and guarded acts with Smojo and the Brain page.

## Not this plan

- Pricing, Inventory/Parcel, Pulse/Analytics, Advisor bots. Those stay with Smojo (guarded acts and code).
- Auto-sending buyer replies, auto-posting to TikTok / Instagram / Pinterest, or launching a promo or site fire sale.
- New edge functions, crons, tables, or notification themes. No migration.
- Social creative production tooling or spend (plan 22, gated ~$200).
- Asking for or printing secrets, tokens, `.env`, or `bots.json`.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan **38** `Done (2026-12-10)`. Plan **12** support drafts `Done (2026-12-08)`. Plan **20** brain-1-0-close `Done` (owner sign-off; Active and idle until the 30-day window ends 2027-01-08). Phase 1 stops otherwise. |
| Promote gate | Settled trailing 30-day profit >= $150 from `v_brain_gate_tracker`, weekly usage < 70%, and Justin's explicit "promote". A query error is not a pass. |
| Bots | Two only: KK Support, KK Content/Marketing. Smojo stays CEO and router. Check premade Grok Bot / Agent SDK templates first (ORG.md). Do not invent template names. |
| KK Support | Builds on plan 12 support drafts (`brain_support_drafts`) and `brain-safe-act` `support_send`. `support_send` is admin-only and refuses `draft_not_approved`, `can_send_false` (`SUPPORT_CAN_SEND` is false today), `missing_conversation_id`, and gate codes. The bot drafts; Justin approves; only the existing approved-send path can send. |
| KK Content/Marketing | Photo and title ideas, social drafts (TikTok, Instagram, Pinterest), promo ideas. Drafts only. Never posts or launches promos live without Justin's go. Respects DO-NOT-LIST (`ebay_do_not_list = true` never goes to eBay). Backorder / hack-order SKUs are KK site only, never pushed to marketplaces. |
| Flags to Justin | KK Support flags unhappy buyers, disputes, and big refunds to Justin instead of drafting a promise. |
| Routing | Smojo hands off to a specialist and gets the draft back (SendToAgent / teammate handoff). The draft lands where Justin already approves (Brain `#support`, bell, or chat). |
| Usage | Per-bot run caps. No heavy image generation when weekly usage is at or above 70%. Away mode pauses heavy work. |
| Secrets | Never ask for bot tokens or passwords in chat. Justin sets up any credential himself. |

## Constraints

- Workers write docs only. They never create a bot, send a buyer message, post to social, launch a promo, deploy, apply SQL, or call a marketplace.
- Fail closed on do-not-list: proceed only when `ebay_do_not_list === false`.
- Do not edit `brain-ebay-pulse`, `brain-safe-act`, `brainPulseUtils.ts`, `brainLogCore.ts`, `adminNav.js`, or `brain.html`.
- No migration prefix. This plan writes no SQL.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Premade template or scratch for each bot? | Check templates first (phase 2); scratch with locks if none fits. |
| Where do specialist drafts land for approval? | Existing places: Brain `#support` for replies; chat or bell for content drafts. |
| Trial week length | One week, one draft per bot approved by Justin. |

## Shared files

Docs only: this folder, plus a routing update to `docs/plans/brain/38-crew-bots-and-mobile/ROUTING.md` (phase 5) and the three index rows. No code.

## Parallel chats

```text
OK:   phases 3 and 4 (standing orders, different files) after phase 2
NOT:  gated beside anything; solo beside anything
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Bot creation (phase 7) is GATED: Justin creates the bots or gives his go for Smojo to create them in the app. Never paste tokens in chat.
- Trial week (phase 8) is GATED: drafts only; Justin approves each draft. No live send or post.
- Every live-send, live-post, promo-launch, or bot-creation step is GATED.
- Doc phases mark Done with `mark-phase.ps1 -Chain`. Close marks Done without `-Chain`.

## How to execute

1. Leave this plan **Backlog (Parked 2026-12-10)** until the promote gate is met: 38, 12, 20 Done; settled 30-day profit >= $150 (`v_brain_gate_tracker`); weekly usage < 70%; Justin says "promote".
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 41-crew-specialist-bots"`. Smojo verifies the gate, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates the indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/crew-specialist-bots phase N` (one phase per chat).
4. Smojo stops at gated phases 7 and 8 for Justin's go.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off here and on the three indexes, without `-Chain`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md`](../INSPIRATION.md). Sources: [`../inspiration/`](../inspiration/).