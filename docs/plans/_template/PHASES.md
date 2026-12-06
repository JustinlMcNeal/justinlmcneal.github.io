# \<Plan name\> — phases

**One-and-done.** No phase maximum. Prefer many small rows over a thin stub. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

**Parallel:** up to **3** chats. Same **Parallel** letter = OK if Depends met and primary files differ. `solo` = alone.

| Parallel | Meaning |
|---|---|
| `P` | Prep / research / locks (docs) |
| `B` | Build (code / listings) — split further if helpful |
| `D` | Docs / evidence / handoff |
| `X` | Hardening / freeze / close |
| `solo` | Shared files or final gates |

Replace letters to match the plan.

---

## Wave P — Prep

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + checklist | Not started | — | solo | Mark roadmap/indexes Active if applicable; confirm outs | Status clear | Feature / live apply yet |
| 2 | _(locks / research)_ | Not started | 1 | P | | | |

---

## Wave B — Build

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 3 | _(split into many job-sized phases)_ | Not started | | B | | | |

Add more waves (prove / smoke / marketplace / …) until Done-when is covered.

---

## Wave D — Docs & handoff

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| N | Docs / evidence | Not started | | D | Update ops/feature docs the Do names | Docs linked | Orphan notes |

---

## Wave X — Hardening & close

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| | Smoke / query gate | Not started | | solo or X | | | |
| | Locked decisions freeze | Not started | | solo | | | |
| | Indexes + plan close | Not started | | solo | Mark plan README Status Done (date); mark top `docs/plans/README.md` and domain README Status Done (date); roadmap synced if any | Plan + indexes Status Done | Start next plan’s code |

---

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| _(fill)_ | _(fill)_ | _(fill)_ |

**Solo:** _(list)_

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`

## Notes

- If a row is larger than one focused chat, **split it** in planning before implementing.
- Shared indexes / Cursor rules / shared order-discount campaigns: prefer `solo`.
