# \<Plan name\> — phases

Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md). Aim for **3–5 chunky phases**. Never cut migrations, RLS, tests, or Exit checks to save tokens.

**Parallel:** up to **3** chats. Same **Parallel** letter = OK if Depends met and primary files differ. `solo` = alone.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | _(core / schema)_ | Not started | — | solo | | | |
| 2 | _(wiring / UI)_ | Not started | 1 | solo | | | |
| 3 | _(tests / verify)_ | Not started | 2 | solo | | | |
| 4 | _(gated live flip + close)_ | Not started | 3 | solo | Mark plan README + top + domain index Status Done (date); roadmap synced if any | Plan + indexes Status Done | Start next plan’s code |

Use more phases only when a genuinely massive multi-system plan needs natural milestones or parallel waves.

---

## Phase 1 — _(title)_

**Goal:** …

**Target files:** …

**Do not:** …

**Exit check:** …

## Phase 2 — _(title)_

**Goal:** …

**Target files:** …

**Do not:** …

**Exit check:** …

## Phase 3 — _(title)_

**Goal:** …

**Target files:** …

**Do not:** …

**Exit check:** …

## Phase 4 — _(title)_

**Goal:** …

**Target files:** …

**Do not:** …

**Exit check:** …

## Status values

`Not started` · `In progress (checkpoint: <what's done>; next: <what's left>)` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`

## Notes

- If a chunky phase grows long enough that context bloat would waste tokens, stop at a clean green checkpoint and set Status to `In progress (checkpoint: …)` — never `Done` until the full Exit check passes.
- Shared indexes / Cursor rules / shared order-discount campaigns: prefer `solo`.
- `next.ps1` reads this table and each `## Phase N` section. Do not add `PROMPTS.md`.
