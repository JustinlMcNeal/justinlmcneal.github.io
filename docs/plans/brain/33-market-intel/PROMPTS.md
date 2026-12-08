# KK Brain market intel — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/market-intel phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/33-market-intel-pN-selftest.mjs`.

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/market-intel phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/roadmap.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/brain/07-learning-loop/README.md; docs/plans/brain/01-foundation/CHANNELS.md; supabase/migrations/20260512_ebay_product_recent_sales_view.sql; supabase/migrations/20260420_phase7_analytics_daily.sql; supabase/config.toml.

Do: If plan 07 is not Done, stop and leave this plan Not started. Record Phase 1 findings in the README: title column, ebay_price_cents, sold_price_cents, analytics_daily product_day, no Terapeak or Analytics client, CTR unwired, function count, and whether docs/ops/brain-research-ban-risk.md exists. Mark this plan Active on the plan README, both indexes, and the roadmap.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: change code; call eBay or Apify; add a function.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Ban-risk policy

```text
Do KK brain/market-intel phase 2.

Read: README Phase 1 findings + PHASES phase 2; docs/plans/brain/01-foundation/CHANNELS.md; docs/plans/brain/19-new-item-sourcing/README.md.

Do: Write POLICY.md in this folder. Allowed: pasted Seller Hub, pasted Terapeak, own sales view, own analytics_daily. Forbidden: eBay-page scrape, scrape-to-reprice, competitor auto-follow. Both Apify actors stay unaccepted. If the plan 19 ops file exists, add a pointer to POLICY.md without weakening its refusal.

Exit when: POLICY.md exists and both actors are unaccepted; phase 2 is Done.
Do not: accept an actor; scrape; edit plan 19's README.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Comps tables migration file

```text
Do KK brain/market-intel phase 3.

Read: README + POLICY.md + PHASES phase 3; supabase/migrations/20261117_brain_act_log.sql.

Do: Add one migration with the next free prefix. Create brain_market_imports and brain_market_comps (sku, source, sold_price_cents, sold_on, title, currency default USD, external_ref, import_id). Source check: seller_hub, terapeak_paste, own_sales, manual. RLS matches the act log: admin read via COALESCE(public.is_admin(), false), service role all, revoke anon and public, grant authenticated SELECT only.

Exit when: the file exists and anon is revoked; phase 3 is Done.
Do not: apply it; add an Apify source; touch other tables.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Price-position view

```text
Do KK brain/market-intel phase 4.

Read: README findings + POLICY.md + PHASES phase 4; the phase 3 migration; v_ebay_product_recent_sales.

Do: Add a new migration that creates v_brain_price_position. Columns: sku, ebay_price_cents, median stored comp, median own 90-day sold_price_cents, and a text position label. Comment that the label is not a price to push. Revoke anon. Cite POLICY.md in the file header.

Exit when: the view file exists and does not update products; phase 4 is Done.
Do not: apply it; call eBay; write a price.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Title-keyword gap view

```text
Do KK brain/market-intel phase 5.

Read: README findings + POLICY.md + PHASES phase 5; the phase 3 migration.

Do: Add a new migration that creates v_brain_title_keyword_gap using the title column named in the findings. Flag ebay_do_not_list rows as excluded. Cite POLICY.md in the header. Revoke anon.

Exit when: the view file exists and do-not-list is flagged; phase 5 is Done.
Do not: apply it; update product names; scrape titles.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Own-demand view

```text
Do KK brain/market-intel phase 6.

Read: README findings + POLICY.md + PHASES phase 6; supabase/migrations/20260420_phase7_analytics_daily.sql.

Do: Add a new migration that creates v_brain_demand_own from analytics_daily product_day (30d and 90d units) and own sold units. Set ctr null and comment that CTR is unwired. Do not read an external trend source. Cite POLICY.md.

Exit when: the view file exists and ctr is null; phase 6 is Done.
Do not: apply it; invent search volume; add an index without a measured query.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Ingest and void modes

```text
Do KK brain/market-intel phase 7. SOLO.

Read: README + POLICY.md + PHASES phase 7; supabase/functions/brain-ebay-pulse/index.ts; supabase/functions/_shared/brainLog.ts; the phase 3 migration.

Do: Add mode comps_ingest and mode comps_void. Admin JWT, same in-code auth as the function already uses. Parse pasted rows. Refuse any URL. Refuse source apify_sold and apify_1688. Log lever market_comp, usage_class light. Void one import only. No outbound HTTP. node self-test the file.

Exit when: `node scripts/brain/33-market-intel-p7-selftest.mjs` exits 0 and refusal reasons are in the README; phase 7 is Done.
Do not: deploy; call eBay or Apify; edit brainPulseSensors.ts.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Phone paste screen

```text
Do KK brain/market-intel phase 8.

Read: README + POLICY.md + PHASES phase 8; pages/admin/reviews.html for viewport and tap-target habits only.

Do: Add js/admin/brain/marketIntel.js only. Preview parsed rows, then call comps_ingest. 16px inputs, targets at least 44px, usable at phone width. Show the line that scrape and auto-reprice are off. node --check the file.

Exit when: node --check passes; phase 8 is Done.
Do not: edit brain.html; call the live function; push.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Mount the tab

```text
Do KK brain/market-intel phase 9. SOLO.

Read: README + PHASES phase 9; pages/admin/brain.html.

Do: If brain.html is missing, mark this phase Blocked on plan 10 and stop. Otherwise add one script tag and one tab button for marketIntel.js, including the phone layout.

Exit when: the tag and button exist; phase 9 is Done.
Do not: edit other tab modules; push; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Apply, deploy, push

```text
Do KK brain/market-intel phase 10. SOLO.
This phase is gated. Auto runs it with Justin's go. Workers do not run it.

Read: README + POLICY.md + PHASES phase 10.

Do: Apply the comps and view migrations. Deploy brain-ebay-pulse. Confirm the function count did not grow. Push only this plan's SQL, the pulse file, marketIntel.js, and the brain.html mount. Record RLS (admin select, no anon) and an unauthenticated 401.

Exit when: the table is live, the function is deployed, and those files are on main; phase 10 is Done.
Do not: call eBay or Apify; accept an actor; push unrelated files.
Stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Live paste evidence

```text
Do KK brain/market-intel phase 11. SOLO.
This phase is gated. Auto runs it with Justin's go. Workers do not run it.

Read: README + POLICY.md + PHASES phase 11.

Do: Paste one comp row you already hold. No HTTP to eBay. Query v_brain_price_position, v_brain_title_keyword_gap, and v_brain_demand_own. Void that import. Write counts to EVIDENCE.md.

Exit when: evidence shows the row, the three views, and the void; phase 11 is Done.
Do not: scrape; reprice; leave the test import in place.
Stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Feeds for plans 14, 16, and 19

```text
Do KK brain/market-intel phase 12.

Read: README + POLICY.md + EVIDENCE.md + PHASES phase 12.

Do: Write FEEDS.md. Plan 14 may read the keyword gap as a draft input. Plan 16 may read the position label as context. Plan 19 may read own demand as a note. Each line is propose-only and cites POLICY.md. No auto-follow.

Exit when: FEEDS.md exists; phase 12 is Done.
Do not: edit those plan folders; change a price.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Runbook

```text
Do KK brain/market-intel phase 13.

Read: README + POLICY.md + FEEDS.md + EVIDENCE.md + PHASES phase 13.

Do: Write RUNBOOK.md. How to paste on a phone, which sources are allowed, how to void, and where the evidence file lives.

Exit when: the runbook links POLICY.md and EVIDENCE.md; phase 13 is Done.
Do not: deploy; schedule a crawl.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - Indexes + plan close

```text
Do KK brain/market-intel phase 14. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-13 are Done, including gated 10 and 11. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 14 is Done.
Do not: mark Done with a gated phase open; start another plan's code.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
