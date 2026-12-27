# Phase Definition of Done

When an implementation chat may mark a PHASES row **Done**. Plans index: [`plans/README.md`](plans/README.md). Status values also live in [`plans/_template/PHASES.md`](plans/_template/PHASES.md).

## Checklist (all must be true)

1. **Exit is true** — every checkable condition in that phase’s **Exit** column holds. If Exit is fuzzy or unmet, stop and ask; do not mark Done or bypass.
2. **Status line format** — set Status to:
   `Done (YYYY-MM-DD — one-line note)`
   The note names the main artifact or fix (path or short outcome). Example: `Done (2026-12-05 — listed KK-0017B at $24.99)`.
3. **Docs touched** — any doc, link, or map the phase’s **Do** required is written and linked from the places that phase named. Do not leave “add link later.”
4. **No leftover phase todos** — in files this phase owns, no unfinished TODO/FIXME for *this* phase’s scope, no stub “TBD” that the Exit required to resolve, and no half-updated Status/links for this row.

## After Done

- **Stop.** Do not start another phase in the same chat unless the owner says so, or `next.ps1` assigned a batch of consecutive non-gated phases to this job.
- Do not reopen **Locked decisions** / **Decisions**.
- Parallel limits still apply for the next chat (see [`parallel-chats.md`](parallel-chats.md)).
- If this was the plan’s **close / last** phase: set plan README Status **and** [`plans/README.md`](plans/README.md) Status **and** the domain README Status to `Done (YYYY-MM-DD)` (roadmap row too if any). See [`.cursor/rules/plans.mdc`](../.cursor/rules/plans.mdc) → Index status.

## Vague Exits

If a future plan’s Exit cannot be checked without guessing, **call it out** in planning (or stop in implementation) — do not invent a silent Done bar. Prefer tightening the PHASES row over soft Done.

## Not this doc

- How to author/expand a whole plan ([`plan-authoring.md`](plan-authoring.md))
- How to author PHASES specs ([`planning-sop.md`](planning-sop.md))
- Parallel-chat file ownership ([`parallel-chats.md`](parallel-chats.md))
