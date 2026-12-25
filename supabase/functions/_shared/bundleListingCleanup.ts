// Clean up stale bundle hold notifications/decisions and Revive plan53_bundle_mark
// experiments when bundle_create_auto resolves a pack mark (refused, skipped, or published).
// Zero node:* imports (Deno Edge Function compatible). Fail-open by design.

import { BUNDLE_LISTING_THEME, HOLD_BELL_PREFIX } from "./bundleListingCreateCore.ts";

// deno-lint-ignore no-explicit-any
type Svc = any;

export type BundleResolveOutcome = "refused" | "skipped" | "published";

export type BundleCleanupResult = {
  notificationsDismissed: number;
  decisionsExpired: number;
  experimentsCancelled: number;
};

function isReviveBundleMarkRow(e: { status?: unknown; lever?: unknown; policy_flags?: unknown }): boolean {
  if (String(e?.status ?? "").trim() !== "proposed" || String(e?.lever ?? "").trim() !== "bundle") return false;
  const f = e?.policy_flags && typeof e.policy_flags === "object" ? (e.policy_flags as Record<string, unknown>) : {};
  return f.revive === true && f.revive_route === "plan53_bundle_mark";
}

function buildStatusNote(outcome: BundleResolveOutcome, reason?: string | null): string {
  const clean = typeof reason === "string" ? reason.trim() : "";
  return clean ? `bundle_mark_${outcome}:${clean}`.slice(0, 120) : `bundle_mark_${outcome}`;
}

/**
 * When a bundle pack mark transitions out of open/held into refused, skipped, or published:
 * 1) Dismiss any open bundle_listing_hold notifications for packKey and expire their
 *    proposed new_bundle decisions (plus any earlier-day hold decisions for the same packKey).
 * 2) Cancel any open Revive plan53_bundle_mark proposed bundle experiment for singleSku
 *    so the Performance page stops showing "Proposed bundle on eBay" after resolution.
 * Skips all writes when isTest is true. Never throws.
 */
export async function closeResolvedBundleArtifacts(
  service: Svc,
  opts: {
    packKey?: string | null;
    singleSku?: string | null;
    outcome: BundleResolveOutcome;
    reason?: string | null;
    isTest?: boolean;
    nowMs?: number;
  },
): Promise<BundleCleanupResult> {
  const out: BundleCleanupResult = { notificationsDismissed: 0, decisionsExpired: 0, experimentsCancelled: 0 };
  if (opts.isTest) return out;
  const nowIso = new Date(opts.nowMs ?? Date.now()).toISOString();
  const note = buildStatusNote(opts.outcome, opts.reason);
  const packKey = typeof opts.packKey === "string" ? opts.packKey.trim() : "";
  const singleSku = typeof opts.singleSku === "string" ? opts.singleSku.trim() : "";

  // 1) Dismiss open hold notifications & expire proposed new_bundle hold decisions for packKey.
  if (packKey) {
    try {
      const openNotifs = await service
        .from("brain_notifications")
        .select("id, decision_id")
        .eq("theme", BUNDLE_LISTING_THEME)
        .eq("payload->>item_id", packKey)
        .eq("payload->>kind", "bundle_listing_hold")
        .is("dismissed_at", null)
        .is("acted_at", null);
      const rows = !openNotifs?.error && Array.isArray(openNotifs?.data) ? openNotifs.data : [];
      const notifIds = rows.map((r: { id?: unknown }) => r.id).filter(Boolean);
      const linkedDecisionIds = new Set<string>(
        rows.map((r: { decision_id?: unknown }) => (typeof r.decision_id === "string" ? r.decision_id : "")).filter(Boolean),
      );
      if (notifIds.length) {
        const up = await service.from("brain_notifications").update({ dismissed_at: nowIso }).in("id", notifIds);
        if (!up?.error) out.notificationsDismissed = notifIds.length;
      }

      const openDecs = await service
        .from("brain_decisions")
        .select("id")
        .eq("lever", "new_bundle")
        .eq("status", "proposed")
        .eq("is_test", false)
        .like("dedupe_key", `${HOLD_BELL_PREFIX}:${packKey}:%`);
      if (!openDecs?.error && Array.isArray(openDecs?.data)) {
        for (const d of openDecs.data) {
          if (typeof d?.id === "string" && d.id) linkedDecisionIds.add(d.id);
        }
      }
      const decIds = [...linkedDecisionIds];
      if (decIds.length) {
        const upDec = await service
          .from("brain_decisions")
          .update({ status: "expired", status_note: note })
          .in("id", decIds)
          .eq("status", "proposed");
        if (!upDec?.error) out.decisionsExpired = decIds.length;
      }
    } catch {
      // fail-open
    }
  }

  // 2) Cancel open Revive plan53_bundle_mark proposed bundle experiments for singleSku.
  if (singleSku) {
    try {
      const openExp = await service
        .from("brain_experiments")
        .select("id, status, lever, policy_flags")
        .eq("sku", singleSku)
        .eq("lever", "bundle")
        .eq("status", "proposed")
        .eq("is_test", false);
      const expRows = !openExp?.error && Array.isArray(openExp?.data) ? openExp.data : [];
      const reviveIds = expRows.filter(isReviveBundleMarkRow).map((e: { id?: unknown }) => e.id).filter(Boolean);
      if (reviveIds.length) {
        const upExp = await service
          .from("brain_experiments")
          .update({
            status: "cancelled",
            closed_reason: `bundle_mark_${opts.outcome}`,
            status_note: note,
          })
          .in("id", reviveIds)
          .eq("status", "proposed");
        if (!upExp?.error) out.experimentsCancelled = reviveIds.length;
      }
    } catch {
      // fail-open
    }
  }

  return out;
}
