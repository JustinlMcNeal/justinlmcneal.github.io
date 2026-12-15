# KK Brain crew specialist bots — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/crew-specialist-bots phase N`.

Hard rules: no bot creation except gated phase 7 with Justin’s go; no buyer send except phase 8 when that chat’s go covers it; no social post; no live promo; no spend; no secrets; no marketplace write from a worker; no push to main from a worker. Docs only until gated phases.

## Phase 1 — Promote + findings (solo)

```text
Do KK brain/crew-specialist-bots phase 1. SOLO.

Read: README + PHASES phase 1; ORG.md; USAGE.md; plan 38 ROUTING.md and STANDING-ORDERS.md; plan 12 README; plan 20 README status.

Do: Hard-stop unless 38 and 12 start with Done, 20 starts with Done, weekly usage < 70%, and Justin said promote. Do not require $500/mo for these two bots. A query error is not a pass. On hard-stop leave Backlog (Parked) and report why. Else set Status Active and Auto-chain on; leave Auto-run-gated off. Record gate reads and inventory (support_send refusals, SUPPORT_CAN_SEND false, routing rows) under Phase 1 findings.

Exit when: findings in README; indexes Active iff gate passes; phase 1 Done.
Do not: create a bot; send; deploy.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 1 -Status Done -Chain
Then stop.
```

## Phase 2 — Template check

```text
Do KK brain/crew-specialist-bots phase 2.

Read: PHASES 2; ORG.md; plan 38 TEMPLATE-DECISION.md.

Do: Write TEMPLATE-CHECK.md with rows for KK Support and KK Listings/Merch. Note KK Content/Marketing deferred (Amazon back + TikTok/social), not a create target. Name a template only if found; else "not in repo - scratch with locks".

Exit when: two create-rows plus deferred note; phase 2 Done.
Do not: create a bot; invent template names.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 2 -Status Done -Chain
Then stop.
```

## Phase 3 — KK Support standing orders

```text
Do KK brain/crew-specialist-bots phase 3.

Read: PHASES 3; plan 12 README/RUNBOOK; CHANNELS.md.

Do: Write SUPPORT-BOT.md. Reports to Smojo. Justin talks only through Smojo. May read buyer messages, order context, returns policy. Routine replies (where_is_order, shipping_eta, tracking) may auto-send only when support_send is allowed and support_auto is on. Unhappy buyers, disputes, refunds, chargebacks escalate to Justin via Smojo. Never promise a refund the order does not support. Note SUPPORT_CAN_SEND is false today; this phase does not flip it. Later platforms reuse this bot.

Exit when: SUPPORT-BOT.md has read / auto / escalate / never; phase 3 Done.
Do not: flip SUPPORT_CAN_SEND; send; edit brain-safe-act.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 3 -Status Done -Chain
Then stop.
```

## Phase 4 — KK Listings/Merch standing orders

```text
Do KK brain/crew-specialist-bots phase 4.

Read: PHASES 4; plans 14, 16, 29 READMEs; plan 42 README if present; DO-NOT-LIST.md.

Do: Write LISTINGS-MERCH-BOT.md. One bot for listings and merch. Titles, photos, price, ads, Best Offer settings, seller-initiated offers when 42 exists. May call existing preview/confirm when that family's auto flag is on; otherwise draft for Smojo to approve. Kill switch wins. Fail closed unless ebay_do_not_list === false. Backorder SKUs site-only. Never end a listing. No social posting duties.

Exit when: LISTINGS-MERCH-BOT.md has may act / draft / never; phase 4 Done.
Do not: create Content/Marketing; change prices live.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 4 -Status Done -Chain
Then stop.
```

## Phase 5 — Routing update

```text
Do KK brain/crew-specialist-bots phase 5.

Read: SUPPORT-BOT.md; LISTINGS-MERCH-BOT.md; plan 38 ROUTING.md.

Do: Add a Specialist bots section: rows for KK Support and KK Listings/Merch (handoff via Smojo, reply back to Smojo, land on Brain what-needs-me plus a Smojo ping). Justin talks only to Smojo. Pulse, Inventory/Parcel, and Advisor stay with Smojo. Content/Marketing unassigned until a later plan. Keep existing department rows.

Exit when: both specialist rows and reply path exist; phase 5 Done.
Do not: add a direct owner chat per bot; assign Marketing work.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 5 -Status Done -Chain
Then stop.
```

## Phase 6 — Usage budget

```text
Do KK brain/crew-specialist-bots phase 6.

Read: USAGE.md; PHASES 6.

Do: Write USAGE-BUDGET.md. Both specialists share Smojo's weekly pool. Pause heavies at >= 70% and in away mode. Do not wake a bot for 15-minute ticks or other 24/7 crons. Smojo pauses handoffs if a bot is noisy. $200 Grok plan upgrade waits for about $500/mo profit; this plan does not change billing.

Exit when: shared-pool budget written; phase 6 Done.
Do not: add a cron; change billing.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 6 -Status Done -Chain
Then stop.
```

## Phase 11 — Crew org chart UI

```text
Do KK brain/crew-specialist-bots phase 11. SOLO.

Read: this plan's README Amend org chart + locks, PHASES phase 11, ORG.md, ROUTING.md, crewMobile.js.

Do: exactly the PHASES phase 11 row. Crew tab org chart: Smojo CEO → departments → agents; V1 live vs grayed V2; no AI.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 11 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 7 — Bot creation (GATED)

```text
Do KK brain/crew-specialist-bots phase 7. SOLO.
**Auto-run-gated:** off — wait for Justin's go. Standing go does not cover bot creation.

Read: TEMPLATE-CHECK.md; SUPPORT-BOT.md; LISTINGS-MERCH-BOT.md; USAGE-BUDGET.md.

Do: After go, create KK Support and KK Listings/Merch only (Justin creates them or gives Smojo go to create them in the app). Load standing orders. Record names and date in EVIDENCE.md. No tokens in chat. Do not create Content/Marketing.

Exit when: two bots recorded; phase 7 Done.
Do not: create without go; create a third bot; print secrets.

On hard failure: Blocked without -Chain.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 7 -Status Done -Chain
Then stop.
```

## Phase 8 — Trial (GATED)

```text
Do KK brain/crew-specialist-bots phase 8. SOLO.
**Auto-run-gated:** off — wait for Justin's go. Standing go does not cover a buyer send or a marketplace write.

Read: ROUTING.md specialist section; SUPPORT-BOT.md; LISTINGS-MERCH-BOT.md.

Do: After go, one Support case through Smojo and one Listings/Merch proposal. Prefer drafts. A real routine send only if this chat's go covers that send. Harm-class cases escalate; do not auto-send them. Record outcomes in EVIDENCE.md (ids/status; no buyer message text).

Exit when: both outcomes recorded; phase 8 Done.
Do not: auto-send harm cases; post social; launch a promo.

On hard failure: Blocked without -Chain.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 8 -Status Done -Chain
Then stop.
```

## Phase 9 — Runbook

```text
Do KK brain/crew-specialist-bots phase 9.

Read: EVIDENCE.md; ROUTING.md; USAGE-BUDGET.md.

Do: Write RUNBOOK.md: Smojo-only talk path, handoff, what-needs-me + ping, shared usage, how to pause a bad bot, Marketing still deferred. Link from README.

Exit when: RUNBOOK.md linked; phase 9 Done.
Do not: change live flags; create more bots.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 9 -Status Done -Chain
Then stop.
```

## Phase 10 — Close

```text
Do KK brain/crew-specialist-bots phase 10. SOLO.

Read: README + PHASES + EVIDENCE.md + RUNBOOK.md + both plan indexes + roadmap.

Do: Confirm 1-9 Done. Set Status Done (YYYY-MM-DD) and Auto-chain off on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: four statuses Done (date); phase 10 Done.
Do not: mark Done with 7 or 8 open; create Content/Marketing.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 10 -Status Done
(no -Chain)
Then stop.
```
