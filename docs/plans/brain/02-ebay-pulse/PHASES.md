# eBay Pulse v1 — phases

**One-and-done.** Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md). Inherit foundation locks; do not reopen them.

**Parallel:** up to **3**. Prefer dispatching a parallel-safe wave as **separate jobs**. `solo` = alone. One phase per job — never multi-phase in one wake.

| Parallel | Meaning |
|---|---|
| `P` | Prep / indexes / inventory of data sources |
| `E` | Email / notify plumbing |
| `S` | Sensors (stock, multi-buy, listing health, ads, profit, revive, velocity) |
| `A` | Assemble Pulse package + optional safe acts |
| `D` | Docs / runbook / evidence |
| `X` | Freeze / close |
| `solo` | Shared indexes, roadmap, final gates |

---

## Wave P — Prep

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote Active | Done (2026-12-05) | — | solo | Mark roadmap + indexes Active; confirm outs vs foundation scope | Status Active everywhere | Implement sensors |
| 2 | Data-source map | Done (2026-12-05) | 1 | P | Write `DATA-SOURCES.md`: admin/eBay fields for each theme; gaps called out | Map covers every in-scope theme | Scrape competitors |
| 3 | Do-not-list + floor wiring note | Done (2026-12-05) | 1 | P | Note where Pulse reads `ebay_do_not_list`, soft ~$2 bar, bundle context (paths only) | Note file or section exists | Live price writes |

---

## Wave E — Notify

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 4 | Email send path | Done (2026-12-05) | 2 | E | Wire or document existing Gmail path for Pulse; dry-run template | Test email or documented path works | Spam empty digests |
| 5 | Actionable gate | Done (2026-12-05) | 4 | E | Implement “skip send if nothing to do” rule | Empty run produces no email | Morning cron that always fires |

---

## Wave S — Sensors (parallel-friendly)

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 6 | Stock / qty sync sensor | Done (2026-12-05) | 2,3 | S | Detect admin vs eBay qty traps; propose sync | Sensor + propose shape | Blind qty overwrite without propose path |
| 7 | Multi-buy / bundle sensor | Done (2026-12-05) | 2 | S | Report 2-pack / multi-buy rate; propose when math clears | Metrics + propose shape | Force bundles that break do-not-list |
| 8 | CTR / title / image gaps | Done (2026-12-05) | 2 | S | Gap list; one-lever proposals | List + propose shape | Stack title+price+photo same week |
| 9 | Ads vs stock | Done (2026-12-05) | 2,3 | S | Waste / 0% opportunities; never negative-profit sales | Flags + propose | Auto set rates without propose (v1) |
| 10 | Soft profit / floors | Done (2026-12-05) | 2,3 | S | Low-profit sale flags with bundle context | Flags match soft-bar lock | Hard-kill on $2 alone |
| 11 | Revive / propose-end | Done (2026-12-05) | 2,3 | S | Hook revive checklist progress; end **candidates** only | Candidates never auto-end | Auto-end listings |
| 12 | Velocity spike | Done (2026-12-05) | 2 | S | Early email when sell-through jumps | Spike → actionable item | Ignore formula restock entirely |

---

## Wave A — Assemble

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 13 | Pulse assembler | Done (2026-12-05) | 5–12 | A | Merge sensor outputs into one email package (US Eastern framing) | One coherent email when any sensor fires | Deploy unbounded acts |
| 14 | Support draft hook | Done (2026-12-05) | 4,13 | A | Every buyer message → draft + notify to approve | Draft path documented or wired | Auto-send to buyer |
| 15 | Safe acts (optional unlock) | Parked (2026-12-05) | 13 | solo | If owner trusts: qty sync / draft titles only; still audit | Explicit unlock note or skip Parked | Price/end apply |

---

## Wave D — Docs

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 16 | Ops runbook | Done (2026-12-05) | 13 | D | `RUNBOOK.md`: how to run, read email, approve drafts | Runbook usable solo | Brain UI build |
| 17 | Evidence / smoke | Done (2026-12-05) — deployed; admin preview recorded in EVIDENCE.md (31 items, actionable). Live send not run | 13,16 | D | Record one dry-run or live propose sample | Evidence note exists; live dry-run pending deploy | Fake metrics |

---

## Wave X — Close

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 18 | Freeze + index close | Pending — stays Active until `RESEND_API_KEY` is set and one live email send is verified | 14,15,17 | solo | All prior Done or Parked; Status Done on plan + indexes + roadmap | Done (date) everywhere | Leave Active |

---

## Suggested parallel sets (max 3)

| Chats | Phases | Notes |
|---|---|---|
| 2 | 2 + 3 | After 1 |
| 3 | 6 + 7 + 8 | After 2 (+3 for 6) |
| 3 | 9 + 10 + 11 | After 2+3 |
| 2 | 12 + 4 | When Depends met |
| — | 1, 15, 18 | Always solo |

## Always solo

1, 15, 18 (and any shared index / lock edits).
