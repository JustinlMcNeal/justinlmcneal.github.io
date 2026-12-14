# KK Brain — listing create after receive

**Goal:** After a parcel is received, automatically list every received SKU that has no eBay listing, once, safely and complete, and leave an already listed SKU to quantity sync. No Confirm, no tap.

**Done when:** A receive (any path) queues the received products by itself; the worker creates and publishes a complete allowed listing (single SKU or Color variation group) within minutes and never creates a second listing when one exists (an active listing goes to qty sync, a draft resumes, an ended one is left to relist); an incomplete, licensed-IP, do-not-list or backorder product is held with a reason and one bell per day; a failed step retries with backoff and a dead item writes one health note; plan 28's Confirm path still works; live proof is in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-13)

**Auto-chain:** off

**Gated phases:** 6, 7, 8

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-13 6:32 PM ET (t177u): "do plan 52 same way" (same as plan 48, t176u): audit and optimize for automation, efficiency, longevity, sales and profit; auto-approve everything including migrations, gated phases, live eBay listing creates and publishes, and raising caps or limits as needed; ask nothing. It does not lift DO-NOT-LIST, site-only backorder, real-photos-only, the IP rules, no customer email or push, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · listing creation [`../28-listing-creation-pipeline/README.md`](../28-listing-creation-pipeline/README.md) · qty sync [`../48-sale-channel-qty-sync/README.md`](../48-sale-channel-qty-sync/README.md) · parcel automation [`../31-parcel-automation/README.md`](../31-parcel-automation/README.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-13 (what changed and why)

Phases went from **21 to 8**.

| Finding | Change |
|---|---|
| The plan assumed plan 28 was Not started and said to build the draft builder, preview, confirm, publish. Plan 28 is Done (commit `a16e08f`): `brainListingCreateDraft.ts`, `brain-safe-act` `listing_create_preview/confirm/publish/undo`, description, item specifics, Color variation groups (`group: true`), undo. | Reuse it. The old "Draft and guess", "Readiness" and most of "Channels" phases shrink to a small pure core plus one auto mode that calls plan 28's handlers. |
| It held every variation product (`variation_manual`). Plan 28 now publishes Color groups. | Variation products with 2 or more stocked variants list as a group; one stocked variant lists single. Only mixed option names or SKU collisions hold. |
| The trigger was a client call from `inventoryReceiveActions.js` plus a daily catch-up (needs the page open, needs a UI push). | Fully automatic and server side: a DB trigger on `parcel_imports.inventory_received_at` queues the received products (from `stock_ledger` rows `parcel_receive`), so any receive path works, including plan 31 later. No page edit, no plan 31 dependency. This is the minimal receive hook; nothing else from plan 31 is folded in. |
| Catch-up ran once a day at 5 AM. | Worker mode every 10 minutes, plus the same scan finds any product received on or after go-live that is ready and unlisted (self-healing, no backfill). |
| No idempotency beyond "skip if active". | Idempotency ladder: active listing goes to qty sync; `draft` resumes publish; `ended` left to relist; unique queue row per product; deterministic dedupe keys; retries with backoff and `dead` at max attempts. |
| No pre-publish completeness check. | Pre-publish gate: name, landed cost, weight, real photo, category (similar-listing guess or taxonomy suggestion), required item specifics present, price floor, IP guard, do-not-list, backorder. Anything else holds with a reason. |
| Amazon and TikTok phases and flags (plans 21 and 23 are Not started). | Dropped. eBay (and the site, already automatic) only. Later channels add a channel row, not a phase. |
| Eight phases for flags, hold notice, health, catalog and runbook as separate jobs. | Folded into the schema, auto mode, and cron/catalog/runbook phases. |

**Plan 31 (parcel automation, Not started):** not required. The DB trigger replaces the page hook, so 31 can later import or receive however it likes. **Plan 48 (Done):** after publish, quantity stays on 48's worker; a new listing is picked up by its drift scan. **Plans 49, 50, 51** (text, revive, photo optimizers) are Not started and will edit listings after create; 52 never edits title, photos, price or ads after publish.

**Active plans and shared files:** only plan 20 is Active (waiting on owner, none of these files). This plan edits `brain-safe-act` (new mode) and `brain-ebay-pulse` (new mode) and no other shared file (`adminNav.js` and `brainPulseSensors.ts` untouched). It adds no Edge function.

**No backfill:** Justin decided on 12/13 (t173u) "just those 2" rather than bulk-listing the existing eBay-missing catalog, so plan 52 lists only products received on or after go-live and never backfills the existing not_listed products.

## Why

Receive Inventory adds stock and pushes quantity but never lists a new SKU. Today 43 active products sit `not_listed` on eBay. Plan 28 can now create and publish a complete listing safely, so the missing piece is an automatic, guarded trigger.

## Locked decisions (audited 2026-12-13)

| Topic | Decision |
|---|---|
| Trigger | DB trigger `AFTER UPDATE OF inventory_received_at ON parcel_imports` (NULL to not NULL; the new value must be on or after `go_live_at`, otherwise nothing is queued) inserts one `brain_listing_create_queue` row per received product (from `stock_ledger` where reason `parcel_receive` and reference the import). Unique on product id for open rows. Import and approve never queue. |
| Go-live | Single row `brain_listing_create_config` holding `go_live_at`, set once by the phase 6 migration to `now()` at apply and never moved earlier. Phase 6 records the value (UTC and ET) in `EVIDENCE.md`. A product is eligible only when its parcel's `inventory_received_at` is on or after `go_live_at`. If `go_live_at` is null, nothing is eligible. |
| Scan | `enqueue_listing_create_ready(p_max)` queues active products whose receiving parcel has `inventory_received_at` on or after `go_live_at`, `ebay_status` `not_listed` (or a resumable `draft`), not do-not-list, not backorder, no open queue row. It never looks at products received before go-live, however ready they are. Runs inside the worker mode, so a missed trigger self-heals. |
| Proof exception | The existing plan 28 draft product is the only pre-existing item allowed through, and only in phase 7. |
| Existing listing | `active` or `draft` listing: never create. `active`: mark the row `skipped` (qty sync owns it). `draft` with an applied plan 28 confirm act: resume publish. `ended`: `skipped`, left to the relist path. |
| Gate (pre-publish) | All must hold, else status `held` with the first reason: `product_not_ready` (name, `weight_g` > 0, a real photo from primary, catalog or active gallery; never staged or generated images), `missing_landed_cost`, `do_not_list`, `backorder`, `ip_risk` (name matches the IP list in the pure core: Apple or iPhone logo or "genuine Apple", car brand logos, military coins, unmarked replica US coins, licensed characters and anime such as Labubu, Pokemon, Disney, Sanrio, Marvel, Hello Kitty, Demon Slayer, Naruto, Jujutsu, One Piece, Dragon Ball, Ghibli), `no_category`, `missing_specifics`, `floor_refused`, `no_stock`, `variation_manual`. Held rows retry after 24 hours when the product changes. |
| Category | Order: product `ebay_category_id`; the most used `ebay_category_id` among our active listings with the same internal `category_id`; the `ebay-taxonomy` `suggest_category` top hit. Never guess a brand (Unbranded) or weight. |
| Specifics | Plan 28 `buildListingAspects` plus eBay's required aspects for the category (`ebay-taxonomy` `get_aspects`); a required aspect with no product-derived value holds `missing_specifics`. |
| Draft | Plan 28 `buildListingDraft` (description, images, price through `evaluatePriceFloor`), package weight from `weight_g`, Color group when 2 or more stocked variants. Price is the site price (`products.price`) unless the floor lifts it. |
| Auto mode | `brain-safe-act` mode `listing_create_auto { product_id }`: cron secret or service role only (401 otherwise). Calls plan 28's preview, confirm and publish handlers in order with the same guards, then writes the queue result. A failure after confirm but before publish leaves a `draft` that the next run resumes. Never withdraw. |
| Flags and caps | `act_type_enabled.listing_create_auto` seeded true after the live proof; `daily_caps.listing_create_auto` seed 10 (confirm and publish each count; auto-raised if the queue is longer). Plan 28's `listing_create` flag and cap stay as they are for the manual path. Kill switch `acts_enabled` stops auto mode. |
| Worker | `brain-ebay-pulse` mode `listing_create_after_receive` (light class, cron secret): runs `enqueue_listing_create_ready`, claims up to 5 rows (oldest first, one per product, skip locked), calls `listing_create_auto`, sets `published`, `held`, `skipped`, or retries with backoff (30, 60, 120, 300, 600 s; `dead` at 5 attempts). Cron `listing-create-after-receive-every-10m` at `*/10 * * * *`, `timeout_milliseconds` 120000. |
| Holds and health | One bell per held product per Eastern day (theme `listing_create`, reason in the detail, decision id set). A dead row or a failed run writes one health decision and bell, dedupe `listing-create-after-receive-fail:<date>`. A publish writes the decision only. No buyer names. A failed note write never changes a listing result. |
| After publish | No title, photo, price or ad edits (plans 49, 50, 51 own those). Qty sync takes over. |
| Function cap | Add no Edge function. |
| Migration | Prefix `20270237`; phase 1 confirms it is free. |

## Not this plan

- Placing supplier orders; listing at import or approve; a second listing on a channel that has one; relisting; optimizing text, photos, price or ads; Amazon or TikTok creates; ending or withdrawing a listing; removing plan 28's Confirm path; customer email or push; spend.

## Constraints

- SQL apply uses `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. Migration written with a `NOT APPLIED` header, applied in phase 6.
- Pure rules free of Deno, `node:` and network imports; no `node:*` under `supabase/functions`.
- Decisions through `_shared/brainLog.ts`; never delete `brain_decisions`. Admin-read views and tables gated with `is_admin()` or service role (plan 30 RLS lesson), RLS audited in phase 6.
- Do not print secrets, policy ids or buyer names. Cron files keep the secret placeholder.
- Real photos only (product photos); DO-NOT-LIST and backorder SKUs never reach eBay.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/listing-create-after-receive phase N`, one phase per job. Phase 8 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-13 (phase 1, read-only):

- Dependencies: plans 28, 48, 13, 16, 17, 27 Done. Plans 31, 21, 23, 49, 50, 51 Not started (not required; the DB trigger replaces the plan 31 receive hook).
- Migration prefix `20270237`: free (no file, no other plan reference). Last used is plan 48's `20270233`.
- Deployed Edge functions: 98 ACTIVE (this plan adds none).
- Active plans elsewhere: only plan 20 (waiting on owner; none of `brain-safe-act`, `brain-ebay-pulse`, `adminNav.js`, `brainPulseSensors.ts` in its scope). No file conflict.
- Crons 113 (`process-sale-channel-sync-queue-every-2m`) and 114 (`sale-channel-sync-drift-every-15m`) active.
- Products by `ebay_status` (allowed = is_active, not do-not-list, not site-only backorder): active 30 (26 allowed), draft 1, ended 7 (5 allowed), not_listed 47 (41 allowed).
- Of the 41 allowed not_listed, 29 have weight, landed cost and no IP-risk name; the other 12 would hold (missing cost or weight, or licensed names such as Labubu and Demon Slayer). Photo and stock are checked per product at run time.
- The one `draft` product is the resume-path test case; the worker resumes it only when an applied plan 28 confirm act exists, else holds.
- Receive RPC `receive_parcel_import_inventory` sets `parcel_imports.inventory_received_at` and writes `stock_ledger` (reason `parcel_receive`, `reference_id` = import id); the trigger keys off that column.
- Secrets: present by name only, never printed.
## Phase 4 notes

Run 2026-12-13 (phase 4, code only; nothing deployed, applied or sent to eBay):

- `brain-safe-act` mode `listing_create_auto { product_id, queue_id?, dry_run?, proof_resume? }`: cron secret (`x-cron-secret` or Bearer) or the exact service key only, routed before admin auth; an admin JWT gets 401. Away gate as `listing_create_confirm` and `listing_create_publish` (AWAY_PRICE_ACTS) first, then kill switch, `act_type_enabled.listing_create_auto` and `daily_caps.listing_create_auto` (counts today's `listing_create` writes; needs 2 before confirm + publish).
- Order: ladder (active/ended skipped, draft resumes only with an applied plan 28 confirm act, else held) -> go-live (`before_go_live` skip) -> pure core gate -> category (product, peers, `ebay-taxonomy` suggest_category) -> required aspects (`get_aspects`) -> floor -> plan 28 preview -> confirm -> publish (handlers reused; they take an optional auto argument that switches only the act gate to `listing_create_auto` and adds `packageWeightAndSize` from `weight_g`; manual Confirm unchanged).
- Queue: published/held/skipped are terminal on the row (or a `manual` row when none is open); an error keeps the status and sets `last_error` so the phase 5 worker applies the backoff. Hold bell: one per product per ET day (theme `listing_create`, severity info, decision id set). `dry_run` writes nothing. `proof_resume` lets only a resumable plan 28 draft skip the go-live check (phase 7 proof); it can never create.
- Core additions: `isGoLiveEligible`, `latestReceivedAt`, `packageWeightFromGrams`, `BEFORE_GO_LIVE`.
- **Needs phase 5/6:** migration `20270237` (written in phase 2, before the go-live decision) has no `brain_listing_create_config` table, no `go_live_at`, and the trigger and `enqueue_listing_create_ready` do not filter on go-live. Until that table exists with `go_live_at` set, the auto run skips everything as `before_go_live` (fail closed). Add the table, the go-live filters and the selftest cases before phase 6 applies.
- Auto-run auth to `ebay-manage-listing` is the service key as Bearer; that function accepts it only if the key is a JWT with role `service_role` (legacy key format). Check this in phase 6/7.
- Selftests: plan 28 p6 33/33, p7 52/52, p8 61/61, p9 38/38, p14 30/30, plan 52 164/164 (all exit 0). `27-policy-guard-p6` was already failing (3) and now also fails "no cron secret anywhere in brain-safe-act" by design.

## Phase 5 notes

Run 2026-12-13 (phase 5, code only; nothing deployed, applied, scheduled or sent to eBay):

- `brain-ebay-pulse` mode `listing_create_after_receive` (light, same auth as store, before sensors): scan (25), claim 5 (worker `pulse`), call `brain-safe-act` `listing_create_auto` per row (25 s each, 90 s run budget). Terminal outcomes are written by safe-act (worker repairs only if that write failed). Error: `nextRetry` backoff, `dead` at 5. Seatbelt refusal (flag off, cap, kill switch, away): row released in 10 min, no attempt spent. 401/403 releases and counts as a failed run. Dead rows or failed steps write one health decision + bell per ET day. `dry_run` previews due rows through `listing_create_auto` `dry_run` with no scan, claim or write.
- Go-live gap from phase 4 closed in the (still NOT APPLIED) migration: single-row `brain_listing_create_config` (RLS admin select, service all, guard refuses moving `go_live_at` earlier), trigger and scan filter on the receiving parcel's `inventory_received_at >= go_live_at`, null go-live queues nothing (`go_live_unset`), stamped `now()` once at apply (section 7). Health view adds `go_live_at`. SQL selftest adds section 8 (receive before go-live, scan no-backfill, null go-live, positive control, guard); rollback drops the config; check adds `check_8_go_live`.
- Cron files: `supabase/SETUP_LISTING_CREATE_AFTER_RECEIVE_CRON.sql` (placeholders) and `scripts/supabase/schedule-listing-create-after-receive-cron.mjs` (`*/10 * * * *`, 120000 ms). Catalog: `crewAutomations.js` Listing creation now plan 52 (status building). Runbook: `docs/ops/listing-create-after-receive.md`.
