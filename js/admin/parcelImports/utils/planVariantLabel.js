/** Display label for a planned parcel row. Saved variant_label wins; otherwise list active catalog variant names. */

const PLACEHOLDER_NAMES = new Set(["default"]);

/** @param {unknown} name */
export function isPlaceholderVariantName(name) {
  return PLACEHOLDER_NAMES.has(String(name ?? "").trim().toLowerCase());
}

/** @param {{ title?: string | null, option_value?: string | null } | null | undefined} variant */
export function catalogVariantName(variant) {
  const title = String(variant?.title ?? "").trim();
  if (title) return title;
  return String(variant?.option_value ?? "").trim();
}

/**
 * Active catalog variant names for a product, omitting Default placeholders.
 * Does not invent per-color quantities.
 * @param {object[] | null | undefined} variants
 * @returns {string[]}
 */
export function activeCatalogVariantNames(variants) {
  const rows = Array.isArray(variants) ? [...variants] : [];
  rows.sort((a, b) => {
    const ao = Number(a?.sort_order ?? 0);
    const bo = Number(b?.sort_order ?? 0);
    if (ao !== bo) return ao - bo;
    return catalogVariantName(a).localeCompare(catalogVariantName(b));
  });
  const names = [];
  const seen = new Set();
  for (const variant of rows) {
    if (variant?.is_active === false) continue;
    const name = catalogVariantName(variant);
    if (!name || isPlaceholderVariantName(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

/**
 * @param {{ variant_label?: string | null, products?: { product_variants?: object[] } | null, product_variants?: object[] } | null | undefined} item
 * @returns {string}
 */
export function plannedVariantLabel(item) {
  const saved = String(item?.variant_label ?? "").trim();
  if (saved) return saved;
  const variants = item?.products?.product_variants ?? item?.product_variants ?? [];
  return activeCatalogVariantNames(variants).join(", ");
}

/**
 * Code + variant line shown under a planned item title.
 * @param {{ variant_label?: string | null, products?: { code?: string | null, product_variants?: object[] } | null } | null | undefined} item
 * @returns {string}
 */
export function plannedRowMeta(item) {
  return [item?.products?.code, plannedVariantLabel(item)].filter(Boolean).join(" · ");
}
