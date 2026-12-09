# KK Brain — eBay Pulse v1

**Goal:** Ship an actionable eBay/Brain Pulse: sense → propose (email) → optional bounded safe acts — using foundation locks. No empty digests; fire when there’s something to do.

**Done when:** Pulse can detect the v1 theme set, email Justin with propose-first packages, honor do-not-list / soft profit / revive-before-end, and a short ops runbook exists. Live price/end `--apply` stays propose-only unless a later phase + owner trust unlocks it.

**Status:** Parked (updated 2026-12-08 by plan 11 phase 12). Function deployed; admin preview verified. Delivery is now **admin Web Push** (plan [`11-push-and-chat`](../11-push-and-chat/EVIDENCE.md)): phase 11 smoke sent 1 admin push (sent = 1, failed = 0), so `brain_settings.email_fallback` is **false** and Pulse `mode:"send"` email is off (helper kept; set `email_fallback` true via `settings_update` to re-enable). Stays Parked: this plan's Done-when (email packages + ops runbook sign-off) is not met as written. See [`RUNBOOK.md`](RUNBOOK.md).

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · scope [`../01-foundation/PULSE-V1-SCOPE.md`](../01-foundation/PULSE-V1-SCOPE.md) · handoff [`../01-foundation/HANDOFF.md`](../01-foundation/HANDOFF.md) · bridge [`../01b-dispatch-bridge/`](../01b-dispatch-bridge/) · roadmap [`../../roadmap.md`](../../roadmap.md)

## Not this plan

- Competitor scrape-to-reprice
- Amazon / Social / Higgsfield / SP-API spend
- Admin Brain UI build
- Auto-end listings
- Expenses / Plaid / mileage
- Extra KK-site daily digests
- Reopening foundation locks

## Locked decisions (inherited + Pulse-specific)

| Topic | Decision | Date |
|---|---|---|
| Scope source | Foundation [`PULSE-V1-SCOPE.md`](../01-foundation/PULSE-V1-SCOPE.md) | 2026-12-05 |
| Mode v1 | Read / **propose** first; safe acts only when a phase unlocks them | 2026-12-05 |
| Notify | Email `mcneal.justin99@gmail.com`; timezone copy **US Eastern** | 2026-12-05 |
| Cadence | Anytime trigger; **no empty** emails | 2026-12-05 |
| Price / end | **Propose-only** until trusted | 2026-12-05 |
| Ban risk | #1 — no scrape-to-reprice; prefer APIs / first-party data | 2026-12-05 |
| Parallel | Up to 3 chats when PHASES allows; one phase per job; prefer wave dispatch | 2026-12-05 |
| Operator browser | Prefer **Edge** for dashboards / OAuth | 2026-12-05 |

## Parallel chats

```text
OK:   Same Parallel letter, Depends met, different primary files (up to 3) — prefer wave together
NOT:  solo + anything; one job chaining multiple phases; shared-file edits
```

## How to execute

1. Planning expanded PHASES + PROMPTS (this folder).
2. Promote Active on phase 1.
3. `Do KK brain/ebay-pulse phase N` — one phase per chat; dispatch parallel-safe waves as separate jobs.
4. Mark Done only when Exit is true; then stop that job.
