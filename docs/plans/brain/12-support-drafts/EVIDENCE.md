# KK Brain support drafts — evidence

_Status codes and ids only. Never buyer text, draft text, tokens, or keys._

## Phase 12 — apply + deploy + 401 (2026-12-08)

_Owner go: Justin, "go plan 12 phase 12" (2026-12-08 7:05 PM ET). Gated phase 12 only; phase 13 still waits for Justin._

| Step | Result |
|---|---|
| Migration `20261226_brain_support_drafts.sql` via `brain-exec-sql.mjs --file` | `APPLIED` (rows=0), exit 0. No `supabase db push`. |
| SQL self-test `brain-support-selftest.sql --expect-error brain_support_selftest_passed` | `PASS` — rolled back with expected message |
| Node self-test `scripts/brain/brain-support-selftest.mjs` | 16 passed, 0 failed |
| `brain-support-check.sql --split` | check_1 all objects present (table, view, dedupe index, guard trigger + fn); check_2 `bad_grants` = 0; check_3 `view_security_invoker` = true; check_4 no rows; check_5 all 0; check_6 `dup_external` = 0; check_7/8 empty |
| `--audit-rls brain_support_drafts --views v_brain_support_queue` | `RLS_AUDIT_PASSED` — RLS on; policies admin_select(SELECT) + service_role_all(ALL); anon/PUBLIC denied; authenticated SELECT-only; non-admin SELECT 0 rows; REST anon probe 401 on table + view |
| `role_table_grants` anon / PUBLIC on table + view | 0 / 0 |
| Deploy `brain-ebay-pulse` (`--no-verify-jwt`) | Deployed, exit 0 |
| Deploy `brain-safe-act` (`--no-verify-jwt`) | Deployed, exit 0 |
| Function count | Unchanged (redeploy of existing functions only; 98 ACTIVE listed after) |
| `brain_settings` `act_type_enabled.support_send` / `daily_caps.support_send` keys | absent / absent (not enabled) |
| `SUPPORT_CAN_SEND` in `brain-safe-act` | `false` (unchanged) |

### 401 probes (POST `https://yxdzvzscufkvewecvagq.supabase.co/functions/v1/<fn>`, body `{"mode":"support","action":"paste"}`)

| Function | Unauthenticated | Forged unsigned `service_role` JWT (`alg:none`, empty sig) |
|---|---|---|
| `brain-ebay-pulse` | **401** | **401** |
| `brain-safe-act` | **401** | **401** |

- Security advisor: not run from this host (Supabase connector not signed in); SQL RLS/grant audit above is clean.
- No eBay API calls, no buyer messages, no marketplace writes, no git push.

## Phase 13 — one-message smoke, copy-paste mode (2026-12-08)

_Owner go: Justin, "go plan 12 phase 13" (2026-12-08 7:15 PM ET). Gated phase 13 only. can_send = false, so no send was attempted against eBay; live send smoke deferred until Justin adds `commerce.message`._

Script: `node scripts/brain/brain-support-smoke.mjs` → `SUPPORT_SMOKE_PASSED`, exit 0. Synthetic text only, `is_test` true.

| Step | Result |
|---|---|
| Test draft id | `0a3c78e4-680b-43fc-b9f3-d433a15b89b7` (decision `90042af1-9ea2-4897-9ffc-1d32762db344`, bell `9c3c40cd-0171-4916-b097-783ddd4738b9`) |
| Paste (pulse `mode:"support"`, admin JWT) | 200 ok → status `draft`; push skipped (`is_test`) |
| `v_brain_support_queue` | test row excluded (`NOT is_test`) |
| Approve | 200 ok → status `approved` |
| `brain-safe-act` `support_send` | refused `can_send_false`; status stays `approved`; `brain_act_log` support_send rows unchanged; no eBay call |
| Copy | 200 ok → status `copied` |
| `act_type_enabled.support_send` / `daily_caps.support_send` | absent / absent (before and after) |
| Cleanup | test draft deleted (0 remaining); smoke bell deleted; decision kept (FK to decision events), flagged `is_test` so excluded |

- Zero buyer messages, zero eBay API calls, zero marketplace writes, no git push. Admin JWT signed out after run.
