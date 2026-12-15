/** brain/26-analytics-views phase 3 — analytics views flag + old-vs-new sensor compare.
 *
 * No imports, no env, no network. Callers pass a service-role client (only readAnalyticsViewsFlag /
 * writeAnalyticsViewsFlag touch it, and only brain_settings id = 1).
 * Flag rule: sensors read the five v_brain_* analytics views only when
 * brain_settings.act_type_enabled.analytics_views is exactly true. Missing, false, "true", null,
 * malformed settings or any read error => old queries.
 * Enable rule: turning the flag on needs a fresh compare with zero diff and no sensor errors.
 */

// deno-lint-ignore no-explicit-any
type Sb = any;

export const ANALYTICS_VIEWS_FLAG = "analytics_views";

export const ANALYTICS_VIEWS = [
  "v_brain_sku_velocity",
  "v_brain_sku_profit_unit",
  "v_brain_listing_health",
  "v_brain_sku_cover",
  "v_brain_sku_ads",
] as const;

export type CompareItem = {
  id: string;
  theme?: string;
  severity?: string;
  sku?: string | null;
  title?: string;
  detail?: string;
};

export type SensorDiff = {
  old_count: number;
  new_count: number;
  only_old: string[];
  only_new: string[];
  changed: string[];
  diff_count: number;
  zero: boolean;
};

export type SensorPair = {
  old: () => Promise<CompareItem[]>;
  views: () => Promise<CompareItem[]>;
};

export type CompareResult = {
  ok: boolean;
  zero: boolean;
  total_diff: number;
  errors: string[];
  sensors: Record<string, SensorDiff | { error: string }>;
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v != null && typeof v === "object" && !Array.isArray(v);
}

/** True only when act_type_enabled is a plain object that owns analytics_views === true. */
export function isAnalyticsFlagOn(actTypeEnabled: unknown): boolean {
  if (!isPlainObject(actTypeEnabled)) return false;
  return Object.prototype.hasOwnProperty.call(actTypeEnabled, ANALYTICS_VIEWS_FLAG) &&
    actTypeEnabled[ANALYTICS_VIEWS_FLAG] === true;
}

/** Read the flag. Never throws; unreadable => { on: false, readable: false } (old queries). */
export async function readAnalyticsViewsFlag(
  client: Sb,
): Promise<{ on: boolean; readable: boolean; value: unknown; error?: string }> {
  try {
    const { data, error } = await client
      .from("brain_settings")
      .select("act_type_enabled")
      .eq("id", 1)
      .maybeSingle();
    if (error) return { on: false, readable: false, value: null, error: String(error.message || error) };
    if (!data || !isPlainObject(data.act_type_enabled)) {
      return { on: false, readable: false, value: null, error: "act_type_enabled_unreadable" };
    }
    const value = Object.prototype.hasOwnProperty.call(data.act_type_enabled, ANALYTICS_VIEWS_FLAG)
      ? data.act_type_enabled[ANALYTICS_VIEWS_FLAG]
      : null;
    return { on: isAnalyticsFlagOn(data.act_type_enabled), readable: true, value };
  } catch (e) {
    return { on: false, readable: false, value: null, error: e instanceof Error ? e.message : String(e) };
  }
}

function fingerprint(i: CompareItem): string {
  return JSON.stringify([i.theme ?? null, i.severity ?? null, i.sku ?? null, i.title ?? null, i.detail ?? null]);
}

/** Diff two sensor outputs by item id; same id with different theme/severity/sku/title/detail => changed. */
export function diffPulseItems(oldItems: CompareItem[], newItems: CompareItem[]): SensorDiff {
  const a = new Map<string, string>();
  const b = new Map<string, string>();
  for (const i of oldItems || []) a.set(String(i.id), fingerprint(i));
  for (const i of newItems || []) b.set(String(i.id), fingerprint(i));
  const only_old = [...a.keys()].filter((k) => !b.has(k)).sort();
  const only_new = [...b.keys()].filter((k) => !a.has(k)).sort();
  const changed = [...a.keys()].filter((k) => b.has(k) && a.get(k) !== b.get(k)).sort();
  const diff_count = only_old.length + only_new.length + changed.length;
  return { old_count: a.size, new_count: b.size, only_old, only_new, changed, diff_count, zero: diff_count === 0 };
}

/** Run each old/views pair. Any thrown error marks that sensor errored and the compare not zero. */
export async function compareSensorPairs(pairs: Record<string, SensorPair>): Promise<CompareResult> {
  const sensors: CompareResult["sensors"] = {};
  const errors: string[] = [];
  let total = 0;
  for (const name of Object.keys(pairs).sort()) {
    try {
      const [o, n] = await Promise.all([pairs[name].old(), pairs[name].views()]);
      const d = diffPulseItems(o, n);
      sensors[name] = d;
      total += d.diff_count;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      sensors[name] = { error: msg };
      errors.push(name + ":" + msg);
    }
  }
  const ran = Object.keys(pairs).length > 0;
  return { ok: errors.length === 0, zero: ran && errors.length === 0 && total === 0, total_diff: total, errors, sensors };
}

/** Enabling needs a compare that ran, had no errors and zero diff. Disabling is always allowed. */
export function decideFlagChange(enable: boolean, compare: CompareResult | null): { allowed: boolean; reason: string } {
  if (!enable) return { allowed: true, reason: "disable_always_allowed" };
  if (!compare) return { allowed: false, reason: "compare_missing" };
  if (!compare.ok) return { allowed: false, reason: "compare_errors" };
  if (!compare.zero) return { allowed: false, reason: "compare_diff_nonzero" };
  return { allowed: true, reason: "compare_zero" };
}

/** Merge analytics_views into brain_settings id = 1 act_type_enabled. Throws on any read/write error. */
export async function writeAnalyticsViewsFlag(client: Sb, on: boolean): Promise<void> {
  const { data, error } = await client.from("brain_settings").select("act_type_enabled").eq("id", 1).maybeSingle();
  if (error) throw new Error("analytics_flag_read:" + String(error.message || error));
  if (!data || !isPlainObject(data.act_type_enabled)) throw new Error("analytics_flag_read:act_type_enabled_unreadable");
  const next = { ...data.act_type_enabled, [ANALYTICS_VIEWS_FLAG]: on === true };
  const { error: upErr } = await client.from("brain_settings").update({ act_type_enabled: next }).eq("id", 1);
  if (upErr) throw new Error("analytics_flag_write:" + String(upErr.message || upErr));
}
