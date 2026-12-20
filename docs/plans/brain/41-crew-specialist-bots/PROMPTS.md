# KK Brain crew specialist bots — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/crew-specialist-bots phase N`.

Hard rules: no bot creation except gated phase 7 with Justin’s go; no buyer send except phase 8 when that chat’s go covers it; no social post; no live promo; no spend; no secrets; no marketplace write from a worker; no push to main from a worker. Docs only until gated phases.

## Phase 1 — Promote + findings (solo)

```text
Do KK brain/crew-specialist-bots phase 1. SOLO.

Read: README + PHASES phase 1; ORG.md; USAGE.md; plan 38 ROUTING.md and STANDING-ORDERS.md; plan 12 README; plan 20 README status.

Do: Hard-stop unless 38 and 12 start with Done, 20 starts with Done, weekly usage < 70%, and Justin said promote. Do not require $500/mo for KK Support. A query error is not a pass. On hard-stop leave Backlog (Parked) and report why. Else set Status Active and Auto-chain on; leave Auto-run-gated off. Record gate reads and inventory (support_send refusals, SUPPORT_CAN_SEND false, routing rows, plan 66 listing pointer) under Phase 1 findings.

Exit when: findings in README; indexes Active iff gate passes; phase 1 Done.
Do not: create a bot; send; deploy.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 1 -Status Done -Chain
Then stop.
```

## Phase 2 — Template check

```text
Do KK brain/crew-specialist-bots phase 2.

Read: PHASES 2; ORG.md; plan 38 TEMPLATE-DECISION.md.

Do: Write TEMPLATE-CHECK.md with one create row for KK Support. Note plan 66 KK Listings as that plan’s bot, not a create target here. Note KK Content/Marketing deferred (Amazon back + TikTok/social). Name a template only if found; else "not in repo - scratch with locks".

Exit when: Support create-row plus plan 66 and deferred notes; phase 2 Done.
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

## Phase 4 — Point listing work at plan 66

```text
Do KK brain/crew-specialist-bots phase 4.

Read: PHASES 4; plan 66 README; plan 42 README if present; DO-NOT-LIST.md.

Do: Write LISTING-HANDOFF.md. Listing diagnosis and lever review belong to plan 66 KK Listings. This plan does not create a listings bot. Seller-initiated offers stay plan 42.

Exit when: LISTING-HANDOFF.md points listing work at plan 66; phase 4 Done.
Do not: write LISTINGS-MERCH-BOT.md; create a listings bot; change prices live.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 4 -Status Done -Chain
Then stop.
```

## Phase 5 — Routing update

```text
Do KK brain/crew-specialist-bots phase 5.

Read: SUPPORT-BOT.md; LISTINGS-MERCH-BOT.md; plan 38 ROUTING.md.

Do: Add a Specialist bots section: KK Support handoff via Smojo, reply back to Smojo, land on Brain what-needs-me plus a Smojo ping. Point listing diagnosis at the plan 66 route. Justin talks only to Smojo. Pulse, Inventory/Parcel, and Advisor stay with Smojo. Content/Marketing unassigned until a later plan. Keep existing department rows.

Exit when: Support row, plan 66 listing pointer, and reply path exist; phase 5 Done.
Do not: add a direct owner chat per bot; assign Marketing work.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 5 -Status Done -Chain
Then stop.
```

## Phase 6 — Usage budget

```text
Do KK brain/crew-specialist-bots phase 6.

Read: USAGE.md; PHASES 6.

Do: Write USAGE-BUDGET.md. KK Support shares Smojo's weekly pool. Pause heavies at >= 70% and in away mode. Do not wake a bot for 15-minute ticks or other 24/7 crons. Smojo pauses handoffs if a bot is noisy. $200 Grok plan upgrade waits for about $500/mo profit; this plan does not change billing. Plan 66 owns the KK Listings usage skip.

Exit when: shared-pool budget written; phase 6 Done.
Do not: add a cron; change billing.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 6 -Status Done -Chain
Then stop.
```

## Phase 11 — Crew org chart UI

```text
Do KK brain/crew-specialist-bots phase 11. SOLO.

Read: this plan's README Amend org chart + locks, PHASES phase 11, ORG.md, ROUTING.md, crewMobile.js.

Do: exactly the PHASES phase 11 row. Crew tab org chart: Smojo CEO → departments → agents; V1 live vs grayed V2; KK Listings live only if plan 66 already created it; no AI.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 11 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 7 — Bot creation (GATED)

```text
Do KK brain/crew-specialist-bots phase 7. SOLO.
**Auto-run-gated:** off — wait for Justin's go. Standing go does not cover bot creation.

Read: TEMPLATE-CHECK.md; SUPPORT-BOT.md; LISTINGS-MERCH-BOT.md; USAGE-BUDGET.md.

Do: After go, create KK Support only (Justin creates it or gives Smojo go to create it in the app). Load standing orders. Record the name and date in EVIDENCE.md. No tokens in chat. Do not create KK Listings, Listings/Merch, or Content/Marketing.

Exit when: KK Support recorded; phase 7 Done.
Do not: create without go; create a listings bot; print secrets.

On hard failure: Blocked without -Chain.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 7 -Status Done -Chain
Then stop.
```

## Phase 8 — Trial (GATED)

```text
Do KK brain/crew-specialist-bots phase 8. SOLO.
**Auto-run-gated:** off — wait for Justin's go. Standing go does not cover a buyer send or a marketplace write.

Read: ROUTING.md specialist section; SUPPORT-BOT.md.

Do: After go, one Support case through Smojo. Prefer a draft. A real routine send only if this chat's go covers that send. Harm-class cases escalate; do not auto-send them. Record the outcome in EVIDENCE.md (ids/status; no buyer message text). Listing trial is plan 66.

Exit when: Support outcome recorded; phase 8 Done.
Do not: auto-send harm cases; post social; launch a promo.

On hard failure: Blocked without -Chain.

Chain: mark-phase.ps1 -Plan brain/41-crew-specialist-bots -Phase 8 -Status Done -Chain
Then stop.
```

## Phase 9 — Runbook

```text
Do KK brain/crew-specialist-bots phase 9.

Read: EVIDENCE.md; ROUTING.md; USAGE-BUDGET.md.

Do: Write RUNBOOK.md: Smojo-only talk path, Support handoff, plan 66 listing pointer, what-needs-me + ping, shared usage, how to pause a bad bot, Marketing still deferred. Link from README.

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
