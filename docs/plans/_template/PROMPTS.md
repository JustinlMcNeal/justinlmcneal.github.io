# \<Plan name\> — prompts

Filled by a **planning chat** only. **Every** PHASES row needs a block. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md). SOP: [`../../../planning-sop.md`](../../../planning-sop.md).

One block → one **fresh** implementation chat. Up to three if Parallel allows.

---

## Phase 1 — Promote + checklist (solo)

```text
Do KK <domain>/<kebab> phase 1. SOLO chat.

Read: docs/plans/<domain>/<plan>/README.md + PHASES.md (phase 1) + docs/plans/roadmap.md + docs/plans/README.md (+ domain README).

Do: Mark roadmap Active if this plan has a row. Mark top docs/plans/README.md and domain README Status Active (and plan README) if still Not started. Confirm outs / locked decisions. No feature code; no live marketplace --apply.

Exit when: indexes + plan Status Active (or already Active); phase 1 Done.
Do not: implement feature work; chain phase 2 in this chat.
Stop.
```

## Phase N — _(title)_

```text
Do KK <domain>/<kebab> phase N.

Read: README + PHASES phase N only (+ docs the Do names).

Do: …
Exit when: …
Do not: … ; do not chain the next phase.
Stop.
```

_(Repeat for every PHASES row. Mark `SOLO chat` when Parallel is solo.)_

---

## Phase N — Indexes + plan close (solo)

```text
Do KK <domain>/<kebab> phase N. SOLO chat.

Read: docs/plans/<domain>/<plan>/README.md + PHASES.md (this close phase) + docs/plans/README.md + docs/plans/<domain>/README.md (+ roadmap.md if this plan has a row).

Do: Confirm every earlier PHASES row is Done. Mark plan README Status Done (YYYY-MM-DD). Mark top docs/plans/README.md and domain README Status Done (YYYY-MM-DD). If roadmap row exists, mark it Done. No feature code.

Exit when: plan README + top index + domain index Status are Done (date); roadmap synced if applicable.
Do not: leave index Status Active/Not started; chain another plan’s work in this chat.
Stop.
```

---

## Suggested first parallel set (after prep)

```text
Chat 1: Do KK <domain>/<kebab> phase …
Chat 2: Do KK <domain>/<kebab> phase …
Chat 3: Do KK <domain>/<kebab> phase …
```
