# Plan 29 evidence

## Phase 13 - apply, deploy, push (2026-12-13, Justin go "go 29 phase 13")

| Check | Result |
|---|---|
| Migration `20270216_v_brain_image_gaps.sql` | Applied via `brain-exec-sql.mjs --file` (no `db push`). |
| Migration `20270216b_brain_image_staging.sql` | Applied via `brain-exec-sql.mjs --file`. Creates `brain_image_originals` (append-only trigger), `brain_image_jobs`, private staging bucket policy. |
| RLS audit `brain_image_originals` | RLS_AUDIT_PASSED (re-run; the first run right after the apply reported 1 failure, a later full re-run passed with RLS on, admin-only SELECT policy, anon/PUBLIC denied, REST anon probe 401). |
| RLS audit `brain_image_jobs` | RLS_AUDIT_PASSED (same note). |
| Extra view audit (not required by the block) | `v_brain_image_gaps` has `security_invoker=true`, but a non-admin authenticated read returned 76 rows (expected 0 for admin-only). It exposes product gap flags only; open item for the plan close. |
| Deploy `brain-safe-act` | Deployed to yxdzvzscufkvewecvagq with `--no-verify-jwt`. |
| Deploy `brain-ebay-pulse` | Deployed to yxdzvzscufkvewecvagq with `--no-verify-jwt`. |
| Unauthenticated POST `brain-safe-act` | HTTP 401. |
| Unauthenticated POST `brain-ebay-pulse` | HTTP 401. |
| Function count | Unchanged: `[functions.*]` blocks 18, function folders 102 (phase 1 said 101 excluding `_shared`). No new function. |
| `ebay_image_set` flag | Not present in `brain_settings.act_type_enabled` (fails closed = off). Not turned on. |
| Selftests before push | p5 48, p6 19, p7 25, p8 27, p11 38, p12 46: all passed, 0 failed. |
| eBay / generator / update_item | None called. |

## Phase 14 - one-SKU image smoke on KK-0069 (2026-12-13, Justin go "go 29 phase 14")

Listing: koi KK-0069, eBay item 377636107901, single SKU (no group key), `ebay_do_not_list` false, `site_only_backorder` false (read from `products`, exact false). Only listing touched.

| Step | Result |
|---|---|
| Job | `brain_image_jobs` `dd2dd9df-63a8-478c-840e-5f2ba9673102`, all smoke rows `is_test` true. No generator, no spend, real photos only. |
| Set used | `get_item` showed 3 URLs (main-1600, gallery-2, gallery-3). `image_confirm` refuses an apply set identical to the live set (`no_change`, order-sensitive), so a literal round-trip cannot be applied. The smoke swapped photos 2 and 3 (same three real photos; photo 1 / main unchanged), then undid it. |
| Refuse when off | `image_confirm` with `ebay_image_set` unset: `image_set_disabled`. |
| Gate | With the flag on, the seatbelt refused: `daily_cap_unconfigured` for `ebay_image_set`. Set `brain_settings.daily_caps.ebay_image_set` = 2 (left in place; harmless while the flag is off). |
| Apply | `image_confirm` ok. Act id `ae8dd363-a065-443b-a7af-234c430280d8`, decision `df4947d9-e62c-437c-ace0-ca62480870c9` (acted), experiment `7f0b3091-516a-43a1-ab0c-a0b0843e0264` (10 days). One `update_item` with `imageUrls` + live quantity 10. URLs before 3, after 3 (order 1,3,2). |
| Read back after apply | Live `get_item`: [main-1600, gallery-3, gallery-2], quantity 10. |
| Undo | `image_undo` ok. Undo act id `7cd59181-e707-4b00-a57b-1c6aca9337dd` (undo_of the apply), undo decision `82473cd1-889e-4498-9cdc-a99e7a53a321`. Apply act now `undone`, job `reverted`, decision `reverted`, experiment reverted. Restored 3 URLs. |
| Read back after undo | Live `get_item`: original 3 URLs in the original order (byte-identical to the before read). Rest of item and offer identical: $12.99, qty 10, Best Offer 10.99/9.99. Ad (8%, ad 4742943564017) and volume promo `1616568972607@EBAY_US` untouched. |
| Originals | `brain_image_originals` holds 4 URLs for the product (append-only). |
| Flag | `ebay_image_set` set back to false (explicit). |
| Raw files | `docs/plans/brain/_listing-snapshots/koi-0069-image-smoke-*-2026-12-13.json`; helper `scripts/supabase/image-smoke-0069.mjs`. |

Open items: `v_brain_image_gaps` is readable by non-admin authenticated users (phase 13 note); plan 29 README says admin-only. Phase 15 runbook should record the `image_confirm` no-change rule and the daily cap.
