# KK Brain crew specialist bots - prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/41-crew-specialist-bots phase N`.

Hard rules for every block: no bot creation except gated phase 7 with Justin's go, no buyer send, no social post, no live promo, no spend, no secrets (`.env`, `bots.json`, tokens, passwords), no marketplace write, and no push to main from a worker. Docs only.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/41-crew-specialist-bots phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/01-foundation/DO-NOT-LIST.md + ORG.md + USAGE.md + CHANNELS.md; docs/plans/brain/38-crew-bots-and-mobile/ROUTING.md + STANDING-ORDERS.md (if present); docs/plans/brain/12-support-drafts/README.md header; docs/plans/brain/20-brain-1-0-close/README.md header.

Do: Hard-stop unless plans 38 and 12 Status start with Done, plan 20 Status starts with Done (Justin's Brain 1.0 sign-off), settled trailing 30-day profit from v_brain_gate_tracker is >= $150 (read-only, node scripts/supabase/brain-exec-sql.mjs), weekly usage is < 70%, and Justin said "promote". A query error is not a pass. On a hard stop, leave this plan Backlog (Parked) and report why. Otherwise set **Status:** Active and **Auto-chain:** on in this README and the three indexes; leave **Auto-run-gated:** off. Record the gate reads and a short inventory (plan 12 drafts table, brain-safe-act support_send refusals: draft_not_approved / can_send_false / missing_conversation_id, ROUTING.md Support and Marketing rows) under a "Phase 1 findings" heading in the README.

Exit when: findings and gate reads are in the README; indexes are Active; phase 1 is Done.
Do not: create a bot; send; post; deploy; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70% or this plan's README says Auto-chain off).
Then stop.
```

## Phase 2 - Template check

```text
Do KK brain/41-crew-specialist-bots phase 2.

Read: PHASES phase 2; README Decisions; docs/plans/brain/01-foundation/ORG.md (premade templates first); docs/plans/brain/38-crew-bots-and-mobile/TEMPLATE-DECISION.md.

Do: Write TEMPLATE-CHECK.md with one row each for KK Support and KK Content/Marketing: premade Grok Bot / Agent SDK template available (name it only if found) or "not in repo - scratch with locks". No invented template names.

Exit when: TEMPLATE-CHECK.md has both rows; phase 2 is Done.
Do not: create a bot; call a bot API; ask for secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70% or this plan's README says Auto-chain off).
Then stop.
```

## Phase 3 - KK Support standing orders

```text
Do KK brain/41-crew-specialist-bots phase 3.

Read: PHASES phase 3; README Decisions; TEMPLATE-CHECK.md; docs/plans/brain/12-support-drafts/README.md; docs/plans/brain/01-foundation/CHANNELS.md.

Do: Write SUPPORT-BOT.md, the standing orders for KK Support. Sections: role (reports to Smojo); may read (eBay and site buyer messages, order context, returns policy); may propose (reply drafts into brain_support_drafts, returns and returns-policy answers); flag to Justin (unhappy buyers, disputes, big refunds); never (send without Justin's OK, promise refunds or compensation, change orders). Reference plan 12 and brain-safe-act support_send: admin-only, sends one approved draft, refuses draft_not_approved and can_send_false. Never ask Justin for secrets in chat.

Exit when: SUPPORT-BOT.md has read / propose / flag / never; phase 3 is Done.
Do not: grant a send; flip SUPPORT_CAN_SEND; edit brain-safe-act.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70% or this plan's README says Auto-chain off).
Then stop.
```

## Phase 4 - KK Content/Marketing standing orders

```text
Do KK brain/41-crew-specialist-bots phase 4.

Read: PHASES phase 4; README Decisions; TEMPLATE-CHECK.md; docs/plans/brain/01-foundation/DO-NOT-LIST.md + CHANNELS.md + USAGE.md.

Do: Write CONTENT-BOT.md, the standing orders for KK Content/Marketing. Sections: role (reports to Smojo); may propose (listing photo and title ideas, social post drafts for TikTok, Instagram, Pinterest, promo ideas); never (post or launch a promo live without Justin's go, create / relist / optimize onto eBay a SKU with ebay_do_not_list = true, push backorder / hack-order SKUs to eBay or Amazon, spend); usage (no heavy image generation at >= 70% weekly usage; away mode pauses heavy work).

Exit when: CONTENT-BOT.md has propose / never / usage; phase 4 is Done.
Do not: post; launch a promo; generate images; edit marketplace listings.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70% or this plan's README says Auto-chain off).
Then stop.
```

## Phase 5 - Routing update

```text
Do KK brain/41-crew-specialist-bots phase 5.

Read: PHASES phase 5; SUPPORT-BOT.md; CONTENT-BOT.md; docs/plans/brain/38-crew-bots-and-mobile/ROUTING.md.

Do: Add a "Specialist bots" section to plan 38 ROUTING.md: a table with one row each for KK Support and KK Content/Marketing (request types handed off, handoff method SendToAgent / teammate handoff, reply path back to Smojo, where Justin approves: Brain #support, bell, or chat). State that Pricing, Inventory/Parcel, Pulse/Analytics and Advisor stay with Smojo. Keep existing rows unchanged.

Exit when: ROUTING.md has both specialist rows and the reply path; phase 5 is Done.
Do not: rewrite existing routing rows; move guarded acts to a bot.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70% or this plan's README says Auto-chain off).
Then stop.
```

## Phase 6 - Usage budget per bot

```text
Do KK brain/41-crew-specialist-bots phase 6.

Read: PHASES phase 6; docs/plans/brain/01-foundation/USAGE.md.

Do: Write USAGE-BUDGET.md: per-bot weekly run cap for KK Support and KK Content/Marketing, light vs heavy tasks, no heavy image generation at >= 70% weekly usage, away mode pauses heavy work, and what Smojo does when a bot runs over its cap (pause handoffs to it).

Exit when: USAGE-BUDGET.md has a cap per bot; phase 6 is Done.
Do not: add a cron or scheduler; change brain_settings.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70% or this plan's README says Auto-chain off).
Then stop.
```

## Phase 7 - Bot creation (GATED: owner go)

```text
Do KK brain/41-crew-specialist-bots phase 7. SOLO.
**Auto-run-gated:** off - wait for Justin's go in this chat before creating any bot. Standing go does not cover bot creation.

Read: PHASES phase 7; TEMPLATE-CHECK.md; SUPPORT-BOT.md; CONTENT-BOT.md; USAGE-BUDGET.md.

Do: After Justin's go: Justin creates KK Support and KK Content/Marketing, or gives his go for Smojo to create them in the app using the phase 2 template decision. Load each bot's standing orders (SUPPORT-BOT.md / CONTENT-BOT.md) and usage cap. Record bot names and the date in EVIDENCE.md. No tokens or passwords in chat.

Exit when: two bots exist with standing orders loaded and are recorded in EVIDENCE.md; phase 7 is Done.
Do not: create a bot without go; ask for or print secrets; send a buyer reply; post to social.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70% or this plan's README says Auto-chain off).
Then stop.
```

## Phase 8 - Trial week (GATED: owner go)

```text
Do KK brain/41-crew-specialist-bots phase 8. SOLO.
**Auto-run-gated:** off - wait for Justin's go in this chat before starting the trial. Standing go does not cover a buyer send, a social post, or a live promo.

Read: PHASES phase 8; ROUTING.md Specialist bots section; SUPPORT-BOT.md; CONTENT-BOT.md.

Do: After Justin's go, run a one-week trial: Smojo hands one buyer-reply request to KK Support and one content request to KK Content/Marketing, gets each draft back, and puts it where Justin approves. Justin approves each draft. Record both drafts and Justin's approval in EVIDENCE.md. Drafts only.

Exit when: one approved draft from each bot is recorded in EVIDENCE.md; phase 8 is Done.
Do not: send a buyer reply; post to social; launch a promo; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70% or this plan's README says Auto-chain off).
Then stop.
```

## Phase 9 - Runbook

```text
Do KK brain/41-crew-specialist-bots phase 9.

Read: PHASES phase 9; EVIDENCE.md; ROUTING.md Specialist bots section; USAGE-BUDGET.md.

Do: Write RUNBOOK.md: how Smojo routes to each bot, how drafts come back, where Justin approves, per-bot usage caps, and what to do when a bot misbehaves (stop handoffs to it; Justin reviews). Link RUNBOOK.md from the README Links line.

Exit when: RUNBOOK.md exists and is linked; phase 9 is Done.
Do not: change live flags; create more bots.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70% or this plan's README says Auto-chain off).
Then stop.
```

## Phase 10 - Indexes + plan close (solo)

```text
Do KK brain/41-crew-specialist-bots phase 10. SOLO.

Read: README + PHASES + EVIDENCE.md + RUNBOOK.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-9 are Done, including gated 7 and 8. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off.

Exit when: those four statuses say Done (date); phase 10 is Done.
Do not: mark Done with phase 7 or 8 open; create a bot; send; post; push to main.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 10 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
