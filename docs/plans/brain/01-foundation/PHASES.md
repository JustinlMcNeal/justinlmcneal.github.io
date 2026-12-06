# KK Brain foundation — phases

**One-and-done.** Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md). Do not reopen [Locked decisions](README.md) without the owner. **Docs-only** — no Automations deploy, no marketplace `--apply`, no Admin Brain UI build.

**Parallel:** up to **3** chats. Same letter = OK if Depends met and primary files differ. `solo` = alone.

| Parallel | Meaning |
|---|---|
| `P` | Prep / index / interview capture |
| `A` | Architecture + autonomy + fiscal |
| `S` | SKU score + revive / propose-end |
| `M` | Marketing context (insert, social, coupons) |
| `D` | Dashboard / decision-log brainstorm |
| `H` | Handoff Pulse scope + follow-on plan name |
| `X` | Freeze / close |
| `solo` | Shared indexes, README locks, close |

---

## Wave P — Prep

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + freeze locks | Done (2026-12-05) | — | solo | Mark plan + top index + domain index + roadmap Active; confirm README Locked decisions match owner interview | Indexes Active; locks unchanged unless owner edits | Feature code; bot deploy; live apply |
| 2 | Interview capture pass | Done (2026-12-05) | 1 | P | Re-read VISION + README locks; add any missing bullets from this planning thread; keep Open questions table accurate | VISION + Open questions reflect interview; no invented answers | Resolve open Q without owner |

---

## Wave A — Architecture & money

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 3 | Hub + spoke architecture note | Done (2026-12-05) | 2 | A | Write `ARCHITECTURE.md`: Core vs pods, event stubs, what lives in repo vs Cursor Automations vs Agent SDK later | File exists; eBay-first called out; Amazon/Social stub-only | Implement bots |
| 4 | Autonomy ladder + safety | Done (2026-12-05) | 2 | A | Write `AUTONOMY.md`: sense→act stages; what may auto later vs always propose; park caps if owner undecided | Ladder documented; ties to profit metric | Grant unbounded live write as default |
| 5 | Fiscal gates detail | Done (2026-12-05) | 2 | A | Expand gates in `FISCAL.md` (Grok / Amazon API / creative); note revenue-vs-profit open Q; how Pulse should report toward gates | FISCAL.md exists; gates table matches locks | Spend Amazon/Higgsfield |

---

## Wave S — SKU intelligence

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 6 | Revive checklist draft | Done (2026-12-05) | 2 | S | Write `REVIVE-CHECKLIST.md`: ordered experiments before propose-end (price, bundle, images, title, ads, shipping/offer, …) + how to record results | Checklist usable by a human or future bot | Auto-end listings |
| 7 | Product score sketch | Done (2026-12-05) | 2 | S | Write `SKU-SCORE.md`: overall + per-platform inputs (sell-through, CTR, profit/unit, returns, stock health); cross-learn note | Sketch clear enough for a later schema plan | Ship production scoring DB |

---

## Wave M — Marketing context

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 8 | Packing insert / label advert | Done (2026-12-05) | 2 | M | Fill [`MARKETING-CONTEXT.md`](MARKETING-CONTEXT.md) checkboxes: paths, CTA, consumer gain; link coupon/Shippo docs | Checkboxes done or explicitly “unknown — ask owner” | Redesign insert creative |
| 9 | Social + creative pause note | Done (2026-12-05) | 2 | M | Short `SOCIAL-PAUSE.md` (or section): legacy pool, crons exist, gate before restart, Higgsfield-or-better undecided | Pause policy documented | Restart image gen |

---

## Wave D — Operator surface

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 10 | Brain dashboard / log brainstorm | Done (2026-12-05) | 3,4 | D | Write `DASHBOARD-BRAINSTORM.md`: decision log fields, phone/email v1, future Admin page wishlist (not UI build) | Brainstorm doc exists; v1 = email log OK | Build admin HTML/JS |

---

## Wave H — Handoff

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 11 | eBay Pulse v1 scope | Done (2026-12-05) | 3,4,5,6,7 | H | Write `PULSE-V1-SCOPE.md`: morning ET email contents (stock sync, multi-buy, CTR gaps, ads, low-profit flags, revive candidates); **read/propose only** | Scope fits 30-day themes; no scrape-competitor mandate | Deploy automation |
| 12 | Name follow-on plan | Done (2026-12-05) | 11 | solo | Create roadmap pointer + `HANDOFF.md` for locked follow-on **`brain/02-ebay-pulse`** (stub folder optional; full PHASES in its own planning pass) | HANDOFF + roadmap Later/row point at `brain/02-ebay-pulse` | Start Pulse implementation in this plan |

---

## Wave X — Close

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 13 | Open questions freeze | Done (2026-12-05) | 8,9,10,12 | solo | Resolve or park each README Open question with date; owner answers only for Q1–Q6 that block Pulse | Table shows Resolved / Parked | Invent answers |
| 14 | Indexes + plan close | Done (2026-12-05) | 13 | solo | Every prior phase Done; Status Done (date) on plan + domain + top + roadmap | All Status Done (date) | Leave Active |

---

## Suggested parallel sets (max 3)

| Chats | Phases | Notes |
|---|---|---|
| 3 | 3 + 4 + 5 | After 2; different files |
| 3 | 6 + 7 + 8 | After 2; different files |
| 2 | 9 + 10 | 10 needs 3+4 |
| — | 1, 12, 13, 14 | Always solo |

## Always solo

1, 12, 13, 14 (and any README lock edits).
