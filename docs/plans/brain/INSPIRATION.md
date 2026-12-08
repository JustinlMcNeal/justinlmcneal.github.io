# Brain inspiration notes (plans 07+)

Soft reference only. These notes do **not** rewrite locked decisions, phases, Done criteria, or autonomy caps. Steal shapes when a plan is promoted; keep KK seatbelts.

Sources live in [`inspiration/`](inspiration/). Plans 01–06 are closed — do not backfill.

## Sources

| # | File | What it shows | Steal for KK |
|---|---|---|---|
| 1 | [`inspiration/01-40-bots-ecommerce-store.jpg`](inspiration/01-40-bots-ecommerce-store.jpg) | 40 specialized bots under one Command Center; dept pods; morning board; human handoff alerts; “runs as a loop” | Org shape, alert taxonomy, morning digest, loop language |
| 2 | [`inspiration/02-grok-loop-coach-grader.jpg`](inspiration/02-grok-loop-coach-grader.jpg) | Grok Loop: GOAL / TASKS / RUBRIC / HISTORY → Coach (prompt + memory) + Grader (score + rubric) → specialized workers | Learning loop, evals, prompt versioning |
| 3 | [`inspiration/03-mission-control-dense.jpg`](inspiration/03-mission-control-dense.jpg) | Dense “Grok Bot Brain” desk: running/pause, dept progress, READ↔BUILDER flow, reason field, `tail -f` log | Brain page density, crew scoreboard, live activity |
| 4 | [`inspiration/04-mission-control-light.jpg`](inspiration/04-mission-control-light.jpg) | Lighter mission control: READ→CHECK→BUILD→COPY→LOG pipeline; queued vs live counters | Pipeline stages, queue clarity, log correlate to plan # |
| 5 | [`inspiration/05-ceo-expert-team.png`](inspiration/05-ceo-expert-team.png) | CEO hub → SEO / CRO / Copy / Ads / Growth / Sales / Strategy experts | Smojo routes to dept experts (plan 38 default stays Smojo-only until Justin names templates) |

## Themes → Brain map

| Theme | Meaning | Primary plans |
|---|---|---|
| Command Center | One brain hands out work; pods do not freestyle | 10, 18, 38, 40 |
| Dept pods | Specialized lanes (research, content, ads, store, support, retention, inventory, finance) | 12–17, 21–23, 28–37, 38 |
| Loop | Continuous sense → decide → act → check → count | 07, 18, 34, 39 |
| Coach + Grader | Prompt/memory coach; rubric grader before keep/revert | 07, 39 |
| Mission control UI | Running/pause, counters, dept bars, live flow, terminal log | 09, 10, 11, 38 |
| Human handoff | Named alert types that interrupt Justin (unhappy buyer, stockout, spend) | 09, 11, 12, 13 |
| Morning board | “What you see every morning” across channels | 10, 18, 26 |
| Knowledge + Rules | Brand/product/rules as files; policy before writes | 27, 28, 29 |
| CEO → experts | One orchestrator; specialists later when named | 38 (aspirational), 40 |

## Per-plan steal list

### 07-learning-loop
- Treat each experiment like a **Coach + Grader** cycle: propose = Coach prompt; evaluate = Grader against a fixed rubric; HISTORY is `brain_experiments` + decision log.
- Surface **rubric fields** Justin can read (units/day, profit/unit, contamination, sample floor) — not model vibes.
- Keep one-lever discipline; the 40-bot chart’s “hands out work / checks & counts” is the same loop language.

### 08-revive-workflow
- Map revive steps to a visible **READ → CHECK → BUILD → COPY → LOG** style state machine (checklist stage + reason + next action).
- Stamp **why this SKU is in revive** on every open row (mission-control “reason” field).

### 09-trust-and-seatbelts
- Mission-control **running / pause** is the kill switch UX metaphor.
- Source 1 **Spend Guard** + alert types → caps, usage governor, named handoff themes (`stock_running_out`, `unhappy_customer`, spend).

### 10-brain-page
- Primary UI steal: sources 3–4. Header stats (acts automated, open queue, bots/depts live, pause).
- **Today** tab ≈ morning board; **Crew/Usage** ≈ running + away; optional live-flow graphic later if cheap (not required for Done).
- Department color bars belong when plan 38 scoreboard lands — leave a slot, do not invent bots early.
- Terminal-style activity strip: last N `brain_decisions` / acts (read-only).

### 11-push-and-chat
- Human handoff channel: Slack/Telegram vibes → KK push + in-app chat.
- Alert taxonomy from source 1: discount ask, unhappy customer, trend spike, stockout — map to existing bell themes first; add only if a theme is missing.

### 12-support-drafts
- Source 1 Customer Support agents: Instant Answers, Returns Desk, Hand-Off.
- Drafts stay approval-queued; Hand-Off = escalate to Justin, never silent send.

### 13-restock-parcel
- Inventory & Fulfillment lane: Stock Watcher, Trend Restock, Supplier Orders, Delay Alerts.
- Morning board should show days-of-cover + parcel queue, not only SKU scores.

### 14-listing-acts
- Content + Store agents: Product Pages, Accuracy Check.
- Every approved title/description change is one lever into plan 07’s experiment row.

### 15-bundles-engine
- Store & Conversion: Upsell / Offer Check.
- Bundle push is an experiment lever; Grader rules still apply.

### 16-pricing-ads-acts
- Ads dept: Approval Desk, Budget Mover, Creative Tester — **Approval Desk first** matches KK trust milestone.
- Spend Guard from source 1 sits behind plan 09 caps before any launcher-like act.

### 17-site-pod
- Store & Conversion: Cart Recovery, On-Page Reviews, CTA rotation (ties to 34).
- Site sensors feed the morning board like Shopify/Klaviyo signals in source 1.

### 18-advisor
- “What You See Every Morning” + Command Center “checks & counts.”
- Weekly digest should read like a scoreboard + queue, not a novel.

### 19-new-item-sourcing
- Trend Research: Trend Scanner, Competitor Watch, Product Picker.
- Ban-risk: approved sources only (also plan 33). Product Picker proposes; Justin lists.

### 20-brain-1-0-close
- Acceptance lens: eBay + site loop closed — morning board usable, experiments evaluating, seatbelts on. No new UI from inspiration.

### 21-amazon-pod
- Same Command Center, new channel pod — do not fork a second org chart (ORG.md).
- Dept labels stay shared; Amazon is a policy pack + actuators.

### 22-social-creative-pod
- Content + Ads: Ad Writer, Product Videos, Lifestyle Shots, Social Poster, Accuracy Check.
- Creative still approval-gated; Accuracy Check before publish.

### 23-tiktok-shop
- Ads/Content launchers after Amazon stable — TikTok Launcher pattern from source 1, behind the same Approval Desk mindset.

### 24-brain-complete
- Brain 2.0 acceptance: all channel pods on the morning board. Inspiration = checklist completeness, not new agents.

### 25-profit-sot-audit
- Finance: Profit Tracker — Orders-page number stays SOT; drift check is the “checks & counts” for money.

### 26-analytics-views
- Data layer under the morning board / mission-control counters — one cheap SQL home so tabs do not each invent metrics.

### 27-policy-guard
- “You + Rules Office” + Knowledge files from source 1.
- `policy_warning` before every write = Rules Office in code form.

### 28-listing-creation-pipeline
- Content factory: list-everywhere drafts from admin product — READ (product) → BUILD (drafts) → COPY (channels) with Accuracy Check.

### 29-image-pipeline
- Lifestyle Shots + Accuracy Check; before/after approval matches Approval Desk.
- Image lever feeds plan 07 windows.

### 30-restock-raise-acts
- Stock Watcher → confirmed qty raise after parcels; Delay Alerts if receiving lags.

### 31-parcel-automation
- Supplier Orders + Shipping Labels + Delay Alerts; door-time on the morning board.

### 32-seasonal-engine
- Trend Scanner season tilt; season lever stays `proposed` until Justin activates (already locked in 07).

### 33-market-intel
- Trend Research + Competitor Watch with approved-source comps only.
- Feeds Advisor and sourcing; never scrapes banned surfaces.

### 34-cta-ab-rotation
- CRO Expert (source 5) + learning-loop experiments for packing insert / QR offer.
- One lever, Grader rubric, same keep/revert/inconclusive.

### 35-reviews-and-ugc
- Retention + On-Page Reviews: sentiment into scores; quality pings as handoff alerts.

### 36-books-and-tax
- Finance: Daily Books — read-only true P&L export; not a write bot.

### 37-cashflow-forecast
- Finance Spend Guard + “can we afford it” answers for gate raises and restock.

### 38-crew-bots-and-mobile
- Strongest org steal: sources 1, 3, 5.
- Dept scoreboard + “what needs me” = mission control sidebar + handoff list.
- CEO → experts is **aspirational**; plan lock remains Smojo-only until Justin names templates.
- Phone-first confirm = human handoff that still requires a thumb.

### 39-brain-evals
- Direct map of source 2 Grader: golden cases, decision-quality score, pre-flight rubric before new act types.
- Coach side: prompt/version memory for standing orders (ties to 38 docs, not a new model swarm).

### 40-brain-end-game
- Full Command Center vision accepted: loop running, morning board trusted, depts routed, handoffs named, evals green.
- Source 1’s “40 bots” is a metaphor for specialized *capabilities* under Smojo — not a mandate to spawn 40 Grok accounts.

## How to use

1. When promoting a plan 07+, open this file’s section for that plan before editing PHASES.
2. Copy at most 1–3 steal bullets into the plan’s execution notes if they change UX or copy — leave locks alone unless Justin unlocks.
3. Prefer linking here over pasting long inspiration prose into READMEs.

## Non-goals

- Do not create specialist Grok bots from these images during plans that lock “Smojo only.”
- Do not add purple glow node-graphs as a Done requirement for plan 10.
- Do not expand marketplace write surface because an inspiration image shows a “Launcher.”
