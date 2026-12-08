# TikTok Shop — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/tiktok-shop phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/23-tiktok-shop-pN-selftest.mjs`.

---

## Phase 1 - Gate check + findings

```text
Do KK brain/tiktok-shop phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/brain/21-amazon-pod/README.md; PROFIT-SOT.md; CHANNELS.md. Grep supabase/functions, supabase/migrations, and js for tiktok shop clients (profile links do not count).

Do: Record trailing 30-day combined Orders profit (500-row rule: sum platform slices if the unfiltered read returns 500). Record whether plan 21 is Done and whether the owner wrote a go. Promote indexes to Active only when both are true, or the owner overrode in writing. If the owner wrote "skip TikTok Shop", add the line `Skipped by owner: yes` with the date and the quote, mark phase 1 Done, and do not promote. Confirm there is still no Shop client.

Exit when: README has profit and the grep; phase 1 is Done only on a passed gate, a written override, or a written skip. On a plain fail, leave phase 1 Not started.
Do not: call TikTok; open a seller account; edit Amazon functions; mark phase 1 Done on a plain fail.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/23-tiktok-shop -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Seller requirements

```text
Do KK brain/tiktok-shop phase 2.

Read: README + PHASES phase 2. Use official TikTok Shop seller documentation for the region (default United States).

Do: Write REQUIREMENTS.md. Cover eligibility, catalog rules, and fulfillment for this account. Cite the official page URLs. List what Justin would still have to do in Seller Center. Do not submit an application.

Exit when: REQUIREMENTS.md cites official URLs; phase 2 Done.
Do not: scrape the consumer app; spend; create the account.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/23-tiktok-shop -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - API access findings

```text
Do KK brain/tiktok-shop phase 3.

Read: README + PHASES phase 3. Use TikTok's official API docs only.

Do: Write API.md. Name the auth scheme, the listing or qty endpoint, and the listing id field, each with a URL. If the docs do not confirm access for this kind of seller, write api_unconfirmed and do not invent a path. Search the repo again for an existing token or app id and record found or absent without printing secret values.

Exit when: API.md is either complete with URLs or explicitly api_unconfirmed; phase 3 Done.
Do not: call the API; add a secret; guess a host name.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/23-tiktok-shop -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Policy pack

```text
Do KK brain/tiktok-shop phase 4.

Read: README + REQUIREMENTS.md + PHASES phase 4; DO-NOT-LIST.md; CHANNELS.md; VISION.md channel order.

Do: Write POLICY.md. Default is list the SKU on TikTok Shop when it is listable on eBay and Amazon. Exclude ebay_do_not_list (KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033) until a written per-SKU allow. Exclude IP-risk and site-only backorder SKUs. Ending a listing is human. First act is one confirmed listing.

Exit when: POLICY.md lists those exclusions; phase 4 Done.
Do not: call TikTok; add a database column in this phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/23-tiktok-shop -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Listing map migration or no-table

```text
Do KK brain/tiktok-shop phase 5.

Read: API.md + PHASES phase 5; supabase/migrations/20261117_brain_act_log.sql.

Do: If API.md names a listing id field, write one migration creating a table for that id, sku, and qty. RLS on, admin read via COALESCE(public.is_admin(), false), service role all, revoke anon and public, grant authenticated SELECT only. If API.md says api_unconfirmed, write NO-TABLE.md and do not create a table.

Exit when: the file matches API.md and SQL is unapplied; phase 5 Done.
Do not: apply the migration; invent columns that API.md did not name.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/23-tiktok-shop -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Policy module

```text
Do KK brain/tiktok-shop phase 6.

Read: POLICY.md + PHASES phase 6; _shared/ebayDoNotList.ts for fail-closed behavior to copy, not to edit.

Do: Add supabase/functions/_shared/brainTiktokPolicy.ts. Export a pure check: listable only when eBay and Amazon are listable for that SKU, do-not-list is exactly false, and the SKU is not site-only backorder. Lookup error returns not listable.

Exit when: `node scripts/brain/23-tiktok-shop-p6-selftest.mjs` exits 0; phase 6 Done.
Do not: fetch; edit brain-ebay-pulse or brain-safe-act.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/23-tiktok-shop -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 - Sync function file

```text
Do KK brain/tiktok-shop phase 7.

Read: API.md + POLICY.md + PHASES phase 7; brainTiktokPolicy.ts; _shared/brainLog.ts; plan 09 kill-switch names; an existing function's config.toml block such as brain-safe-act.

Do: If API.md names official endpoints, add supabase/functions/tiktok-shop-sync/index.ts and [functions.tiktok-shop-sync] with verify_jwt false. Auth in code: admin JWT or x-cron-secret. The handler checks policy, checks the kill switch (fail closed), writes a decision row, and builds the request. Do not execute fetch in this phase; keep the network call behind a flag that defaults off. If API.md says api_unconfirmed, the handler returns api_unconfirmed and the source contains no https URL. Count function folders and note the 402 risk in a comment. Do not deploy.

Exit when: `node scripts/brain/23-tiktok-shop-p7-selftest.mjs` exits 0; the file agrees with API.md; phase 7 Done.
Do not: deploy; call TikTok; invent an endpoint.

Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/23-tiktok-shop -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Deploy

```text
Do KK brain/tiktok-shop phase 8. SOLO.

Gated. Auto runs this with the owner's go. Workers do not run this block. If the README says Skipped by owner: yes, record that and deploy nothing. If tiktok-shop-sync only returns api_unconfirmed, deploy nothing and write that in the README. If it has official endpoints, apply the mapping migration if the file exists, then deploy. On HTTP 402, stop after one retry that first removes a function the owner named. Do not smoke a listing in this phase. Do not print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/23-tiktok-shop -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Live smoke one listing

```text
Do KK brain/tiktok-shop phase 9. SOLO.

Gated. Auto runs this with the owner's go. Workers do not run this block. If phase 8 deployed, the owner picks one listable SKU. Sync that listing through the official API, verify it, and record the decision id in EVIDENCE.md. If phase 8 skipped or the README says Skipped by owner: yes, write that in EVIDENCE.md and do not call the network. No second SKU. No do-not-list SKU. Do not end a listing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/23-tiktok-shop -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Runbook

```text
Do KK brain/tiktok-shop phase 10.

Read: README + API.md + EVIDENCE.md + PHASES phase 10.

Do: Write RUNBOOK.md for the path that shipped. If the pod skipped on api_unconfirmed, the runbook says so and names what would unblock it (official endpoint plus owner go). Classify a future bounded qty sync as light.

Exit when: RUNBOOK.md is linked from the README; phase 10 Done.
Do not: call TikTok; change secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/23-tiktok-shop -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Indexes + plan close (solo)

```text
Do KK brain/tiktok-shop phase 11. SOLO.

Read: README + PHASES + EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-10 are Done. Set Status Done (date) on this README, both indexes, and the roadmap row. If the owner skipped the pod, the status note includes skipped by owner.

Exit when: those four say Done (date); phase 11 Done.
Do not: leave the roadmap row Not started; start the plan 24 audit in this chat.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/23-tiktok-shop -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
