# KK Brain Walmart pod — prompts

Smojo: `"complete plan 55-walmart-pod"`. Slug: `Do KK brain/walmart-pod phase N`.

Hard rules: no marketplace write, no spend, no secrets printed, no `supabase db push`, no `functions download` in repo root, no Deno requirement. Workers do not apply, deploy, buy GS1, or call Walmart. Gated blocks may, only with local CLI / owner go in that block. Prove with `node scripts/brain/55-walmart-pod-pN-selftest.mjs` where code exists.

Official APIs only. Lower-only qty in v1. Do-not-list and site-only backorder never list. Capital gate ~$1k unless README waiver. Plan **21** Done (or named skip) before promote.

---

## Phase 1 — Promote + gates (solo)

```text
Do KK brain/walmart-pod phase 1. SOLO.

Read: README + PHASES phase 1; plan 21 status; FISCAL.md; CHANNELS.md; config.toml function count.

Do: If plan 21 is not Done (and no written skip naming 21), or capital ~$1k is not reserved and no waiver line exists in README, leave Backlog/Not started. Else mark Active, Auto-chain on, Auto-run-gated off. Record findings: function count, EIN/home/no-GTIN, capital confirmation.

Exit when: gates in README findings; indexes Active; phase 1 Done.
Do not: spend; apply; call Walmart; do another phase.

Chain: mark-phase.ps1 -Plan brain/55-walmart-pod -Phase 1 -Status Done -Chain (skip if usage >~70%).
Then stop.
```

## Phase 2 — Eligibility + capital brief

```text
Do KK brain/walmart-pod phase 2.

Read: README; marketplace.walmart.com qualifications; GS1 US pricing page.

Do: Write WALMART-ELIGIBILITY.md (EIN, history links, home returns, GS1 vs exemption, category fee band, capital table).

Exit when: file exists; phase 2 Done.
Do not: apply; buy GS1; do another phase.

Chain: mark-phase Done -Chain.
Then stop.
```

## Phase 3 — Official API map

```text
Do KK brain/walmart-pod phase 3.

Read: developer.walmart.com US Marketplace intro, token, inventory overview, rate limiting.

Do: Write WALMART-API.md (token flow, inventory endpoints, no secrets).

Exit when: file exists; phase 3 Done.
Do not: call live API; store Client Secret; do another phase.

Chain: mark-phase Done -Chain.
Then stop.
```

## Phase 4 — Pure qty rules

```text
Do KK brain/walmart-pod phase 4.

Read: README acts decision; plan 21 lower-only pattern; brainQtyRaise / amazon qty patterns as reference only.

Do: Add supabase/functions/_shared/brainWalmartQty.ts — lower-only, sellable cap, do-not-list/backorder refuse. Self-test. No network.

Exit when: node scripts/brain/55-walmart-pod-p4-selftest.mjs exits 0; phase 4 Done.
Do not: edit brain-safe-act yet; call Walmart; do another phase.

Chain: mark-phase Done -Chain.
Then stop.
```

## Phase 5 — Wire preview/confirm/undo (solo)

```text
Do KK brain/walmart-pod phase 5. SOLO.

Read: brain-safe-act; brainWalmartQty.ts; plan 09 seatbelts.

Do: Add Walmart lower preview/confirm/undo modes (names in findings). Decision log + caps. Or document function-cap skip path. Source-scan self-test. No raise.

Exit when: p5 self-test exits 0; phase 5 Done.
Do not: deploy; live write; do another phase.

Chain: mark-phase Done -Chain.
Then stop.
```

## Phase 6 — Confirm shell

```text
Do KK brain/walmart-pod phase 6.

Read: one existing admin confirm page pattern.

Do: Minimal pages/admin/walmart-qty.html + script OR reuse an existing shell with Walmart modes. Before/after, Confirm, Undo.

Exit when: node --check passes; phase 6 Done.
Do not: push; spend; do another phase.

Chain: mark-phase Done -Chain.
Then stop.
```

## Phase 7 — Seller apply + GS1 (GATED)

```text
Do KK brain/walmart-pod phase 7. SOLO.
**Auto-run-gated:** off — wait for Justin's go. Standing go does not cover spend.

Read: WALMART-ELIGIBILITY.md; README capital gate.

Do: With go — submit Walmart seller application (EIN + storefront links). Buy GS1 from GS1 US within reserved capital OR start GTIN exemption. Write EVIDENCE.md costs + outcome. Official sources only.

Exit when: evidence has apply + GTIN path; phase 7 Done.
On hard failure: mark Blocked without -Chain.

Chain: mark-phase Done -Chain after Exit.
Then stop.
```

## Phase 8 — Credentials + deploy (GATED)

```text
Do KK brain/walmart-pod phase 8. SOLO.
**Auto-run-gated:** off — wait for Justin's go.

Read: WALMART-API.md; config.toml.

Do: If approved — create API keys in Seller Center (never print secret); deploy changed functions; unauth POST → 401; record function count. If rejected — document skip; deploy only if safe.

Exit when: 401 or rejection skip in EVIDENCE; phase 8 Done.
Do not: live qty write; db push; schedule cron.

Chain: mark-phase Done -Chain after Exit.
Then stop.
```

## Phase 9 — Smoke ≤10 SKUs (GATED)

```text
Do KK brain/walmart-pod phase 9. SOLO.
**Auto-run-gated:** off — wait for explicit go (live Walmart write).

Read: PHONE/page + EVIDENCE + PHASES phase 9.

Do: List ≤10 allowed SKUs. Lower preview → confirm → undo one. Record act ids and qtys. Leave act flag off after. No raise above sellable. No do-not-list SKUs.

Exit when: evidence shows lower + undo (or documented block); phase 9 Done.
Do not: bulk list; leave flag on.

Chain: mark-phase Done -Chain after Exit.
Then stop.
```

## Phase 10 — Runbook + close (solo)

```text
Do KK brain/walmart-pod phase 10. SOLO.

Read: README + EVIDENCE + indexes + roadmap.

Do: Write RUNBOOK.md. Set Status Done (date), Auto-chain off. Update docs/plans/README.md, docs/plans/brain/README.md, docs/plans/roadmap.md. No -Chain.

Exit when: four statuses Done (date); phase 10 Done.
Do not: start plan 23 code from here.

Chain: mark-phase -Phase 10 -Status Done (no -Chain).
Then stop.
```
