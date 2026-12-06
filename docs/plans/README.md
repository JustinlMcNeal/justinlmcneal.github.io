# Plans

Where we plan cross-project work for KK. Feature/ops detail can still live under `docs/pages/`, `docs/ops/`, and `docs/ebayAPI/`; small follow-ups still go in [`../todo.md`](../todo.md) / [`../todoPersonal.md`](../todoPersonal.md).

| Path | Status | What |
|---|---|---|
| [`roadmap.md`](roadmap.md) | — | Ranked priorities across domains. Read this first. |
| [`../plan-authoring.md`](../plan-authoring.md) | — | **Required** one-and-done bar for every new/rebuilt plan (no phase max). |
| [`_template/`](_template/) | — | **Not a plan** — copy into a domain folder to start a new numbered plan (then expand). |
| [`brain/`](brain/) | — | Cross-channel KK Brain (automation foundation, pods, fiscal gates) |
| [`brain/01-foundation/`](brain/01-foundation/) | Done (2026-12-05) | Vision, locks, architecture, SKU score/revive, marketing context, Pulse handoff — **docs only** · [`HANDOFF.md`](brain/01-foundation/HANDOFF.md) |
| [`brain/01b-dispatch-bridge/`](brain/01b-dispatch-bridge/) | Done (2026-12-05) | Cursor ↔ Smojo (KK Crew) webhook dispatch · [`SETUP.md`](brain/01b-dispatch-bridge/SETUP.md) |
| [`brain/02-ebay-pulse/`](brain/02-ebay-pulse/) | Parked (email) | eBay/Brain Pulse v1 — [`RUNBOOK.md`](brain/02-ebay-pulse/RUNBOOK.md) · `brain-ebay-pulse` deployed; preview verified; delivery waits for web-app notifications |
| [`brain/03-notifications/`](brain/03-notifications/) | Active | Web-app notifications (admin bell) · [`EVIDENCE.md`](brain/03-notifications/EVIDENCE.md) · live except first 7 AM ET cron run + bell check |
| [`brain/04-safe-acts/`](brain/04-safe-acts/) | Active | One-click, lower-only eBay qty fixes from the admin bell, with audit + undo + 10/day cap · phases 6-7 gated for owner |
| [`ebay/`](ebay/) | — | eBay marketplace plans |
| [`ebay/01-bundles/`](ebay/01-bundles/) | Done (2026-12-05) | Dedicated 2-packs + tighten buy-2 discounts to lift multi-item / profit-per-sale · [`PHASES.md`](ebay/01-bundles/PHASES.md) · [`PROMPTS.md`](ebay/01-bundles/PROMPTS.md) |

**Status** = whole plan finished or not. Values: `Not started` · `Active` · `Paused` · `Done (YYYY-MM-DD)`. Agents keep this column in sync (close phase + reopen when new phases land) — see [`.cursor/rules/plans.mdc`](../../.cursor/rules/plans.mdc) → Index status.

## Naming

- Domains: `brain/`, `ebay/`, `amazon/`, `web/`, `inventory/`, `ops/` (add a domain README when the first plan lands).
- Plan folders: **`NN-kebab/`** matching the roadmap row, or **`NNa-kebab/`** for side plans (letters `a`, `b`, …).
- `_template/` stays unnumbered and is not a plan.
- Chat slug: “Do KK **\<domain\>/\<kebab\>** phase N” (example: `ebay/bundles phase 1`, folder `ebay/01-bundles/`).

## How a plan works

1. One milestone → one folder under `docs/plans/<domain>/`.
2. **Planning expands first** to the one-and-done bar ([`../plan-authoring.md`](../plan-authoring.md)) — waves, Parallel/solo, prove/docs/freeze/close, **full PROMPTS**. No thin stubs; **no phase maximum**.
3. Every **new** plan has:
   - **`README.md`** — goal, done-when, status, Locked decisions / Decisions
   - **`PHASES.md`** — start → 100% complete (wave-based)
   - **`PROMPTS.md`** — paste-ready prompts for every phase
4. Historical Done plans need not gain PHASES/PROMPTS retroactively.
5. Owner-named **side plans** may run beside the Active roadmap row.
6. Tiny follow-ups may stay in todo docs without a new folder.

## Chat workflow

```text
Chat A — planning only
  New/stub plan → expand PHASES (one-and-done) + full PROMPTS
  or “refresh prompts for plan X”
  → no implementation

Chat B / C / D — up to three implementation chats
  “Do KK <domain>/<kebab> phase N”
  → only if PHASES Parallel groups allow the set
  → each chat: README + that PHASES row (+ PROMPTS)
  → Exit true → mark Done → stop (do not chain phases in one chat)
```

Rules:

- **Agents expand plans automatically** when creating or starting a stub — do not wait to be asked.
- **One phase per implementation chat.** Max **three** when Parallel allows. Never parallel a `solo` phase. Full rules: [`../parallel-chats.md`](../parallel-chats.md).
- Do not reopen **Locked decisions** / **Decisions**.
- If Exit is fuzzy: stop and fix PHASES in planning — no bypass.
- When a plan is Done, mark **Status** in this README, the domain README, and the plan’s README; also `roadmap.md` if it has a roadmap row.
- If a Done plan later gains new PHASES, planning flips Status back to `Active` in the same pass.
- Phase Definition of Done: [`../phase-dod.md`](../phase-dod.md).
- Planning-chat SOP: [`../planning-sop.md`](../planning-sop.md).
- Authoring: [`../plan-authoring.md`](../plan-authoring.md).
- Cursor rule: [`.cursor/rules/plans.mdc`](../../.cursor/rules/plans.mdc).

## Rules for plan files

- One plan per folder. One PHASES status table.
- Plans say what and why. How-to detail goes in the ops/feature/page doc the work touches.
- Keep each file under ~300 lines so an agent can read it in one pass. Split a long table into its own file.
