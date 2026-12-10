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