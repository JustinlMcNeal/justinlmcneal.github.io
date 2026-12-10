# KK Brain policy guard - evidence

## Phase 12 paste smoke (GATED: owner go)

Justin submitted one test paste from the phone Policy notice form with "This is a test" checked, and said "done" at 1:24 AM ET 2026-12-10. Verified by Smojo (read-only SQL). The pasted text is not recorded here.

| Check | Value |
|---|---|
| acts_enabled before (step 1 baseline, 2026-12-10T06:15:53Z = 1:15 AM ET) | true |
| acts_enabled after (step 3) | true |
| Bell id | `289a199a-f44c-4a63-92ac-8423ca31000b` |
| Bell theme | `policy_warning` |
| Bell dedupe_key | `test:2026-12-10:policy-paste-16987a56` |
| Bell payload.is_test | true |
| Bell created_at | 2026-12-10T06:24:02Z (1:24 AM ET) |
| Decision id | `7e5936ab-e7aa-4c73-b230-5441546f6442` |
| Decision | lever `policy`, status `proposed`, is_test true |

Result: one policy_warning bell with a `test:` dedupe_key and is_test true; kill switch unchanged. No eBay call.
## Phase 13 official read smoke (GATED: owner go 1:28 AM ET 2026-12-10)

Ran once: `node scripts/supabase/invoke-brain-pulse.mjs --mode policy_ingest` (TOKEN_HELPER: `_shared/ebayUtils.ts`). GET only; no eBay write.

| Read | HTTP | Result |
|---|---|---|
| `GET /sell/compliance/v1/listing_violation_summary` | 404 | `http_404`. eBay decommissioned the Sell Compliance API on 2026-03-30 (developer deprecation list); no API replacement. |
| `GET /sell/analytics/v1/seller_standards_profile` | 403 | `http_403: scope_or_access: id_1100: Access denied`. Token scopes in `ebayUtils.ts` do not include `sell.analytics`. |

- Violation count: none read (the compliance read failed). Payload `violation_listings` = 0 means "not read", not "clean".
- Ingest wrote one decision `2f08f8aa-4699-4680-80db-ca94bbde3131` (lever `policy`, proposed, is_test false) and one bell `6d6b8eae-47ca-47a1-a05b-9c664da15b9e` (theme `policy_warning`, severity action, title "eBay compliance read: read failed", dedupe_key `2026-12-10:policy-ingest`, created 2026-12-10T06:28:57Z = 1:28 AM ET).
- acts_enabled: true before and after.
- Outcome: Blocked. Neither official read returned data.