#!/usr/bin/env node
import assert from "node:assert/strict";
import { plannedRowMeta, plannedVariantLabel } from "../js/admin/parcelImports/utils/planVariantLabel.js";

const kk0001 = {
  title: "Ribbed Knit Earflap Beanie",
  variant_label: null,
  products: {
    code: "KK-0001",
    product_variants: [
      { title: null, option_value: "Pink", is_active: true, sort_order: 2 },
      { title: null, option_value: "Black", is_active: true, sort_order: 0 },
      { title: null, option_value: "Cream", is_active: true, sort_order: 1 },
    ],
  },
};

const kk0022 = {
  title: "Leopard Print Beanie",
  variant_label: null,
  products: {
    code: "KK-0022",
    product_variants: [
      { title: null, option_value: "Khaki", is_active: true, sort_order: 0 },
      { title: null, option_value: "Brown", is_active: true, sort_order: 1 },
      { title: null, option_value: "White", is_active: true, sort_order: 2 },
    ],
  },
};

const kk0035 = {
  title: "Claire Black Cat Beanie",
  variant_label: null,
  products: {
    code: "KK-0035",
    product_variants: [{ title: "Black", option_value: "Black", is_active: true, sort_order: 0 }],
  },
};

const kk0046 = {
  title: "Positive Poo",
  variant_label: null,
  products: {
    code: "KK-0046",
    product_variants: [{ title: "Default", option_value: "Default", is_active: true, sort_order: 0 }],
  },
};

assert.equal(plannedVariantLabel(kk0001), "Black, Cream, Pink");
assert.equal(plannedRowMeta(kk0001), "KK-0001 · Black, Cream, Pink");
assert.equal(plannedRowMeta(kk0022), "KK-0022 · Khaki, Brown, White");
assert.equal(plannedRowMeta(kk0035), "KK-0035 · Black");
assert.equal(plannedVariantLabel(kk0046), "");
assert.equal(plannedRowMeta(kk0046), "KK-0046");

assert.equal(
  plannedVariantLabel({
    variant_label: "Cream 3, Pink 3, Black 2",
    products: kk0001.products,
  }),
  "Cream 3, Pink 3, Black 2",
);

assert.equal(
  plannedVariantLabel({
    variant_label: null,
    products: {
      code: "KK-0001",
      product_variants: [
        { title: null, option_value: "Black", is_active: true, sort_order: 0 },
        { title: null, option_value: "Cream", is_active: false, sort_order: 1 },
      ],
    },
  }),
  "Black",
);

console.log("parcel-planner-variant-selftest: 8/8 passed");
