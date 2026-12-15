// /js/product/index.js
import { initNavbar } from "../shared/navbar.js";
import { initFooter } from "../shared/footer.js";
import { recordSiteView } from "../shared/siteTraffic.js";

import {
  fetchProductBySlug,
  fetchProductByCode,
  fetchCategoryName,
  fetchVariants,
  fetchGallery,
  fetchTags,
  fetchSectionItems,
  fetchProductsByCategory,
} from "./api.js";

import {
  shippingText,
  stockBadgeHtml,
  pickMainImage,
  renderThumbGrid,
  renderThumbCarousel,
  renderSlideIndicators,
  renderTags,
  renderVariantSwatches,
  renderSizeButtons,
  renderDetailsSections,
  renderMainCarousel,
  renderPairsCarousel,
} from "./render.js";

import { isOptionTypeSize } from "../shared/variantUtils.js";

import { getProductPromotions } from "/js/shared/promotionLoader.js";
import { fetchProductReviewStats } from "/js/shared/reviewStats.js";
import { renderStarRating } from "/js/shared/components/starRating.js";

import { loadInsert, getProductEls, show, setActionMsg } from "./dom.js";
import { wireQtyControls, buildCartPayload, emitAddToCart } from "./cart.js";
import { renderProductPromoPanel, applyProductPriceWithPromos } from "./promos.js";
import { initProductReviewSection } from "./reviewSection.js";

let selectedVariant = null;

// Phase 4: tracks whether this product is in size mode (explicit selection required).
// Set inside initProductPage once variants are fetched.
let variantMode = "simple"; // "simple" | "color" | "size"

/**
 * Phase 4 — detect the rendering mode for a product's active variants.
 *
 * Rules:
 *   - No active variants        → "simple"  (no selection UI)
 *   - All option_name === Size  → "size"    (pill buttons, explicit select)
 *   - Otherwise                 → "color"   (swatches, auto-select first)
 *
 * Mixed-mode products (Size + Color rows) fall through to "color" for now.
 * Full size+color matrix support is deferred to Phase 5.
 *
 * @param {object[]} activeVariants - variants with is_active !== false
 * @returns {"simple"|"color"|"size"}
 */
function detectVariantMode(activeVariants) {
  if (!activeVariants || activeVariants.length === 0) return "simple";
  if (activeVariants.every((v) => isOptionTypeSize(v.option_name))) return "size";
  return "color";
}

/* ---------------- utils ---------------- */

function getProductIdentFromUrl() {
  const u = new URL(location.href);
  const sku = (u.searchParams.get("sku") || "").trim();
  const slug = (u.searchParams.get("slug") || "").trim();
  if (slug) return { value: slug.toLowerCase(), type: "slug" };
  if (sku)  return { value: sku.toUpperCase(),  type: "code" };
  return { value: "", type: "slug" };
}

function killJump(e) {
  e.preventDefault();
  e.stopPropagation();
}

/* ---------------- SEO / Social Sharing Meta ---------------- */

function updateSeoMeta(product, categoryName, gallery, variants = []) {
  const name = product.name || "Product";
  const price = Number(product.price || 0).toFixed(2);
  const description = `Shop ${name} at KARRY KRAZE${categoryName ? ` in ${categoryName}` : ""}. $${price} - Quality fashion accessories with free shipping on orders over $35!`;
  
  // Get best image for sharing (prefer primary, then catalog, then first gallery)
  const shareImage = product.primary_image_url 
    || product.catalog_image_url 
    || (gallery && gallery[0]?.url) 
    || "https://karrykraze.com/imgs/brand/og-default.jpg";
  
  const pageUrl = window.location.href;
  const canonicalUrl = `https://karrykraze.com/pages/product.html?slug=${encodeURIComponent(product.slug || "")}`;
  
  // Compute stock-aware availability
  const totalStock = (variants || []).reduce((sum, v) => sum + (v.stock ?? 0), 0);
  const hasVariants = variants && variants.length > 0;
  let availability = "https://schema.org/InStock";
  if (!product.is_active) {
    availability = "https://schema.org/Discontinued";
  } else if (hasVariants && totalStock <= 0) {
    availability = "https://schema.org/BackOrder";
  }

  // Helper to update or create meta tag
  const setMeta = (selector, content) => {
    const el = document.querySelector(selector);
    if (el) el.setAttribute("content", content);
  };
  
  // Update document title (already done, but ensure consistency)
  document.title = `${name} — KARRY KRAZE`;
  
  // Update basic SEO meta
  setMeta('meta[name="description"]', description);
  
  // Update canonical URL
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) canonical.setAttribute("href", canonicalUrl);
  
  // Update Open Graph tags
  setMeta('meta[property="og:title"]', `${name} — KARRY KRAZE`);
  setMeta('meta[property="og:description"]', description);
  setMeta('meta[property="og:image"]', shareImage);
  setMeta('meta[property="og:url"]', canonicalUrl);
  
  // Update Twitter Card tags
  setMeta('meta[name="twitter:title"]', `${name} — KARRY KRAZE`);
  setMeta('meta[name="twitter:description"]', description);
  setMeta('meta[name="twitter:image"]', shareImage);
  
  // Update structured data (JSON-LD)
  const schemaEl = document.getElementById("productSchema");
  if (schemaEl) {
    const schema = {
      "@context": "https://schema.org",
      "@type": "Product",
      "name": name,
      "description": description,
      "image": shareImage,
      "sku": product.code || product.slug,
      "brand": {
        "@type": "Brand",
        "name": "KARRY KRAZE"
      },
      "offers": {
        "@type": "Offer",
        "url": canonicalUrl,
        "priceCurrency": "USD",
        "price": price,
        "availability": availability,
        "seller": {
          "@type": "Organization",
          "name": "KARRY KRAZE"
        }
      }
    };
    
    if (categoryName) {
      schema.category = categoryName;
    }
    
    schemaEl.textContent = JSON.stringify(schema);
  }
}

/* ---------------- sticky soft dock ---------------- */

function initStickyDockFX() {
  const col = document.getElementById("stickyDetailsCol");
  if (!col) return;

  // ✅ mobile auto-disable: only run on lg+
  const mq = window.matchMedia("(min-width: 1024px)");

  let raf = null;
  let docked = false;

  function getStickyTopPx() {
    // Matches: lg:top-[calc(var(--kk-nav-h,72px)+12px)]
    const navH =
      parseFloat(
        getComputedStyle(document.documentElement)
          .getPropertyValue("--kk-nav-h")
          .trim()
      ) || 72;

    return navH + 12;
  }

  function setDocked(on) {
    if (on === docked) return;
    docked = on;
    col.classList.toggle("is-docked", docked);
  }

  function tick() {
    raf = null;

    if (!mq.matches) {
      setDocked(false);
      return;
    }

    const STICKY_TOP_PX = getStickyTopPx();
    const rect = col.getBoundingClientRect();

    // When sticky is active, top should be near STICKY_TOP_PX
    const isNowDocked = rect.top <= (STICKY_TOP_PX + 2);
    setDocked(isNowDocked);
  }

  function onScrollOrResize() {
    if (raf) return;
    raf = requestAnimationFrame(tick);
  }

  window.addEventListener("scroll", onScrollOrResize, { passive: true });
  window.addEventListener("resize", onScrollOrResize);
  mq.addEventListener?.("change", onScrollOrResize);

  tick();
}


/* ---------------- main ---------------- */

async function initProductPage() {
  // ✅ Inserts FIRST so elements exist before query
  // Note: details.html is now inlined in product.html to avoid Live Server corruption
  await loadInsert("productGalleryMount", "/page_inserts/product/gallery.html");

  // Pairs mount sits above reviews in product.html:
  // <div id="productPairsMount" class="mb-12"></div>
  await loadInsert("productPairsMount", "/page_inserts/product/pairs.html");

  // ✅ now that DOM exists, wire soft dock + collect els
  initStickyDockFX();

  const els = getProductEls();

  const ident = getProductIdentFromUrl();

  if (!ident.value) {
    show(els.loading, false);
    show(els.error, true);
    if (els.errorMsg) {
      els.errorMsg.textContent =
        "Missing product slug. Go back to the catalog and select an item.";
    }
    return;
  }

  try {
    show(els.loading, true);
    show(els.error, false);
    show(els.wrap, false);
    setActionMsg(els, "");

    // Fetch main product
    const product = ident.type === "code"
      ? await fetchProductByCode(ident.value)
      : await fetchProductBySlug(ident.value);

    // Parallel fetches
    const [categoryName, variants, gallery, tags, sections] = await Promise.all([
      fetchCategoryName(product.category_id),
      fetchVariants(product.id),
      fetchGallery(product.id),
      fetchTags(product.id),
      fetchSectionItems(product.id),
    ]);

    // Title/header bits (if present)
    document.title = `KARRY KRAZE — ${product.name}`;
    if (els.crumbName) els.crumbName.textContent = product.name || "Product";
    if (els.category) els.category.textContent = categoryName || "Karry Kraze";
    if (els.name) els.name.textContent = product.name || "";
    if (els.code) els.code.textContent = product.code || "";

    // Star rating
    const ratingMount = document.getElementById("productRating");
    if (ratingMount) {
      fetchProductReviewStats(product.code).then(stats => {
        if (stats) {
          ratingMount.innerHTML = renderStarRating(stats.avg_rating, stats.review_count, {
            size: "md",
            showCount: true,
            linkTo: `/pages/reviews.html?product=${encodeURIComponent(product.code)}`
          });
        } else {
          ratingMount.innerHTML = renderStarRating(0, 0, { size: "md", showEmpty: true });
        }
      }).catch(() => {});
    }

    // Update SEO meta tags for social sharing
    updateSeoMeta(product, categoryName, gallery, variants);
    // Promotions (auto promos only)
    const promos = await getProductPromotions(
      product.id,
      product.category_id ? [product.category_id] : [],
      (tags || []).map((t) => t.id).filter(Boolean)
    );

    // Price (uses same logic as cart, via promos.js)
    const base = Number(product.price || 0);
    applyProductPriceWithPromos(els.price, base, promos);

    // Shipping under price (initial — updated dynamically when variant is selected)
    const shippingSpan = els.shipping?.querySelector("span");
    if (shippingSpan) shippingSpan.textContent = shippingText(product.shipping_status);

    // Stock badge placeholder
    const stockBadgeEl = document.getElementById("stockBadge");

    // Helper: update shipping text + stock badge when variant changes
    function resolveSellableVariant() {
      if (selectedVariant) return selectedVariant;
      if (variantMode === "simple" && activeVariants.length === 1) return activeVariants[0];
      return null;
    }

    function syncPurchaseControls() {
      const v = resolveSellableVariant();
      const maxQty =
        v && typeof v.stock === "number" && v.stock > 0 ? v.stock : null;
      wireQtyControls(els, { maxQty });

      if (!els.addBtn) return;
      els.addBtn.disabled = false;
      els.addBtn.classList.remove("opacity-50", "cursor-not-allowed");
    }

    function updateStockDisplay(variant) {
      if (shippingSpan) shippingSpan.textContent = shippingText(product.shipping_status, variant);
      if (stockBadgeEl) stockBadgeEl.innerHTML = stockBadgeHtml(variant, product.shipping_status);
      syncPurchaseControls();
    }

    // Amazon link (show/hide button and set href)
    if (els.amazonBtn) {
      if (product.amazon_url) {
        els.amazonBtn.href = product.amazon_url;
        els.amazonBtn.classList.remove("hidden");
      } else {
        els.amazonBtn.classList.add("hidden");
      }
    }

    // Promo breakdown dropdown panel
    renderProductPromoPanel(els, promos, base);

    // Gallery images (dedup)
    const imgUrls = [
      product.catalog_image_url,
      product.primary_image_url,
      ...(gallery || []).map((g) => g.url),
      ...(variants || []).map((v) => v.preview_image_url).filter(Boolean),
    ].filter(Boolean);

    const uniqueImgs = [...new Set(imgUrls)];
    if (!uniqueImgs.length) uniqueImgs.push(pickMainImage(product, gallery, variants));

    // Main carousel + thumbs sync
    let thumbsM = null;
    let thumbsD = null;
    let slideDots = null;

    // Query gallery elements directly (thumbnail containers are in product.html)
    const carouselEl = document.getElementById("mainCarousel");
    const thumbCarouselEl = document.getElementById("thumbCarousel");
    const thumbRowEl = document.getElementById("thumbRow");
    const slideIndicatorsEl = document.getElementById("slideIndicators");
    const prevBtn = document.getElementById("imgPrev");
    const nextBtn = document.getElementById("imgNext");

    const carousel = renderMainCarousel(carouselEl, uniqueImgs, (idx) => {
      thumbsM?.setActive(idx);
      thumbsD?.setActive(idx);
      slideDots?.setActive(idx);
    });

    // Slide indicator dots (mobile)
    slideDots = renderSlideIndicators(slideIndicatorsEl, uniqueImgs.length, (idx) => {
      carousel?.setIndex(idx);
      thumbsM?.setActive(idx);
      thumbsD?.setActive(idx);
      slideDots?.setActive(idx);
    });

    thumbsM = renderThumbCarousel(thumbCarouselEl, uniqueImgs, (_u, idx) => {
      carousel?.setIndex(idx);
      thumbsM?.setActive(idx);
      thumbsD?.setActive(idx);
    });

    thumbsD = renderThumbGrid(thumbRowEl, uniqueImgs, (_u, idx) => {
      carousel?.setIndex(idx);
      thumbsM?.setActive(idx);
      thumbsD?.setActive(idx);
    });

    // Arrow buttons
    if (prevBtn) {
      prevBtn.addEventListener("pointerdown", killJump, { passive: false });
      prevBtn.addEventListener(
        "click",
        (e) => {
          killJump(e);
          carousel?.prev();
        },
        { passive: false }
      );
    }
    if (nextBtn) {
      nextBtn.addEventListener("pointerdown", killJump, { passive: false });
      nextBtn.addEventListener(
        "click",
        (e) => {
          killJump(e);
          carousel?.next();
        },
        { passive: false }
      );
    }

    // Tags
    renderTags(els.tagRow, (tags || []).map((t) => t.name));

    // Phase 4: filter soft-disabled variants (is_active === false) before rendering.
    // Legacy rows without the is_active column (null/undefined) are treated as active.
    const activeVariants = (variants || []).filter((v) => v.is_active !== false);

    // Phase 4: determine rendering mode for this product's variants.
    variantMode = detectVariantMode(activeVariants);

    const variantSection = document.getElementById("variantSection");
    const variantDivider = document.getElementById("variantDivider");
    const variantLabel   = document.getElementById("variantLabel");

    if (variantMode === "simple") {
      // No variants — hide the options section entirely.
      if (variantSection) variantSection.style.display = "none";
      if (variantDivider) variantDivider.style.display = "none";
      if (activeVariants.length === 1) {
        selectedVariant = activeVariants[0];
        updateStockDisplay(selectedVariant);
      } else {
        syncPurchaseControls();
      }

    } else if (variantMode === "size") {
      // Size product — pill buttons, no auto-select, explicit selection required.
      if (variantSection) variantSection.style.display = "";
      if (variantDivider) variantDivider.style.display = "";
      if (variantLabel)   variantLabel.textContent = "Select Size";

      renderSizeButtons(els.variantSwatches, activeVariants, (v) => {
        selectedVariant = v || null;
        updateStockDisplay(v);
        // Jump to variant image if present
        if (v?.preview_image_url) {
          const idx = uniqueImgs.indexOf(v.preview_image_url);
          if (idx >= 0) {
            carousel?.setIndex(idx);
            thumbsM?.setActive(idx);
            thumbsD?.setActive(idx);
            slideDots?.setActive(idx);
          }
        }
      });

    } else {
      // Color / legacy — swatches with auto-select-first (existing behavior preserved).
      if (variantSection) variantSection.style.display = "";
      if (variantDivider) variantDivider.style.display = "";
      if (variantLabel)   variantLabel.textContent = "Select Color";

      renderVariantSwatches(els.variantSwatches, activeVariants, (v) => {
        selectedVariant = v || null;
        updateStockDisplay(v);
        if (v?.preview_image_url) {
          const idx = uniqueImgs.indexOf(v.preview_image_url);
          if (idx >= 0) {
            carousel?.setIndex(idx);
            thumbsM?.setActive(idx);
            thumbsD?.setActive(idx);
            slideDots?.setActive(idx);
          }
        }
      });
    }

    // Details accordions
    renderDetailsSections(els.details, sections);

    // Add to cart
    if (els.addBtn) {
      els.addBtn.onclick = () => {
        // Phase 4: size products require explicit selection before add-to-cart.
        if (variantMode === "size" && !selectedVariant) {
          setActionMsg(els, "Please select a size.", true);
          return;
        }

        const sellVariant = resolveSellableVariant();
        const reqQty = Math.max(1, Number(els.qty?.value || 1));
        if (
          sellVariant &&
          typeof sellVariant.stock === "number" &&
          sellVariant.stock > 0 &&
          reqQty > sellVariant.stock
        ) {
          setActionMsg(els, `Only ${sellVariant.stock} available.`, true);
          return;
        }

        const payload = buildCartPayload(els, product, tags, selectedVariant || sellVariant);
        emitAddToCart(payload);
        setActionMsg(els, "Added to cart.");

        // Meta Pixel: AddToCart
        if (typeof fbq === "function") {
          fbq("track", "AddToCart", {
            content_name: payload.name,
            content_ids: [payload.product_id],
            content_type: "product",
            value: payload.price,
            currency: "USD",
          });
        }
      };
    }

    // Share button
    const shareBtn = document.getElementById("btnShare");
    const shareLabel = document.getElementById("btnShareLabel");
    if (shareBtn) {
      const shareUrl = `https://karrykraze.com/s/${encodeURIComponent(product.slug)}`;
      const shareTitle = product.name || "Check this out!";
      const shareText = `${shareTitle} — $${Number(product.price || 0).toFixed(2)}`;

      shareBtn.onclick = async () => {
        if (navigator.share) {
          try {
            await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
          } catch (e) {
            if (e.name !== "AbortError") console.warn("Share failed:", e);
          }
        } else {
          try {
            await navigator.clipboard.writeText(shareUrl);
            if (shareLabel) shareLabel.textContent = "Link Copied!";
            setTimeout(() => { if (shareLabel) shareLabel.textContent = "Share"; }, 2000);
          } catch {
            // Fallback for older browsers
            const ta = document.createElement("textarea");
            ta.value = shareUrl;
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            document.body.removeChild(ta);
            if (shareLabel) shareLabel.textContent = "Link Copied!";
            setTimeout(() => { if (shareLabel) shareLabel.textContent = "Share"; }, 2000);
          }
        }
      };
    }

    // ✅ Pairs well with (same category carousel)
    try {
      const paired = await fetchProductsByCategory(product.category_id, {
        excludeId: product.id,
        limit: 12,
      });

      if (els.pairsWrap && els.pairsCarousel) {
        if (paired.length) {
          renderPairsCarousel(els.pairsCarousel, paired);
        } else {
          els.pairsCarousel.innerHTML = `
            <div class="text-sm opacity-70">
              No recommendations yet for this category.
            </div>
          `;
        }
        els.pairsWrap.classList.remove("hidden");
      }
    } catch (e) {
      console.warn("Pairs well with failed:", e);

      if (els.pairsWrap && els.pairsCarousel) {
        els.pairsCarousel.innerHTML = `
          <div class="text-sm opacity-70">
            Couldn’t load recommendations.
          </div>
        `;
        els.pairsWrap.classList.remove("hidden");
      }
    }

    // Reviews section (non-blocking)
    const reviewsMount = document.getElementById("productReviewsMount");
    if (reviewsMount && product.code) {
      initProductReviewSection(product.code, reviewsMount).catch(e =>
        console.warn("[product] reviews section failed:", e)
      );
    }

    show(els.loading, false);
    show(els.wrap, true);

    // KK Brain first-party product view (never blocks render)

    recordSiteView({ productCode: product.code });


    // Meta Pixel: ViewContent
    if (typeof fbq === "function") {
      fbq("track", "ViewContent", {
        content_name: product.name,
        content_ids: [product.code],
        content_type: "product",
        value: product.price,
        currency: "USD",
      });
    }
  } catch (err) {
    console.error(err);
    show(els.loading, false);
    show(els.error, true);
    if (els.errorMsg) els.errorMsg.textContent = err?.message || String(err);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initNavbar();
  initFooter();
  initProductPage();
});
