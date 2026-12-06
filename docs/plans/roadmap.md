# Plans roadmap

Cross-domain priority order for KK. Plan folders live under `docs/plans/<domain>/`. Index: [`README.md`](README.md).

| # | Domain | Plan | Status | Notes |
|---|---|---|---|---|
| 1 | ebay | [`01-bundles`](ebay/01-bundles/) | Done (2026-12-05) | Dedicated 2-packs + tighten buy-2; lift multi-item share / profit per sale |
| 2 | brain | [`01-foundation`](brain/01-foundation/) | Done (2026-12-05) | KK Brain vision/locks/architecture/SKU score/marketing context → Pulse handoff (docs only) |
| 2b | brain | [`01b-dispatch-bridge`](brain/01b-dispatch-bridge/) | Done (2026-12-05) | Cursor ↔ Smojo webhook bridge so Auto can dispatch KK Crew |
| 3 | brain | [`02-ebay-pulse`](brain/02-ebay-pulse/) | Parked (email) | eBay/Brain Pulse v1 — deployed; admin preview verified; email delivery waits for web-app notifications (owner decision 2026-12-05) |
| 4 | brain | [`03-notifications`](brain/03-notifications/) | Active | Admin bell for daily Pulse items (replaces parked email). Phases 1-5 Done; close waits on first 7 AM ET cron run (2026-12-06) + signed-in bell check |
| 5 | brain | [`04-safe-acts`](brain/04-safe-acts/) | Active | Approve lower-only eBay qty fixes from the bell (audit + undo + cap). Planning done; Auto-chain on; live phases 6-7 gated |

## Active now

- brain: [`03-notifications`](brain/03-notifications/) — Active; open owner steps in [`EVIDENCE.md`](brain/03-notifications/EVIDENCE.md). [`02-ebay-pulse`](brain/02-ebay-pulse/) stays parked (email).

## Later (not folders yet)

- ebay: ad-rate revert / winter hat rates (ops follow-up from growth plan)
- ebay: catalog growth / Terapeak parcel items
- amazon: pause remains in [`../ops/amazon-sp-api-pause.md`](../ops/amazon-sp-api-pause.md) until ~$150 combined fiscal gate
- social/creative: Higgsfield-class (or better) after ~$200 gate
- web/ops: **expenses page rework** (categories, receipt photo, optional Plaid/DCCU, mileage prompts) — separate from Brain
- inventory / web: open when a milestone needs PHASES

## Context (not roadmap rows)

- Historical eBay ops narrative: [`../ops/ebay-growth-plan.md`](../ops/ebay-growth-plan.md) — bundles execution was [`ebay/01-bundles`](ebay/01-bundles/).
- Brain foundation (done): [`brain/01-foundation/`](brain/01-foundation/) · handoff [`brain/01-foundation/HANDOFF.md`](brain/01-foundation/HANDOFF.md).
