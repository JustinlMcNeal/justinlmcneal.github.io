# \<Plan name\>

Copy this folder to `docs/plans/<domain>/NN-kebab/` (roadmap row) or `docs/plans/<domain>/NNa-kebab/` (side plan under that row). **Before implementation:** expand to the one-and-done bar in [`../../plan-authoring.md`](../../plan-authoring.md) — do not leave a thin stub.

**Goal:** _(one sentence)_

**Done when:** _(testable close criteria — every PHASES row Done)_

**Status:** Not started · Active · Paused · Done _(date)_

**Auto-chain:** off
**Gated phases:** none

_(Set Auto-chain to `on` to let `scripts/kk-crew-dispatch/next.ps1` dispatch each eligible phase as its own job. List phase numbers under Gated phases for anything with live impact: DB apply, deploy, cron, spend, marketplace writes. Keep each on its own line, starting at the line start.)_

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md) · roadmap [`../../roadmap.md`](../../roadmap.md) · domain index [`../README.md`](../README.md) · top index [`../../README.md`](../../README.md)

> Paths assume copy target `docs/plans/<domain>/<NN-kebab>/`. Adjust if the domain depth differs.

## Not this plan

- _(outs)_

## Locked decisions

| Topic | Decision | Date |
|---|---|---|
| Parallel | Up to 3 chats when PHASES Parallel allows; `solo` never shares | |
| Surface | _(admin / Edge / schema / eBay / Amazon / assets)_ | |

## Parallel chats

```text
OK:   Same Parallel letter, Depends met, different primary files (up to 3 chats)
NOT:  solo + anything; shared-file edits; fourth chat; chaining phases
```

See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## How to execute

1. Planning: wave-based [`PHASES.md`](PHASES.md) + full [`PROMPTS.md`](PROMPTS.md) per [`../../../plan-authoring.md`](../../../plan-authoring.md).
2. If cross-domain priority, add/update [`../../roadmap.md`](../../roadmap.md). Side plans OK without a new roadmap number.
3. Promote Active when starting.
4. “Do KK \<domain\>/\<kebab\> phase N” — one phase per chat (max three when Parallel allows).
5. Mark Done only when Exit is true; then stop.
6. Close phase marks indexes Done when applicable; does not start the next plan’s code.
