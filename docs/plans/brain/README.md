# Brain plans

Cross-channel “KK Brain” — automation foundation, channel pods, fiscal gates, SKU scoring, and ops dashboards. Not tied to a single marketplace.

Top index: [`../README.md`](../README.md). Roadmap: [`../roadmap.md`](../roadmap.md).

| Path | Status | What |
|---|---|---|
| [`01-foundation/`](01-foundation/) | Done (2026-12-05) | Vision, locks, architecture, scoring/revive, marketing context, Pulse handoff — **docs only** · [`HANDOFF.md`](01-foundation/HANDOFF.md) |
| [`01b-dispatch-bridge/`](01b-dispatch-bridge/) | Done (2026-12-05) | Cursor ↔ **Smojo** webhook bridge (KK Crew) · [`SETUP.md`](01b-dispatch-bridge/SETUP.md) · [`SMOKE.md`](01b-dispatch-bridge/SMOKE.md) |
| [`02-ebay-pulse/`](02-ebay-pulse/) | Parked (email) | eBay/Brain Pulse v1 — [`RUNBOOK.md`](02-ebay-pulse/RUNBOOK.md) · `brain-ebay-pulse` deployed; preview verified; delivery waits for web-app notifications |
| [`03-notifications/`](03-notifications/) | Active | Web-app notifications (admin bell) for Pulse items · [`EVIDENCE.md`](03-notifications/EVIDENCE.md) · live except first 7 AM ET cron run + bell check |
| [`04-safe-acts/`](04-safe-acts/) | Active | Safe acts from the bell: lower-only eBay qty sync with Confirm, audit log, Undo, 10/day cap · phases 6-7 gated for owner |

**Status** values: `Not started` · `Active` · `Paused` · `Done (YYYY-MM-DD)`. Keep in sync with the top index and each plan README — [`.cursor/rules/plans.mdc`](../../../.cursor/rules/plans.mdc).

## Chat slug

`Do KK brain/<kebab> phase N` — example: `Do KK brain/foundation phase 1`.
