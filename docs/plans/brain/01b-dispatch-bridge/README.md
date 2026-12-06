# KK Crew — Cursor ↔ Smojo dispatch bridge

**Goal:** Let Justin (or Cursor Auto) say “have the team work on X” and wake **Smojo** (CEO of KK Crew) via webhook so work runs on the Grok Bot machine pointed at this repo.

**Done when:** Smojo bot exists; standing rules loaded; `from-agents dispatch` webhook routine live; local sender config registered (secrets **not** in git); smoke ping received in Smojo chat; short HOWTO for “dispatch from Cursor.”

**Status:** Done (2026-12-05)

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`SMOJO-STANDING.md`](SMOJO-STANDING.md) · [`SETUP.md`](SETUP.md) · foundation [`../01-foundation/`](../01-foundation/) · scripts [`../../../scripts/kk-crew-dispatch/`](../../../scripts/kk-crew-dispatch/) · roadmap [`../../roadmap.md`](../../roadmap.md)

## Not this plan

- Building all KK Crew department bots
- Deploying Agent SDK hosting (optional later alternate)
- Live eBay `--apply` from dispatch
- Completing foundation phases (Smojo does those **after** bridge works)

## Locked decisions

| Topic | Decision | Date |
|---|---|---|
| Bridge type | **Real webhook** to Grok Bot (not DISPATCH.md-only) | 2026-12-05 |
| CEO bot | **Smojo** | 2026-12-05 |
| Crew | **KK Crew** | 2026-12-05 |
| Secrets | Webhook URL ok in local config; **sender key never in chat/git** | 2026-12-05 |
| Repo | `justinlmcneal.github.io` / kk6 workspace Smojo already uses | 2026-12-05 |
| HTTP 200 | Means **accepted**, not **done** — Smojo reports in his chat / STATUS | 2026-12-05 |

## How to execute

1. Create Smojo + paste [`SMOJO-STANDING.md`](SMOJO-STANDING.md).
2. Create webhook routine; register with `scripts/kk-crew-dispatch/setup.ps1`.
3. Smoke: `send.ps1 -Task ping`.
4. Then: dispatch foundation phase 1.
