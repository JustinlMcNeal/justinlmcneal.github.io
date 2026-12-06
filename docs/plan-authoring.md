# Plan authoring — one-and-done (required)

**Hard rule for every new or rebuilt KK plan.** Do not ship a thin 5–6 row phase table and wait for the owner to say “expand it.” Expand it in the **planning** pass before implementation starts.

Cursor: [`.cursor/rules/plans.mdc`](../.cursor/rules/plans.mdc). Planning SOP: [`planning-sop.md`](planning-sop.md). Template: [`plans/_template/`](plans/_template/). Parallel: [`parallel-chats.md`](parallel-chats.md).

---

## When this applies

| Event | Required action |
|---|---|
| Creating `docs/plans/<domain>/NN-kebab/` (or `NNa-kebab/` side plan) | Author full README + **wave-based** PHASES + full PROMPTS in the same planning effort |
| Owner says a plan is “ready to start” but PHASES is thin | **Expand first** (planning chat) — do not implement against a stub table |
| Adding a major new milestone to the roadmap | New folder under the right domain; same authoring bar |
| Side plan the owner names | Same bar if it will have PHASES |
| Small bug fix / one-file tweak | No new plan — use [`todo.md`](todo.md) / [`todoPersonal.md`](todoPersonal.md) or an existing Active phase |

---

## Required plan shape

Every **new** plan folder must have:

1. **`README.md`** — Goal, Done when, Status, Links, Not this plan, Locked decisions, Parallel note, How to execute
2. **`PHASES.md`** — Waves + Parallel column + Depends / Do / Exit / Do not / Status; suggested multi-chat pairs; solo list
3. **`PROMPTS.md`** — One paste-ready block per phase (including `solo` callouts)

Optional: `EVIDENCE.md`, research notes, inventories, profit matrices.

Historical Done plans need not gain PHASES/PROMPTS retroactively.

---

## One-and-done bar (no phase max)

- **No maximum phase count.** Prefer more small phases over fuzzy mega-phases.
- Cover the full path to Done when: prep → build → prove → docs/handoff → audit/freeze → close (as needed for the work).
- Include **parallel groups** and mark shared-file work `solo`.
- Include **security / RLS / marketplace apply** callouts when Edge, schema, or live eBay/Amazon writes change.
- Include **evidence / smoke / query gate** when claiming ops outcomes (sales, ads, stock).
- Include **close** that sets plan README Status **and** top `docs/plans/README.md` **and** domain README Status to `Done (date)` (and reopen to `Active` if planning later adds phases).
- **Exit** must be checkable. If Exit is fuzzy, fix PHASES in planning — do not implement.

Thin tables like “1 schema · 2 UI · 3 ship” are **not** done. Expand before Active implementation.

---

## Planning vs implementation

```text
1. Copy plans/_template/ → plans/<domain>/NN-kebab/ or NNa-kebab/
2. Planning: write wave PHASES (one-and-done) + README locks + full PROMPTS
3. Roadmap / domain index / top index; promote Active when owner starts
4. Implementation: one phase per chat (max 3 when Parallel allows)
```

Planning chat may edit PHASES/PROMPTS/README/roadmap/index notes. It must **not** implement feature code or run marketplace `--apply` / live mutations unless the owner explicitly spikes a named phase.

---

## Checklist before calling a new plan “ready”

- [ ] Folder under the correct domain + roadmap note (or owner-named side plan)
- [ ] README with outs + locked decisions
- [ ] PHASES has waves, Parallel, solo, suggested pairs (up to 3 chats)
- [ ] PROMPTS has every phase block
- [ ] Security / live-marketplace risk called out where relevant
- [ ] Close phase marks plan README + top index + domain index Status Done

If any box is unchecked, stay in planning — do not ask the owner to “remind you to expand.”
