-- ================================================================
-- KK Brain crew scoreboard view (brain/38-crew-bots-and-mobile phase 5)
-- v_brain_dept_scoreboard: one row per KK Crew department (the seven in
-- docs/plans/brain/01-foundation/ORG.md) with brain_decisions counts by
-- current status. Lever -> department map comes from
-- docs/plans/brain/38-crew-bots-and-mobile/ROUTING.md ("Lever ->
-- department map"). Settings / kill_switch / chat / other / unknown
-- levers belong to Smojo and are not a department row.
-- is_test rows are excluded. 'dismissed' is the status set by the
-- plan 05 bell triggers (owner_dismiss). No actor / bot names here.
-- security_invoker: callers see only what brain_decisions RLS allows
-- (admin-only select). anon and PUBLIC revoked; authenticated SELECT.
-- NOT APPLIED: phase 12 applies this with owner go via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- Re-apply safe: CREATE OR REPLACE VIEW (column list is fixed).
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_dept_scoreboard
WITH (security_invoker = true)
AS
WITH depts (department, sort_order) AS (
  VALUES
    ('Pulse/Analytics',  1),
    ('Listings',         2),
    ('Merch/Pricing',    3),
    ('Inventory/Parcel', 4),
    ('Marketing',        5),
    ('Support',          6),
    ('Advisor',          7)
),
mapped AS (
  SELECT
    CASE lower(d.lever)
      WHEN 'qty'            THEN 'Inventory/Parcel'
      WHEN 'restock_parcel' THEN 'Inventory/Parcel'
      WHEN 'supplier'       THEN 'Inventory/Parcel'
      WHEN 'listing'        THEN 'Listings'
      WHEN 'title'          THEN 'Listings'
      WHEN 'relist'         THEN 'Listings'
      WHEN 'propose_end'    THEN 'Listings'
      WHEN 'price'          THEN 'Merch/Pricing'
      WHEN 'ebay_price'     THEN 'Merch/Pricing'
      WHEN 'ads'            THEN 'Merch/Pricing'
      WHEN 'ebay_ads'       THEN 'Merch/Pricing'
      WHEN 'best_offer'     THEN 'Merch/Pricing'
      WHEN 'bundle'         THEN 'Merch/Pricing'
      WHEN 'promo'          THEN 'Marketing'
      WHEN 'support'        THEN 'Support'
      WHEN 'advisor'        THEN 'Advisor'
      WHEN 'gates'          THEN 'Advisor'
      WHEN 'health'         THEN 'Pulse/Analytics'
      WHEN 'score'          THEN 'Pulse/Analytics'
      WHEN 'learning'       THEN 'Pulse/Analytics'
      ELSE NULL  -- settings, kill_switch, chat, other, unknown -> Smojo
    END AS department,
    d.status,
    d.ts
  FROM public.brain_decisions d
  WHERE d.is_test IS NOT TRUE
)
SELECT
  dp.department,
  dp.sort_order,
  count(m.status)                                        ::integer AS total,
  count(*) FILTER (WHERE m.status = 'proposed')          ::integer AS proposed,
  count(*) FILTER (WHERE m.status = 'approved')          ::integer AS approved,
  count(*) FILTER (WHERE m.status = 'acted')             ::integer AS acted,
  count(*) FILTER (WHERE m.status = 'reverted')          ::integer AS reverted,
  count(*) FILTER (WHERE m.status = 'inconclusive')      ::integer AS inconclusive,
  count(*) FILTER (WHERE m.status = 'dismissed')         ::integer AS dismissed,
  count(*) FILTER (WHERE m.status = 'failed')            ::integer AS failed,
  count(*) FILTER (WHERE m.status = 'expired')           ::integer AS expired,
  max(m.ts)                                                        AS last_decision_at
FROM depts dp
LEFT JOIN mapped m ON m.department = dp.department
GROUP BY dp.department, dp.sort_order;

COMMENT ON VIEW public.v_brain_dept_scoreboard IS
  'KK Crew department scoreboard (plan 38 phase 5). brain_decisions counts by current status per department, lever map from 38-crew-bots-and-mobile/ROUTING.md; is_test rows excluded; Smojo levers (settings, kill_switch, chat, other, unknown) not a row. security_invoker; admin read via brain_decisions RLS.';

REVOKE ALL ON TABLE public.v_brain_dept_scoreboard FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.v_brain_dept_scoreboard FROM authenticated;
GRANT SELECT ON TABLE public.v_brain_dept_scoreboard TO authenticated;
GRANT SELECT ON TABLE public.v_brain_dept_scoreboard TO service_role;
