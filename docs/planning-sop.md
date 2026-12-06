# Planning-chat SOP

How a **planning chat** authors and refreshes plans. **One-and-done bar:** [`plan-authoring.md`](plan-authoring.md). Plans index: [`plans/README.md`](plans/README.md). Cursor: [`.cursor/rules/plans.mdc`](../.cursor/rules/plans.mdc).

## Hard rules

1. **Planning chat never implements** feature / page / Edge / migration / live marketplace `--apply` code.
2. **New or stub plans must be expanded** to the one-and-done bar in [`plan-authoring.md`](plan-authoring.md) **without waiting for the owner to ask.** Thin 5–6 phase tables are incomplete.
3. **PROMPTS.md** must cover every PHASES row before implementation starts.

```text
Planning  →  expand PHASES (waves/Parallel) + README locks + full PROMPTS  →  stop
Implement →  “Do KK <domain>/<kebab> phase N”  →  Exit true → Done → stop
```

## When to open a planning chat

| Situation | Action |
|---|---|
| New plan from `_template/` or roadmap | Fill README + **wave** PHASES + **full** PROMPTS (one-and-done) |
| Existing plan is thin / “ready to start” | Expand PHASES+PROMPTS first; then owner promotes Active |
| PHASES rows added/split/renamed | Refresh matching PROMPTS blocks; if the plan was Done, flip plan README + top + domain index Status back to `Active` |
| Owner asks “write prompts for plan X” | PHASES is source of units; PROMPTS is paste layer — expand if thin |
| Implementer finds Exit fuzzy | Stop implementing; return to planning to fix PHASES/PROMPTS |

## Source of truth

| File | Owns |
|---|---|
| **`plan-authoring.md`** | Required shape for every new plan (no phase max) |
| **`PHASES.md`** | Waves, Parallel, Depends, Do, Exit, Do not, Status |
| **`PROMPTS.md`** | Paste-ready one block per phase |
| **`README.md`** | Goal, done-when, Locked decisions, execute |

If PROMPTS and PHASES disagree, **fix PROMPTS** (or fix PHASES first).

## Author / expand procedure

1. Read [`plan-authoring.md`](plan-authoring.md) + related ops/feature docs.
2. Write wave-based PHASES covering prep → build → prove → docs → freeze/close as needed.
3. Add Parallel letters + suggested pairs (up to 3) + solo list.
4. Lock decisions in README.
5. Write every PROMPTS block (opener, Read, Do, Exit, Do not, Stop; mark SOLO when needed).
6. Update `roadmap.md` + top `plans/README.md` + domain README when applicable.
7. **Stop.** Do not implement.

## Prompt quality bar

- One phase → one block → one fresh chat.
- Exit checkable; if fuzzy, fix PHASES first.
- Do not bake Locked-decision reopenings into prompts.
- Keep prompts short; point at docs instead of restating whole ops docs.

## Allowed vs forbidden in planning

| Allowed | Forbidden |
|---|---|
| `docs/plans/**`, plan-authoring, phase-dod, parallel-chats | Feature / Edge / migration / live marketplace apply |
| Splitting/adding PHASES to meet one-and-done | Leaving a stub table for the owner to “remind you” |
| Aligning PROMPTS to PHASES | Marking implementation Done without an implementer Exit |
| Dry-run / read-only queries for planning facts | `--apply` listing, ad, or discount mutations |

## After prompts are ready

Owner promotes Active and pastes prompts (or says “Do KK \<domain\>/\<kebab\> phase N”). Max **three** implementation chats when Parallel allows — [`parallel-chats.md`](parallel-chats.md).
