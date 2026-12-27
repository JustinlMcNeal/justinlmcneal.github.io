# Planning-chat SOP

How a **planning chat** authors and refreshes plans. **Required bar:** [`plan-authoring.md`](plan-authoring.md). Plans index: [`plans/README.md`](plans/README.md). Cursor: [`.cursor/rules/plans.mdc`](../.cursor/rules/plans.mdc).

## Hard rules

1. **Planning chat never implements** feature / page / Edge / migration / live marketplace `--apply` code.
2. **New or stub plans must be expanded** to the lean 2-file bar in [`plan-authoring.md`](plan-authoring.md) **without waiting for the owner to ask.** A thin table with fuzzy Exit checks is incomplete.
3. **`PHASES.md` must cover every phase** (table row + `## Phase N` Goal, Target files, Do not, Exit check) before implementation starts. **Do not create `PROMPTS.md` for a new or rebuilt plan.**

```text
Planning  →  expand README (≤ ~5 KB) + PHASES (table + ## Phase N specs)  →  stop
Implement →  “Do KK <domain>/<kebab> phase N”  →  Exit true → Done → stop
```

## When to open a planning chat

| Situation | Action |
|---|---|
| New plan from `_template/` or roadmap | Fill concise README + PHASES (3–5 chunky phases, table + `## Phase N` specs). No `PROMPTS.md`. |
| Existing plan is thin / “ready to start” | Tighten PHASES first; then owner promotes Active |
| PHASES rows added/split/renamed | Refresh the matching `## Phase N` sections; if the plan was Done, flip plan README + top + domain index Status back to `Active` |
| Owner asks to rebuild an old 3-file plan | Fold every PROMPTS requirement into PHASES, then remove `PROMPTS.md`. Keep `next.ps1` able to dispatch (it reads `## Phase N` when `PROMPTS.md` is absent). |
| Implementer finds Exit fuzzy | Stop implementing; return to planning to fix PHASES |

## Source of truth

| File | Owns |
|---|---|
| **`plan-authoring.md`** | Required shape for every new or rebuilt plan |
| **`PHASES.md`** | Waves, Parallel, Depends, Do, Exit, Do not, Status, and per-phase specs |
| **`README.md`** | Goal, done-when, Locked decisions, outs, Auto-chain / Gated metadata |
| **`PROMPTS.md`** | Legacy only. Existing 3-file plans stay valid for `next.ps1`. |

If a leftover PROMPTS block and PHASES disagree, **fix PHASES** (PHASES is the spec).

## Author / expand procedure

1. Read [`plan-authoring.md`](plan-authoring.md) + related ops/feature docs.
2. Write 3–5 chunky PHASES covering prep → build → prove → docs → gated live flip / close as needed. Do not cut migrations, RLS, tests, or Exit checks to save tokens.
3. Add Parallel letters + `solo` list. `next.ps1` may batch up to 5 consecutive non-gated, non-parallel phases.
4. Lock decisions in README (≤ ~5 KB; do not repeat phase specs).
5. Write every `## Phase N` section (Goal, Target files, Do not, Exit check).
6. Update `roadmap.md` + top `plans/README.md` + domain README when applicable.
7. **Stop.** Do not implement.

## Spec quality bar

- One phase → one `## Phase N` section.
- Exit checkable; if fuzzy, fix PHASES first.
- Do not bake Locked-decision reopenings into phase specs.
- Keep specs tight; point at docs instead of restating whole ops docs.
- Mid-phase checkpoint: see `plans.mdc`. Never mark Done until the full Exit check passes.

## Allowed vs forbidden in planning

| Allowed | Forbidden |
|---|---|
| `docs/plans/**`, plan-authoring, phase-dod, parallel-chats | Feature / Edge / migration / live marketplace apply |
| Combining micro-phases into 3–5 chunky phases without dropping rigor | Leaving a stub table for the owner to “remind you” |
| Aligning `## Phase N` specs to the table | Marking implementation Done without an implementer Exit |
| Dry-run / read-only queries for planning facts | `--apply` listing, ad, or discount mutations |

## After the plan is ready

Owner promotes Active (or says “Do KK \<domain\>/\<kebab\> phase N”). Max **three** implementation chats when Parallel allows — [`parallel-chats.md`](parallel-chats.md). Dispatch may batch consecutive non-gated phases into one wake.
