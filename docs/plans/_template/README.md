# \<Plan name\>

Copy this folder to `docs/plans/<domain>/NN-kebab/` (roadmap row) or `docs/plans/<domain>/NNa-kebab/` (side plan under that row). **Before implementation:** expand to the lean 2-file bar in [`../../plan-authoring.md`](../../plan-authoring.md) — do not leave a thin stub. **Do not add `PROMPTS.md`.**

**Goal:** _(one sentence)_

**Done when:** _(testable close criteria — every PHASES row Done)_

**Status:** Not started · Active · Paused · Done _(date)_

**Auto-chain:** off
**Gated phases:** none

_(Set Auto-chain to `on` to let `scripts/kk-crew-dispatch/next.ps1` dispatch eligible phases. List phase numbers under Gated phases for anything with live impact: DB apply, deploy, cron, spend, marketplace writes. Keep each on its own line, starting at the line start.)_

**Links:** [`PHASES.md`](PHASES.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md) · roadmap [`../../roadmap.md`](../../roadmap.md) · domain index [`../README.md`](../README.md) · top index [`../../README.md`](../../README.md)

> Paths assume copy target `docs/plans/<domain>/<NN-kebab>/`. Adjust if the domain depth differs.

## Not this plan

- _(outs)_

## Locked decisions

| Topic | Decision | Date |
|---|---|---|
| Parallel | Up to 3 chats when PHASES Parallel allows; `solo` never shares | |
| Surface | _(admin / Edge / schema / eBay / Amazon / assets)_ | |

## How to execute

1. Planning: concise README (≤ ~5 KB) + [`PHASES.md`](PHASES.md) with table and `## Phase N` specs per [`../../../plan-authoring.md`](../../../plan-authoring.md). No `PROMPTS.md`.
2. If cross-domain priority, add/update [`../../roadmap.md`](../../roadmap.md). Side plans OK without a new roadmap number.
3. Promote Active when starting.
4. “Do KK \<domain\>/\<kebab\> phase N” — work the assigned phase(s). `next.ps1` may batch up to 5 consecutive non-gated phases.
5. Mark Done only when Exit is true; then stop. Mid-phase checkpoint per `plans.mdc` if a long phase would bloat context.
6. Close phase marks indexes Done when applicable; does not start the next plan’s code.
