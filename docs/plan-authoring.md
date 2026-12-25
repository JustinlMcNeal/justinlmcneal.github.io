# Plan authoring — lean 2-file bar (required)

**Hard rule for every new or rebuilt KK plan.** Keep plans lean (no 3-way duplication across giant docs) while preserving full engineering rigor — **never cut corners**.

Cursor: [`.cursor/rules/plans.mdc`](../.cursor/rules/plans.mdc). Planning SOP: [`planning-sop.md`](planning-sop.md). Template: [`plans/_template/`](plans/_template/). Parallel: [`parallel-chats.md`](parallel-chats.md).

---

## When this applies

| Event | Required action |
|---|---|
| Creating `docs/plans/<domain>/NN-kebab/` (or `NNa-kebab/` side plan) | Author concise `README.md` (≤ ~5 KB) + full `PHASES.md` (table + `## Phase N` specs) in the same planning pass — **no `PROMPTS.md`** |
| Owner says a plan is “ready to start” but PHASES has fuzzy Exit checks | **Tighten first** (planning chat) — do not implement against vague Exit criteria |
| Adding a major new milestone to the roadmap | New folder under the right domain; same 2-file bar |
| Small 1–2 file fix or tiny tweak | **Skip the plan folder** — execute directly or log in [`todo.md`](todo.md) / [`todoPersonal.md`](todoPersonal.md) |

---

## Required plan shape (2-file format)

Every **new** plan folder must have **two files**:

1. **`README.md` (concise, ≤ ~5 KB)** — Goal, Done when, Status, Auto-chain / Gated metadata, Architecture & key decisions, Locked rules, Not this plan. **Do not repeat phase-by-phase specs here.**
2. **`PHASES.md`** — Phase table (Waves/Parallel/Depends/Do/Exit/Do not/Status) **plus** per-phase `## Phase N` sections below the table with tight **Goal, Target files, Do not, and Exit check**.

**No `PROMPTS.md` for new plans.** Existing 3-file plans that already have `PROMPTS.md` remain valid and supported by `next.ps1`.

Optional: `EVIDENCE.md`, research notes, inventories, profit matrices.

---

## Phase sizing without cutting corners

- **Aim for 3–5 chunky phases** on standard plans (e.g., Core/Schema → Wiring/UI → Tests/Verify → Gated Live Flip) instead of 8–12+ micro-phases.
- Use more phases only when a genuinely massive multi-system plan needs natural milestones or parallel waves.
- **Never cut corners:** fewer phases reduces ceremony and token waste, **never** quality. Every phase must deliver the exact same code quality, edge-case coverage, migrations, safety guards, tests, and verifiable Exit checks as a larger phase breakdown.
- Cover the full path to Done when: build → prove/tests → docs/handoff → gated live flip / close (as needed for the work).
- Include **parallel groups** when independent work can run side-by-side, and mark shared-file or gated work `solo`.
- Include **security / RLS / marketplace apply** callouts when Edge, schema, or live eBay/Amazon writes change.
- Include **evidence / smoke / query gate** when claiming ops outcomes (sales, ads, stock).
- Include **close** that sets plan README Status **and** top `docs/plans/README.md` **and** domain README Status to `Done (date)` (and reopen to `Active` if planning later adds phases).
- **Exit** must be checkable. If Exit is fuzzy, fix `PHASES.md` in planning — do not implement.

---

## Planning vs implementation

```text
1. Create plans/<domain>/NN-kebab/ (README.md ≤ ~5 KB + PHASES.md with ## Phase N specs)
2. Update roadmap / domain index / top index; promote Active when owner starts
3. Implementation: work assigned phase(s) (Cursor IDE: named phase; next.ps1: up to 5 consecutive non-gated phases per wake, or up to 3 parallel jobs per wave)
```

Planning chat may edit `README.md` / `PHASES.md` / `roadmap.md` / index notes. It must **not** implement feature code or run marketplace `--apply` / live mutations unless the owner explicitly spikes a named phase.
- **Mid-phase checkpoint (long phases only):** Normal phases finish in one chat/wake. If a chunky phase grows long enough that context bloat would waste tokens, stop at a clean green checkpoint (code compiles/tests pass so far), update that `PHASES.md` row's Status to `In progress (checkpoint: <what's done>; next: <what's left>)` — **never** `Done` until the full Exit check passes — and let a fresh chat pick up from that checkpoint. Do **not** pass `-Chain` on a checkpoint stop.

---

## Checklist before calling a new plan “ready”

- [ ] Folder under the correct domain + roadmap/index row updated
- [ ] `README.md` is concise (≤ ~5 KB) with outs + locked decisions (no duplicated phase specs)
- [ ] `PHASES.md` has phase table (3–5 chunky phases unless genuinely massive), Parallel/`solo`, and `## Phase N` sections with Goal, Target files, Do not, and checkable Exit
- [ ] No separate `PROMPTS.md` created for the new plan
- [ ] Security / live-marketplace risk called out where relevant
- [ ] Close phase marks plan README + top index + domain index Status Done
