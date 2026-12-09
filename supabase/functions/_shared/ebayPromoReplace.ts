// KK eBay threshold-promotion "end-and-recreate" percent change (brain/15-bundles-engine, 2026-12-09).
// Pure orchestration: no Deno, no URL imports, no node: imports, no network of its own. The caller
// (ebay-manage-listing action replace_promotion_discount) passes `call` (one eBay Marketing API request)
// and `sleep`. The p6 selftest drives it with a mocked eBay.
//
// Why: eBay refuses a discount change on a RUNNING (or PAUSED) item promotion:
//   38232 "You cannot update the promotion discount for an active promotion."
// eBay updateItemPromotion docs: "RUNNING or PAUSED promotions: You can change the endDate and the
// item's inventory but you cannot change the promotional discount or the promotion's start date."
// You can delete any discount except a RUNNING one, so (same path scripts/supabase/setup-beanie-ebay-discounts.mjs
// used): snapshot -> pause the old promo -> create a copy with the one new percent -> verify it ->
// delete the old (paused) promo. Any failure after the pause puts the original back (resume it, or
// recreate it from the snapshot when it was already deleted) and verifies that too.
// Never touches listings, offers or inventory; only /item_promotion and /promotion/{id}/pause|resume.

export type EbayCallResult = { ok: boolean; status: number; data: unknown; location?: string | null };
export type EbayCall = (method: string, path: string, body?: unknown) => Promise<EbayCallResult>;

export type ReplaceStep = { step: string; ok: boolean; status?: number; promotion_id?: string | null; detail?: string };

export type ReplaceInput = {
  promotionId: string;
  /** Tier to change (buy-2 = 2). */
  minQuantity: number;
  /** New percent for that tier. */
  percentOff: number;
  /** When set, the live percent of the tier must equal this or nothing is changed. */
  expectPercent?: number | null;
  call: EbayCall;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  /** Verify polls (default 8) and the delay between them (default 4000 ms). */
  verifyTries?: number;
  verifyDelayMs?: number;
  /** New promo startDate = now + this (default 5000 ms). */
  startDelayMs?: number;
};

export type ReplaceResult = {
  success: boolean;
  code: string;
  oldPromotionId: string;
  newPromotionId: string | null;
  /** The promotion that carries the group's discount after this call; null = unknown / none (check Seller Hub). */
  livePromotionId: string | null;
  livePercent: number | null;
  previousPercent: number | null;
  restored: boolean;
  restoreMode: "resume" | "recreate" | "none" | null;
  verifiedStatus: string | null;
  snapshot: Record<string, unknown> | null;
  steps: ReplaceStep[];
  warnings: string[];
  error: string | null;
};

export const REPLACEABLE_TYPES = ["ORDER_DISCOUNT", "VOLUME_DISCOUNT"] as const;
export const REPLACEABLE_STATUSES = ["RUNNING", "PAUSED"] as const;
/** A SCHEDULED promo whose start is at most this far away counts as verified (eBay flips it to RUNNING at start). */
export const SCHEDULED_GRACE_MS = 120_000;

/** Fields copied from the live promo into the recreate body (everything else eBay assigns). */
export const SNAPSHOT_FIELDS = [
  "name", "description", "marketplaceId", "promotionType", "promotionImageUrl", "priority",
  "applyDiscountToSingleItemOnly", "inventoryCriterion", "discountRules", "startDate", "endDate", "promotionStatus",
] as const;

function rec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function errText(data: unknown): string {
  try {
    const s = typeof data === "string" ? data : JSON.stringify(data);
    return (s || "").slice(0, 400);
  } catch {
    return String(data).slice(0, 400);
  }
}

/** Snapshot of the live promo: SNAPSHOT_FIELDS only (no ids, no eBay-computed fields). */
export function snapshotPromotion(live: unknown): Record<string, unknown> | null {
  const p = rec(live);
  if (!p) return null;
  const out: Record<string, unknown> = {};
  for (const k of SNAPSHOT_FIELDS) if (p[k] !== undefined && p[k] !== null) out[k] = JSON.parse(JSON.stringify(p[k]));
  return out;
}

/** Percent of the tier at minQuantity (percentageOffOrder, else percentageOffItem); null when absent. */
export function tierPercent(promo: unknown, minQuantity: number): number | null {
  const rules = Array.isArray(rec(promo)?.discountRules) ? rec(promo)!.discountRules as unknown[] : [];
  for (const r of rules) {
    const spec = rec(rec(r)?.discountSpecification);
    if (num(spec?.minQuantity) !== minQuantity) continue;
    const ben = rec(rec(r)?.discountBenefit);
    return num(ben?.percentageOffOrder ?? ben?.percentageOffItem);
  }
  return null;
}

/** inventoryCriterion without null members (eBay echoes nulls on GET; a create wants them absent). */
export function cleanCriterion(c: unknown): Record<string, unknown> | null {
  const o = rec(c);
  if (!o) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined) out[k] = v;
  return out;
}

/** "save 10%" -> "save 15%" in name/description, only for the exact old percent. */
export function swapPercentText(text: unknown, oldPct: number | null, newPct: number): unknown {
  if (typeof text !== "string" || oldPct === null || oldPct === newPct) return text;
  return text.replace(new RegExp("(^|[^0-9.])" + String(oldPct) + "%", "g"), "$1" + String(newPct) + "%");
}

/**
 * createItemPromotion body that copies the snapshot exactly except: the one tier percent, the percent
 * text in name/description, startDate (now + delay; a RUNNING promo's start is in the past), status SCHEDULED.
 * ruleOrder < 1 (eBay echoes -1 on ORDER_DISCOUNT) becomes the 1-based rule index.
 */
export function buildRecreateBody(snapshot: Record<string, unknown>, minQuantity: number, percentOff: number, startIso: string):
  { ok: true; body: Record<string, unknown> } | { ok: false; error: string } {
  const rules = Array.isArray(snapshot.discountRules) ? snapshot.discountRules as unknown[] : [];
  if (!rules.length) return { ok: false, error: "snapshot_has_no_rules" };
  const oldPct = tierPercent(snapshot, minQuantity);
  let matched = 0;
  const outRules = rules.map((r, idx) => {
    const rr = rec(r) ?? {};
    const spec = rec(rr.discountSpecification) ?? {};
    const ben = rec(rr.discountBenefit) ?? {};
    const order = num(rr.ruleOrder);
    const base: Record<string, unknown> = {
      ...rr,
      ruleOrder: order !== null && order >= 1 ? order : idx + 1,
      discountSpecification: { ...spec },
      discountBenefit: { ...ben },
    };
    if (num(spec.minQuantity) === minQuantity) {
      matched++;
      const key = "percentageOffItem" in ben && !("percentageOffOrder" in ben) ? "percentageOffItem" : "percentageOffOrder";
      base.discountBenefit = { ...ben, [key]: String(Math.round(percentOff)) };
    }
    return base;
  });
  if (matched !== 1) return { ok: false, error: matched ? "tier_matched_twice" : "tier_not_found" };
  const crit = cleanCriterion(snapshot.inventoryCriterion);
  if (!crit) return { ok: false, error: "snapshot_has_no_inventory_criterion" };
  const body: Record<string, unknown> = {};
  for (const k of SNAPSHOT_FIELDS) if (snapshot[k] !== undefined) body[k] = snapshot[k];
  body.name = swapPercentText(snapshot.name, oldPct, percentOff);
  if (snapshot.description !== undefined) body.description = swapPercentText(snapshot.description, oldPct, percentOff);
  body.discountRules = outRules;
  body.inventoryCriterion = crit;
  body.startDate = startIso;
  body.promotionStatus = "SCHEDULED";
  return { ok: true, body };
}

function idFrom(res: EbayCallResult): string | null {
  const d = rec(res.data);
  const id = typeof d?.promotionId === "string" && d.promotionId ? d.promotionId : null;
  if (id) return id;
  const loc = typeof res.location === "string" ? res.location : "";
  const tail = loc ? decodeURIComponent(loc.split("/").pop() || "") : "";
  return tail || null;
}

const enc = (id: string) => encodeURIComponent(id);

/**
 * Change one tier percent on a RUNNING/PAUSED ORDER_DISCOUNT or VOLUME_DISCOUNT by end-and-recreate.
 * Never throws: every outcome is a ReplaceResult (success true only when the new promo is verified).
 */
export async function replacePromotionDiscount(input: ReplaceInput): Promise<ReplaceResult> {
  const sleep = input.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = input.now ?? (() => new Date());
  const tries = Math.max(1, input.verifyTries ?? 8);
  const delay = Math.max(0, input.verifyDelayMs ?? 4000);
  const startDelay = Math.max(0, input.startDelayMs ?? 5000);
  const steps: ReplaceStep[] = [];
  const warnings: string[] = [];
  const oldId = String(input.promotionId || "").trim();
  const q = Math.trunc(Number(input.minQuantity));
  const pct = Math.round(Number(input.percentOff));
  const res = (o: Partial<ReplaceResult> & { success: boolean; code: string }): ReplaceResult => ({
    oldPromotionId: oldId,
    newPromotionId: null,
    livePromotionId: oldId,
    livePercent: null,
    previousPercent: null,
    restored: false,
    restoreMode: null,
    verifiedStatus: null,
    snapshot: null,
    error: null,
    ...o,
    steps,
    warnings,
  });
  const call = async (step: string, method: string, path: string, body?: unknown, promotion_id?: string | null): Promise<EbayCallResult> => {
    let r: EbayCallResult;
    try {
      r = await input.call(method, path, body);
    } catch (e) {
      r = { ok: false, status: 0, data: { error: String((e as Error)?.message ?? e) } };
    }
    steps.push({ step, ok: r.ok, status: r.status, promotion_id: promotion_id ?? null, ...(r.ok ? {} : { detail: errText(r.data) }) });
    return r;
  };

  if (!oldId) return res({ success: false, code: "invalid_input", error: "promotionId is required", livePromotionId: null });
  if (!Number.isFinite(q) || q < 1 || !Number.isFinite(pct) || pct < 0 || pct > 80) {
    return res({ success: false, code: "invalid_input", error: "minQuantity / percentOff out of range" });
  }

  // 1) Read + snapshot. Nothing changed yet on any failure here.
  const got = await call("read_original", "GET", "/item_promotion/" + oldId, undefined, oldId);
  if (!got.ok) return res({ success: false, code: "read_failed", error: "get original failed: " + errText(got.data) });
  const live = rec(got.data) ?? {};
  const snapshot = snapshotPromotion(live);
  const type = String(live.promotionType ?? "");
  const status = String(live.promotionStatus ?? "");
  const prevPct = tierPercent(live, q);
  const base = { snapshot, previousPercent: prevPct };
  if (!snapshot || !(REPLACEABLE_TYPES as readonly string[]).includes(type)) {
    return res({ ...base, success: false, code: "not_replaceable", error: "promotion type " + (type || "?") + " is not ORDER_DISCOUNT/VOLUME_DISCOUNT" });
  }
  if (!(REPLACEABLE_STATUSES as readonly string[]).includes(status)) {
    return res({ ...base, success: false, code: "not_replaceable", error: "promotion status " + (status || "?") + " is not RUNNING/PAUSED; use update_volume_discount" });
  }
  if (prevPct === null) return res({ ...base, success: false, code: "tier_not_found", error: "no live rule at quantity " + q });
  if (input.expectPercent !== null && input.expectPercent !== undefined && Math.round(prevPct) !== Math.round(Number(input.expectPercent))) {
    return res({ ...base, success: false, code: "live_percent_changed", livePercent: prevPct, error: "live " + prevPct + "% != expected " + input.expectPercent + "%" });
  }
  if (Math.round(prevPct) === pct) return res({ ...base, success: false, code: "no_change", livePercent: prevPct, error: "already " + pct + "%" });

  const startIso = () => new Date(now().getTime() + startDelay).toISOString();
  const built = buildRecreateBody(snapshot, q, pct, startIso());
  if (!built.ok) return res({ ...base, success: false, code: "build_failed", livePercent: prevPct, error: built.error });
  const wasRunning = status === "RUNNING";

  /** Poll a promo until RUNNING (or SCHEDULED starting within the grace window) with the wanted tier percent. */
  const verify = async (step: string, id: string, wantPct: number, wantPaused: boolean): Promise<{ ok: boolean; status: string | null; percent: number | null }> => {
    let lastStatus: string | null = null;
    let lastPct: number | null = null;
    for (let i = 0; i < tries; i++) {
      if (i > 0) await sleep(delay);
      const r = await call(step + "#" + (i + 1), "GET", "/item_promotion/" + id, undefined, id);
      if (!r.ok) continue;
      const p = rec(r.data) ?? {};
      lastStatus = String(p.promotionStatus ?? "");
      lastPct = tierPercent(p, q);
      if (lastPct === null || Math.round(lastPct) !== Math.round(wantPct)) continue;
      if (wantPaused ? lastStatus === "PAUSED" : lastStatus === "RUNNING") return { ok: true, status: lastStatus, percent: lastPct };
      if (!wantPaused && lastStatus === "SCHEDULED" && i === tries - 1) {
        const start = Date.parse(String(p.startDate ?? ""));
        if (Number.isFinite(start) && start - now().getTime() <= SCHEDULED_GRACE_MS) return { ok: true, status: "SCHEDULED", percent: lastPct };
      }
    }
    return { ok: false, status: lastStatus, percent: lastPct };
  };

  let oldDeleted = false;
  /** Put the original back: resume it if it still exists, else recreate it from the snapshot. Then verify. */
  const restore = async (why: string): Promise<ReplaceResult> => {
    if (!oldDeleted) {
      if (wasRunning) {
        const rr = await call("restore_resume_original", "POST", "/promotion/" + enc(oldId) + "/resume", undefined, oldId);
        if (!rr.ok) warnings.push("resume_failed");
      }
      const v = await verify("restore_verify_original", oldId, prevPct, !wasRunning);
      if (v.ok) {
        return res({ ...base, success: false, code: why + "_restored", restored: true, restoreMode: "resume", livePromotionId: oldId, livePercent: v.percent, verifiedStatus: v.status, error: why });
      }
      return res({ ...base, success: false, code: "restore_failed", restored: false, restoreMode: "resume", livePromotionId: null, error: why + "; original did not come back (" + (v.status ?? "unread") + ")" });
    }
    const back = buildRecreateBody(snapshot, q, prevPct, startIso());
    if (!back.ok) return res({ ...base, success: false, code: "restore_failed", restoreMode: "recreate", livePromotionId: null, error: why + "; restore body: " + back.error });
    const cr = await call("restore_recreate_original", "POST", "/item_promotion", back.body);
    const rid = cr.ok ? idFrom(cr) : null;
    if (!rid) return res({ ...base, success: false, code: "restore_failed", restoreMode: "recreate", livePromotionId: null, error: why + "; recreate original failed: " + errText(cr.data) });
    if (!wasRunning) await call("restore_pause_recreated", "POST", "/promotion/" + enc(rid) + "/pause", undefined, rid);
    const v = await verify("restore_verify_recreated", rid, prevPct, !wasRunning);
    if (v.ok) {
      return res({ ...base, success: false, code: why + "_restored", restored: true, restoreMode: "recreate", livePromotionId: rid, livePercent: v.percent, verifiedStatus: v.status, error: why });
    }
    return res({ ...base, success: false, code: "restore_failed", restoreMode: "recreate", livePromotionId: rid, error: why + "; recreated original " + rid + " not verified (" + (v.status ?? "unread") + ")" });
  };

  // 2) Pause the old (RUNNING) promo so it can be deleted and buyers never get both discounts.
  if (wasRunning) {
    const pz = await call("pause_original", "POST", "/promotion/" + enc(oldId) + "/pause", undefined, oldId);
    if (!pz.ok) return res({ ...base, success: false, code: "pause_failed", livePercent: prevPct, error: "pause original failed: " + errText(pz.data) });
  }

  // 3) Create the copy with the one new percent. If eBay refuses while the old one still exists,
  //    delete the (paused) old one and try once more.
  let cr = await call("create_new", "POST", "/item_promotion", built.body);
  let newId = cr.ok ? idFrom(cr) : null;
  if (!newId) {
    const del = await call("delete_original_before_retry", "DELETE", "/item_promotion/" + oldId, undefined, oldId);
    if (!del.ok) return await restore("create_failed");
    oldDeleted = true;
    const retryBody = buildRecreateBody(snapshot, q, pct, startIso());
    cr = retryBody.ok ? await call("create_new_retry", "POST", "/item_promotion", retryBody.body) : cr;
    newId = cr.ok ? idFrom(cr) : null;
    if (!newId) return await restore("create_failed");
  }

  // 4) Verify the new promo (RUNNING with the new percent).
  if (!wasRunning) await call("pause_new_to_match_original", "POST", "/promotion/" + enc(newId) + "/pause", undefined, newId);
  const v = await verify("verify_new", newId, pct, !wasRunning);
  if (!v.ok) {
    // Take the unverified copy down before the original comes back.
    const st = v.status;
    if (st === "RUNNING") await call("pause_unverified_new", "POST", "/promotion/" + enc(newId) + "/pause", undefined, newId);
    const dn = await call("delete_unverified_new", "DELETE", "/item_promotion/" + newId, undefined, newId);
    if (!dn.ok) warnings.push("unverified_new_not_deleted:" + newId);
    const r = await restore("verify_failed");
    return { ...r, newPromotionId: newId };
  }

  // 5) Delete the old (paused) promo. A failure leaves it paused (no buyer effect): warning only.
  if (!oldDeleted) {
    const del = await call("delete_original", "DELETE", "/item_promotion/" + oldId, undefined, oldId);
    if (del.ok) oldDeleted = true;
    else warnings.push("original_left_paused:" + oldId);
  }
  return res({
    ...base,
    success: true,
    code: "replaced",
    newPromotionId: newId,
    livePromotionId: newId,
    livePercent: v.percent,
    verifiedStatus: v.status,
  });
}
