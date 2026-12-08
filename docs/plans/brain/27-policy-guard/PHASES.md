# KK Brain policy guard — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 11, 12, 13 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, or call eBay.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Require plans 05 and 09 Done. Mark indexes Active. Read ebayDoNotList.ts, siteBackorderGuard.ts if present, products.ebay_do_not_list, ARCHITECTURE policy_warning, ebayAPI_001 compliance and seller_standards paths, and brain-safe-act auth. Record the token helper name or that none exists. Confirm ebay-compliance-check is absent. Count function entry files. On promote set Auto-chain on and leave Auto-run-gated unchanged. | README Phase 1 findings name the helper, the column, and the token helper or its absence; indexes Active; phase 1 Done | Promote if 05 or 09 is not Done; call eBay; add a function |
| 2 | Guard decision memo | Not started | 1 | P | Write DECISION.md: block vs warn, no blanket freeze, fail closed, paste first, official GET only if a token helper was named, no new function, light usage. | DECISION.md matches the README locks; phase 2 Done | Hard-code patterns; deploy |
| 3 | Rules table | Not started | 2 | D | One migration: brain_policy_rules as in the README. RLS on, admin SELECT via COALESCE(public.is_admin(), false), service role all, revoke anon and public, grant authenticated SELECT only. Seed off-platform and prohibited-claim rows. VeRO seed is empty. enabled true on the claim rows. | File exists; RLS matches 20261117; no VeRO names; phase 3 Done | Apply it; grant authenticated INSERT |
| 4 | Category and channel seed | Not started | 3 | D | One migration that inserts liquids (block ebay and amazon, warn site), electronics (warn), and disabled amazon and tiktok hook rows with a source_url pointing at CHANNELS.md. No second table. | File inserts those kinds; tiktok and amazon rows are enabled false; phase 4 Done | Apply it; call Amazon or TikTok |
| 5 | Guard module | Not started | 3 | F | Pure module or source-scan self-test (no Deno, no node: import). Add _shared/brainPolicy.ts. Load enabled rules. Always check ebay_do_not_list with a query that refuses on error (do not use the fail-open helper result). Call siteBackorderGuard if the export exists, else the column, else refuse marketplace and allow a site note. Return blocks and warns with rule id and a propose string. Table read error refuses. Zero rows still runs the column checks. | node scripts/brain/27-policy-guard-p5-selftest.mjs exits 0; phase 5 Done | Edit ebayDoNotList.ts; call eBay; edit brain-safe-act |
| 6 | Safe-act wiring and paste mode | Not started | 5 | solo | Pure module or source-scan self-test (no Deno, no node: import). In brain-safe-act, call the guard before every preview and confirm. A block refuses that SKU only. A warn writes policy_flags and one policy_warning bell. Add admin mode policy_paste: store the pasted text on a decision (status proposed, lever policy_warning) and one bell. Do not change acts_enabled. Drafts of a warning still run when the kill switch is off. | node scripts/brain/27-policy-guard-p6-selftest.mjs exits 0; acts_enabled is not assigned in the new paths; phase 6 Done | Deploy; call eBay; edit brain-ebay-pulse |
| 7 | Pulse insert filter | Not started | 5 | solo | Pure module or source-scan self-test (no Deno, no node: import). In brain-ebay-pulse only, before mode store inserts, run the guard on items that carry a SKU. Drop blocked SKUs. Keep one policy_warning bell for warns. Do not edit brainPulseSensors.ts. | node scripts/brain/27-policy-guard-p7-selftest.mjs exits 0; sensors file is untouched; phase 7 Done | Deploy; edit brain-safe-act; call eBay |
| 8 | Phone paste form | Not started | 6 | U | Add js/admin/brain/policyPaste.js. One column, 16px type, one submit, calls policy_paste. If pages/admin/brain.html exists, add a Policy mount and a script tag. If it does not, export renderPolicyPaste and say so in the README. No hover-only control. | node --check passes; the form does not call eBay; phase 8 Done | Edit adminNav.js; push to main unless Justin is on the gated go (brain.html is live on push) |
| 9 | Ingest decision | Not started | 1 | P | Write INGEST.md. Quote the two GET paths from ebayAPI_001. State that ebay-compliance-check will not be created. If phase 1 named a token helper, name the file. If not, the mode returns ingest_not_configured. | INGEST.md exists and names the helper or the refusal; phase 9 Done | Call the API; add a function |
| 10 | Ingest mode | Not started | 7, 9 | solo | Pure module or source-scan self-test (no Deno, no node: import). On brain-ebay-pulse add mode policy_ingest. If INGEST.md says no helper, return ingest_not_configured and write nothing. If a helper exists, the code calls only listing_violation_summary and stores a decision plus one bell. Workers do not invoke it. | node scripts/brain/27-policy-guard-p10-selftest.mjs exits 0; no other eBay path is called; phase 10 Done | Invoke the mode; deploy; add ebay-compliance-check |
| 11 | Apply and deploy (GATED: owner go) | Not started | 4, 6, 8, 10 | solo | Auto applies the two migrations and deploys brain-safe-act and brain-ebay-pulse. Function count does not rise. Unauthenticated calls return 401. | Tables live; both functions deployed; 401 recorded; phase 11 Done | Paste a warning yet; call eBay; flip the kill switch |
| 12 | Paste smoke (GATED: owner go) | Not started | 11 | solo | Auto submits one short pasted warning from the phone form or the mode. Record the bell id and the decision id in EVIDENCE.md. Confirm acts_enabled is unchanged and other act types were not disabled. | Evidence shows one bell and an unchanged kill switch; phase 12 Done | Call eBay; freeze writes; print the pasted text if it has a buyer name |
| 13 | Official read smoke (GATED: owner go) | Not started | 10, 11 | solo | Auto calls policy_ingest once. If the mode is ingest_not_configured, record that and pass. If it reads, record the summary counts only, no listing PII dump. No write to eBay. | EVIDENCE.md has the configured refusal or the counts; phase 13 Done | Add a function; schedule a cron; scrape |
| 14 | Fail-closed fixture | Not started | 5 | X | Pure module or source-scan self-test (no Deno, no node: import). Add a node self-test next to the helper: a lookup error refuses, a block does not require acts_enabled false, a warn returns a propose string. No network.| node scripts/brain/27-policy-guard-p14-selftest.mjs exits 0 for that file; phase 14 Done | Deploy; hit live eBay |
| 15 | Ops runbook | Not started | 12, 13, 14 | X | Write RUNBOOK.md: how to paste on a phone, what block vs warn means, that the kill switch is separate, and where the ingest result lives. Link it from the README. | RUNBOOK.md exists and is linked; phase 15 Done | Deploy; disable every rule |
| 16 | Indexes + plan close (solo) | Not started | 15 | solo | Confirm phases 1-15 are Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses are Done (date); phase 16 Done | Mark Done with a gated phase open; start plan 28's code |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 2 decision memo | Phase 9 ingest decision | (wait) |
| Phase 4 category seed | Phase 5 guard module | (wait) phase 3 must be Done first for phase 4 |

**Solo:** 1, 6, 7, 10, 11, 12, 13, 16. Phase 7 and phase 10 both edit brain-ebay-pulse, so they stay sequential.

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
