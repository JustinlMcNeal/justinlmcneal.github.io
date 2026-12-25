-- ================================================================
-- KK Brain bundle listing create (brain/53-bundle-listing-create phase 2)
--
-- NOT APPLIED. Apply only in gated phase 5 (auto-approved t183u) via
--   node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270238_bundle_listing_create.sql
-- Never supabase db push. Selftest after apply:
--   node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-bundle-listing-create-selftest.sql --expect-error brain_bundle_listing_create_selftest_passed
-- Check (SELECT-only): scripts/supabase/brain-bundle-listing-create-check.sql
-- Rollback:           scripts/supabase/brain-bundle-listing-create-rollback.sql
--
-- What this adds (README "Locked decisions"):
--   1. public.brain_bundle_pack_marks  one row per pack attempt (team mark or
--      profit-check trial). source team_mark|profit_check; kind
--      same_2pack|mixed; status marked|checking|held|created|published|
--      refused|skipped; hold_reason / refuse_reason; floor_cents_sum (summed
--      plan 54 hard floor of member units) and price_cents; is_test; last_result.
--      Open row (marked|checking|held|created): at most one per single+kind.
--      published requires price_cents > floor_cents_sum (both known).
--      RLS on: admin SELECT, service role ALL. Writes only via service role or
--      mark_bundle_pack (admin or service).
--   2. brain_bundle_pack_refuse_reason(p_codes text[])  pure code guard:
--      frozen adult coins KK-0025, KK-0034, KK-0034B, KK-0054 -> frozen_coin;
--      locked packs KK-0016B, KK-0017B, KK-0059B -> locked_pack.
--   3. brain_bundle_pack_member_refuse(p_product_ids uuid[])  DB guard over
--      members: missing product, ebay_do_not_list not false (fail closed),
--      site_only_backorder, frozen coin, locked pack. Null = allowed.
--   4. Trigger trg_brain_bundle_pack_marks_guard  BEFORE INSERT/UPDATE: any
--      row not refused/skipped must pass the code and member guards for its
--      single, members and pack (pack_code and pack_product_id).
--   5. mark_bundle_pack(p_single, p_kind, p_members, p_note)  team mark;
--      admin or service role only (else raises). Duplicate open mark returns
--      the existing row. A refused mark is stored as refused, never created.
--   6. brain_settings seeds (kept if set):
--      act_type_enabled.bundle_listing_auto = false
--      daily_caps.bundle_listing_auto      = 2
--
-- Functions: SECURITY DEFINER, search_path = public. Guards EXECUTE service_role
-- only; mark_bundle_pack EXECUTE authenticated + service_role with an internal
-- admin-or-service check. No Edge function. No listing write.
-- Re-apply safe: IF NOT EXISTS / CREATE OR REPLACE; seeds keep existing values.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. Pack marks / trials table
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brain_bundle_pack_marks (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  single_product_id  uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  member_product_ids uuid[] NOT NULL,
  pack_product_id    uuid NULL REFERENCES public.products(id) ON DELETE SET NULL,
  pack_code          text NULL,
  kind               text NOT NULL DEFAULT 'same_2pack',
  source             text NOT NULL DEFAULT 'team_mark',
  status             text NOT NULL DEFAULT 'marked',
  hold_reason        text NULL,
  refuse_reason      text NULL,
  floor_cents_sum    integer NULL,
  price_cents        integer NULL,
  is_test            boolean NOT NULL DEFAULT false,
  marked_by          uuid NULL,
  note               text NULL,
  last_result        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brain_bundle_pack_marks_kind_check   CHECK (kind IN ('same_2pack', 'mixed')),
  CONSTRAINT brain_bundle_pack_marks_source_check CHECK (source IN ('team_mark', 'profit_check')),
  CONSTRAINT brain_bundle_pack_marks_status_check
    CHECK (status IN ('marked', 'checking', 'held', 'created', 'published', 'refused', 'skipped')),
  CONSTRAINT brain_bundle_pack_marks_members_check
    CHECK (cardinality(member_product_ids) BETWEEN 2 AND 6),
  CONSTRAINT brain_bundle_pack_marks_same_check
    CHECK (kind <> 'same_2pack'
           OR (cardinality(member_product_ids) = 2
               AND member_product_ids[1] = single_product_id
               AND member_product_ids[2] = single_product_id)),
  CONSTRAINT brain_bundle_pack_marks_held_reason_check
    CHECK (status <> 'held' OR NULLIF(btrim(COALESCE(hold_reason, '')), '') IS NOT NULL),
  CONSTRAINT brain_bundle_pack_marks_refused_reason_check
    CHECK (status <> 'refused' OR NULLIF(btrim(COALESCE(refuse_reason, '')), '') IS NOT NULL),
  CONSTRAINT brain_bundle_pack_marks_price_floor_check
    CHECK (status <> 'published'
           OR (floor_cents_sum IS NOT NULL AND price_cents IS NOT NULL AND price_cents > floor_cents_sum)),
  CONSTRAINT brain_bundle_pack_marks_cents_check
    CHECK ((floor_cents_sum IS NULL OR floor_cents_sum > 0) AND (price_cents IS NULL OR price_cents > 0))
);

COMMENT ON TABLE public.brain_bundle_pack_marks IS
  'Plan 53: bundle pack marks (team) and trials (profit check). One open row (marked/checking/held/created) per single+kind. Published needs price above the summed plan 54 hard floor. Frozen coins, locked packs, do-not-list and backorder members refused by trigger. Admin read, service role write; team marks via mark_bundle_pack.';

CREATE UNIQUE INDEX IF NOT EXISTS brain_bundle_pack_marks_open_uidx
  ON public.brain_bundle_pack_marks (single_product_id, kind)
  WHERE status IN ('marked', 'checking', 'held', 'created');

CREATE INDEX IF NOT EXISTS brain_bundle_pack_marks_status_idx
  ON public.brain_bundle_pack_marks (status, updated_at DESC);

DROP TRIGGER IF EXISTS trg_brain_bundle_pack_marks_updated_at ON public.brain_bundle_pack_marks;
CREATE TRIGGER trg_brain_bundle_pack_marks_updated_at
  BEFORE UPDATE ON public.brain_bundle_pack_marks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.brain_bundle_pack_marks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brain_bundle_pack_marks_admin_select ON public.brain_bundle_pack_marks;
CREATE POLICY brain_bundle_pack_marks_admin_select ON public.brain_bundle_pack_marks
  FOR SELECT TO authenticated USING (COALESCE(public.is_admin(), false));

DROP POLICY IF EXISTS brain_bundle_pack_marks_service_all ON public.brain_bundle_pack_marks;
CREATE POLICY brain_bundle_pack_marks_service_all ON public.brain_bundle_pack_marks
  FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE public.brain_bundle_pack_marks FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.brain_bundle_pack_marks TO authenticated;
GRANT ALL ON TABLE public.brain_bundle_pack_marks TO service_role;

-- ---------------------------------------------------------------
-- 2. Code guard (frozen coins, locked packs)
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_bundle_pack_refuse_reason(p_codes text[])
RETURNS text
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM unnest(COALESCE(p_codes, '{}'::text[])) c
                  WHERE upper(btrim(c)) IN ('KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054')) THEN 'frozen_coin'
    WHEN EXISTS (SELECT 1 FROM unnest(COALESCE(p_codes, '{}'::text[])) c
                  WHERE upper(btrim(c)) IN ('KK-0016B', 'KK-0017B', 'KK-0059B')) THEN 'locked_pack'
    ELSE NULL
  END;
$$;

COMMENT ON FUNCTION public.brain_bundle_pack_refuse_reason(text[]) IS
  'Plan 53: frozen_coin for KK-0025, KK-0034, KK-0034B, KK-0054; locked_pack for KK-0016B, KK-0017B, KK-0059B; else null. Service role only.';

REVOKE ALL ON FUNCTION public.brain_bundle_pack_refuse_reason(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brain_bundle_pack_refuse_reason(text[]) TO service_role;

-- ---------------------------------------------------------------
-- 3. Member guard (fail closed)
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.brain_bundle_pack_member_refuse(p_product_ids uuid[])
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ids   uuid[] := ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(p_product_ids, '{}'::uuid[])) x WHERE x IS NOT NULL);
  v_found integer;
  v_codes text[];
  v_code  text;
BEGIN
  IF cardinality(v_ids) = 0 THEN
    RETURN 'no_members';
  END IF;

  SELECT count(*), array_agg(COALESCE(p.code, ''))
    INTO v_found, v_codes
    FROM public.products p
   WHERE p.id = ANY (v_ids);

  IF v_found < cardinality(v_ids) THEN
    RETURN 'member_missing';
  END IF;

  v_code := public.brain_bundle_pack_refuse_reason(v_codes);
  IF v_code IS NOT NULL THEN
    RETURN v_code;
  END IF;

  IF EXISTS (SELECT 1 FROM public.products p
              WHERE p.id = ANY (v_ids) AND p.ebay_do_not_list IS NOT FALSE) THEN
    RETURN 'do_not_list';
  END IF;

  IF EXISTS (SELECT 1 FROM public.products p
              WHERE p.id = ANY (v_ids) AND p.site_only_backorder IS TRUE) THEN
    RETURN 'backorder';
  END IF;

  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.brain_bundle_pack_member_refuse(uuid[]) IS
  'Plan 53: refuse reason for pack members or pack product: no_members, member_missing, frozen_coin, locked_pack, do_not_list (null counts as do-not-list), backorder; null = allowed. Service role only.';

REVOKE ALL ON FUNCTION public.brain_bundle_pack_member_refuse(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brain_bundle_pack_member_refuse(uuid[]) TO service_role;

-- ---------------------------------------------------------------
-- 4. Guard trigger
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_brain_bundle_pack_marks_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reason text;
  v_ids    uuid[];
BEGIN
  IF NEW.status IN ('refused', 'skipped') THEN
    RETURN NEW;
  END IF;

  v_reason := public.brain_bundle_pack_refuse_reason(ARRAY[NEW.pack_code]);
  IF v_reason IS NULL THEN
    v_ids := array_append(NEW.member_product_ids, NEW.single_product_id);
    IF NEW.pack_product_id IS NOT NULL THEN
      v_ids := array_append(v_ids, NEW.pack_product_id);
    END IF;
    v_reason := public.brain_bundle_pack_member_refuse(v_ids);
  END IF;

  IF v_reason IS NOT NULL THEN
    RAISE EXCEPTION 'brain_bundle_pack_refused: %', v_reason;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_brain_bundle_pack_marks_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_brain_bundle_pack_marks_guard ON public.brain_bundle_pack_marks;
CREATE TRIGGER trg_brain_bundle_pack_marks_guard
  BEFORE INSERT OR UPDATE ON public.brain_bundle_pack_marks
  FOR EACH ROW EXECUTE FUNCTION public.trg_brain_bundle_pack_marks_guard();

-- ---------------------------------------------------------------
-- 5. Team mark RPC (admin or service role)
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_bundle_pack(
  p_single  uuid,
  p_kind    text DEFAULT 'same_2pack',
  p_members uuid[] DEFAULT NULL,
  p_note    text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_members uuid[];
  v_reason  text;
  v_id      uuid;
  v_kind    text := COALESCE(NULLIF(btrim(p_kind), ''), 'same_2pack');
BEGIN
  IF NOT (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role') THEN
    RAISE EXCEPTION 'mark_bundle_pack: admin or service role only' USING ERRCODE = '42501';
  END IF;
  IF p_single IS NULL THEN
    RAISE EXCEPTION 'mark_bundle_pack: single product required';
  END IF;

  v_members := CASE WHEN v_kind = 'same_2pack' THEN ARRAY[p_single, p_single] ELSE p_members END;
  IF v_kind = 'mixed' AND NOT (p_single = ANY (COALESCE(v_members, '{}'::uuid[]))) THEN
    RAISE EXCEPTION 'mark_bundle_pack: mixed members must include the single';
  END IF;

  SELECT m.id INTO v_id
    FROM public.brain_bundle_pack_marks m
   WHERE m.single_product_id = p_single AND m.kind = v_kind
     AND m.status IN ('marked', 'checking', 'held', 'created')
   LIMIT 1;
  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'id', v_id, 'status', 'existing');
  END IF;

  v_reason := public.brain_bundle_pack_member_refuse(array_append(v_members, p_single));

  INSERT INTO public.brain_bundle_pack_marks
    (single_product_id, member_product_ids, kind, source, status, refuse_reason, marked_by, note)
  VALUES
    (p_single, v_members, v_kind, 'team_mark',
     CASE WHEN v_reason IS NULL THEN 'marked' ELSE 'refused' END,
     v_reason, auth.uid(), NULLIF(btrim(COALESCE(p_note, '')), ''))
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', v_reason IS NULL, 'id', v_id,
                            'status', CASE WHEN v_reason IS NULL THEN 'marked' ELSE 'refused' END,
                            'refuse_reason', v_reason);
END;
$$;

COMMENT ON FUNCTION public.mark_bundle_pack(uuid, text, uuid[], text) IS
  'Plan 53: team mark for a bundle pack. Admin or service role only. Same-item 2-pack by default; existing open mark returned; refused members stored as refused (never created). A mark still needs the profit check before any pack is created.';

REVOKE ALL ON FUNCTION public.mark_bundle_pack(uuid, text, uuid[], text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_bundle_pack(uuid, text, uuid[], text) TO authenticated, service_role;

-- ---------------------------------------------------------------
-- 6. Seeds (kept if already set)
-- ---------------------------------------------------------------
UPDATE public.brain_settings
   SET act_type_enabled = COALESCE(act_type_enabled, '{}'::jsonb) || jsonb_build_object('bundle_listing_auto', false),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(act_type_enabled, '{}'::jsonb) ? 'bundle_listing_auto');

UPDATE public.brain_settings
   SET daily_caps = COALESCE(daily_caps, '{}'::jsonb) || jsonb_build_object('bundle_listing_auto', 2),
       updated_at = now()
 WHERE id = 1
   AND NOT (COALESCE(daily_caps, '{}'::jsonb) ? 'bundle_listing_auto');
