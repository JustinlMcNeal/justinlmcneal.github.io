// eBay Standard Envelope helpers for the order fulfillment tab.
// Eligible coin orders open that order's eBay label page.
// A dropped letter-size eBay label is cropped, rotated upright, and printed at 4x6.

import { getOrderSource, esc } from "./dom.js";

const COIN_CODES = new Set(["KK-0025", "KK-0034", "KK-0034B", "KK-0054", "KK-0067", "KK-0069"]);
const COIN_CATEGORIES = new Set(["74710", "175662"]);
const MAX_ITEM_CENTS = 2000;
const MAX_WEIGHT_G = 85;
const MAX_COINS = 5;
const US_DESTINATIONS = new Set([
  "US",
  "USA",
  "UNITED STATES",
  "UNITED STATES OF AMERICA",
  "PR",
  "VI",
  "GU",
  "AS",
  "MP",
]);

const PDFJS_VERSION = "4.8.69";
let pdfJsPromise = null;

export function ebayOrderIdFromSession(sessionId) {
  const sid = String(sessionId || "");
  if (sid.startsWith("ebay_api_")) return sid.slice("ebay_api_".length);
  if (sid.startsWith("ebay_")) return sid.slice("ebay_".length);
  return "";
}

export function ebayLabelPageUrl(sessionId) {
  const orderId = ebayOrderIdFromSession(sessionId);
  if (!orderId) return "";
  return `https://www.ebay.com/ship/single/${encodeURIComponent(orderId)}`;
}

function destinationEligible(country) {
  const value = String(country || "").trim().toUpperCase();
  if (!value) return true;
  return US_DESTINATIONS.has(value);
}

function isCoinLine(line) {
  const code = String(line?.product_id || "").trim().toUpperCase();
  if (COIN_CODES.has(code)) return true;
  const category = String(line?.ebay_category_id || "").trim();
  if (COIN_CATEGORIES.has(category)) return true;
  const name = String(line?.product_name || "");
  return /\b(coin|token)\b/i.test(name);
}

function coinCountForLine(line) {
  const qty = Math.max(1, Number(line?.quantity) || 1);
  const code = String(line?.product_id || "").trim().toUpperCase();
  const name = String(line?.product_name || "");
  const pack = code.endsWith("B") || /\b2\s*pack\b/i.test(name) ? 2 : 1;
  return qty * pack;
}

function itemPriceCents(line) {
  const qty = Math.max(1, Number(line?.quantity) || 1);
  const raw = Number(line?.post_discount_unit_price_cents ?? line?.unit_price_cents);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  if (raw < MAX_ITEM_CENTS) return raw;
  return raw / qty;
}

function lineWeightG(line) {
  const qty = Math.max(1, Number(line?.quantity) || 1);
  const productWeight = Number(line?.product_weight_g);
  if (Number.isFinite(productWeight) && productWeight > 0) return productWeight * qty;
  const itemWeight = Number(line?.item_weight_g);
  if (Number.isFinite(itemWeight) && itemWeight > 0) return itemWeight * qty;
  return 0;
}

/**
 * eBay Standard Envelope eligibility for a coin order shipped in an envelope.
 * @returns {{ eligible: boolean, reason: string }}
 */
export function getEbayEnvelopeEligibility(order, lineItems, shipment) {
  if (getOrderSource(order) !== "ebay") {
    return { eligible: false, reason: "Envelope labels are for eBay orders." };
  }
  const status = String(shipment?.label_status || "pending").toLowerCase();
  if (status === "cancelled") {
    return { eligible: false, reason: "This order is cancelled." };
  }
  if (!destinationEligible(order?.country)) {
    return { eligible: false, reason: "eBay Standard Envelope is for US addresses." };
  }
  const lines = Array.isArray(lineItems) ? lineItems : [];
  if (!lines.length) {
    return { eligible: false, reason: "This order has no line items." };
  }
  if (!lines.every(isCoinLine)) {
    return { eligible: false, reason: "Every item must be an envelope coin." };
  }
  if (lines.some((line) => /\bgraded\b/i.test(String(line?.product_name || "")))) {
    return { eligible: false, reason: "Graded coins cannot use eBay Standard Envelope." };
  }

  let coins = 0;
  let weightG = 0;
  let weightKnown = false;
  for (const line of lines) {
    const price = itemPriceCents(line);
    if (price != null && price >= MAX_ITEM_CENTS) {
      return { eligible: false, reason: "Each item must be under $20." };
    }
    coins += coinCountForLine(line);
    const weight = lineWeightG(line);
    if (weight > 0) {
      weightKnown = true;
      weightG += weight;
    }
  }
  if (coins > MAX_COINS) {
    return { eligible: false, reason: "eBay Standard Envelope allows up to 5 coins." };
  }
  if (weightKnown && weightG > MAX_WEIGHT_G) {
    return { eligible: false, reason: "The packed coins are over the 3 oz envelope limit." };
  }
  if (!ebayOrderIdFromSession(order?.stripe_checkout_session_id)) {
    return { eligible: false, reason: "This eBay order id is missing." };
  }
  return { eligible: true, reason: "" };
}

export function renderEbayEnvelopeSection(order, lineItems, shipment) {
  const eligibility = getEbayEnvelopeEligibility(order, lineItems, shipment);
  if (!eligibility.eligible) return "";
  const href = ebayLabelPageUrl(order.stripe_checkout_session_id);
  return `<section data-ebay-envelope>
    <div class="flex items-center gap-3 mb-4 pl-3 border-l-[3px] border-kkpink">
      <span class="text-[11px] font-black uppercase tracking-[.25em]">eBay Envelope Label</span>
    </div>
    <p class="text-xs text-black/60 font-bold mb-3">Buy eBay Standard Envelope on this order, then drop the downloaded letter-size label here. It converts to 4×6 and opens the print dialog.</p>
    <div class="flex flex-wrap items-center gap-3 mb-4">
      <a data-ebay-envelope-buy href="${esc(href)}" target="_blank" rel="noopener noreferrer"
        class="inline-flex items-center px-4 py-2 text-xs font-black uppercase tracking-wider border-4 border-emerald-600 text-emerald-700 hover:bg-emerald-600 hover:text-white transition">
        Buy eBay Envelope Label
      </a>
    </div>
    <div data-ebay-envelope-drop tabindex="0" role="button"
      class="drop-zone border-4 border-dashed border-black bg-white px-4 py-6 text-center cursor-pointer">
      <div class="text-xs font-black uppercase tracking-wider">Drop eBay label PDF or image</div>
      <div class="mt-1 text-[11px] font-bold text-black/55">Or click to choose the downloaded file</div>
      <input data-ebay-envelope-file type="file" accept="application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp" class="hidden" />
    </div>
    <div data-ebay-envelope-status class="mt-2 text-xs font-bold text-black/70"></div>
    <img data-ebay-envelope-preview alt="Converted 4x6 label preview" class="hidden mt-3 border-4 border-black bg-white" style="width:2in;height:3in;object-fit:contain;" />
  </section>
  <div class="border-t-4 border-gray-100"></div>`;
}

async function loadPdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = import(`https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.mjs`).then((mod) => {
      const pdfjs = mod.default ?? mod;
      pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`;
      return pdfjs;
    });
  }
  return pdfJsPromise;
}

async function renderPdfPage(file) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 3 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

async function renderImageFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("That image could not be read."));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function inkBounds(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { width, height } = canvas;
  const pixels = ctx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (pixels[i] > 245 && pixels[i + 1] > 245 && pixels[i + 2] > 245) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return null;
  const pad = Math.max(6, Math.round(Math.min(width, height) * 0.01));
  const x = Math.max(0, minX - pad);
  const y = Math.max(0, minY - pad);
  const right = Math.min(width, maxX + pad + 1);
  const bottom = Math.min(height, maxY + pad + 1);
  return { x, y, w: right - x, h: bottom - y };
}

function cropCanvas(source, bounds) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, bounds.w);
  canvas.height = Math.max(1, bounds.h);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h);
  return canvas;
}

function rotateClockwise(source) {
  const canvas = document.createElement("canvas");
  canvas.width = source.height;
  canvas.height = source.width;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(source, 0, 0);
  return canvas;
}

function rotate180(source) {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width, canvas.height);
  ctx.rotate(Math.PI);
  ctx.drawImage(source, 0, 0);
  return canvas;
}

function darkRatio(canvas, x0, y0, x1, y1) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const x = Math.max(0, Math.floor(x0));
  const y = Math.max(0, Math.floor(y0));
  const w = Math.max(1, Math.min(canvas.width - x, Math.floor(x1 - x0)));
  const h = Math.max(1, Math.min(canvas.height - y, Math.floor(y1 - y0)));
  const pixels = ctx.getImageData(x, y, w, h).data;
  let dark = 0;
  const total = w * h;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] < 80 && pixels[i + 1] < 80 && pixels[i + 2] < 80) dark++;
  }
  return dark / total;
}

/**
 * The postage QR is a dense square. On an upright 4x6 envelope label it sits
 * in the upper-left. If it is in the lower-right, the page is upside down.
 */
function uprightPortrait(canvas) {
  let current = canvas;
  if (current.width > current.height) current = rotateClockwise(current);
  const topLeft = darkRatio(current, 0, 0, current.width * 0.42, current.height * 0.38);
  const bottomRight = darkRatio(
    current,
    current.width * 0.58,
    current.height * 0.62,
    current.width,
    current.height,
  );
  if (bottomRight > topLeft * 1.15) current = rotate180(current);
  return current;
}

function fitToThermalLabel(source) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 1800;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(canvas.width / source.width, canvas.height / source.height);
  const w = source.width * scale;
  const h = source.height * scale;
  const x = (canvas.width - w) / 2;
  const y = (canvas.height - h) / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, x, y, w, h);
  return canvas;
}

/**
 * Convert a downloaded eBay letter label into a 4x6 PNG data URL.
 * @param {File|Blob} file
 * @returns {Promise<string>}
 */
export async function convertEbayLabelToThermal(file) {
  if (!file) throw new Error("Choose a label file first.");
  if (file.size > 15 * 1024 * 1024) throw new Error("That file is too large.");
  const name = String(file.name || "").toLowerCase();
  const type = String(file.type || "").toLowerCase();
  const isPdf = type === "application/pdf" || name.endsWith(".pdf");
  const isImage = type.startsWith("image/") || /\.(png|jpe?g|webp)$/.test(name);
  if (!isPdf && !isImage) throw new Error("Drop the eBay label PDF or an image of it.");

  const source = isPdf ? await renderPdfPage(file) : await renderImageFile(file);
  const bounds = inkBounds(source);
  if (!bounds) throw new Error("No label was found on that page.");
  const cropped = cropCanvas(source, bounds);
  const upright = uprightPortrait(cropped);
  return fitToThermalLabel(upright).toDataURL("image/png");
}

function printThermalLabel(dataUrl, printWindow) {
  const pw = printWindow;
  if (!pw) {
    alert("Popup blocked — please allow popups for this site.");
    return;
  }
  pw.document.open();
  pw.document.write(`<!DOCTYPE html><html><head><title>Print Envelope Label</title><style>
    @page { size: 4in 6in; margin: 0; }
    * { margin: 0; padding: 0; }
    html, body { width: 4in; height: 6in; background: #fff; }
    img { width: 4in; height: 6in; object-fit: contain; display: block; }
  </style></head><body>
    <img src="${dataUrl}" alt="4x6 shipping label" onload="setTimeout(function(){ window.print(); }, 400)" />
  </body></html>`);
  pw.document.close();
}

function setDropStatus(root, message, isError) {
  const status = root.querySelector("[data-ebay-envelope-status]");
  if (!status) return;
  status.textContent = message || "";
  status.classList.toggle("text-red-600", Boolean(isError));
  status.classList.toggle("text-emerald-700", Boolean(message) && !isError);
}

async function handleLabelFile(root, file) {
  if (!file) return;
  const printWindow = window.open("", "ebayEnvelopeLabel", "width=420,height=640");
  if (printWindow) {
    printWindow.document.write(
      "<!DOCTYPE html><html><head><title>Preparing label…</title></head><body><p>Converting label…</p></body></html>",
    );
    printWindow.document.close();
  }
  setDropStatus(root, "Converting label to 4×6…", false);
  try {
    const dataUrl = await convertEbayLabelToThermal(file);
    const preview = root.querySelector("[data-ebay-envelope-preview]");
    if (preview) {
      preview.src = dataUrl;
      preview.classList.remove("hidden");
    }
    printThermalLabel(dataUrl, printWindow);
    setDropStatus(root, "Label converted to 4×6. Print dialog opened.", false);
  } catch (err) {
    if (printWindow && !printWindow.closed) printWindow.close();
    setDropStatus(root, err?.message || "Label conversion failed.", true);
  }
}

export function wireEbayEnvelopeLabel(container) {
  const root = container?.querySelector("[data-ebay-envelope]");
  if (!root) return;
  const drop = root.querySelector("[data-ebay-envelope-drop]");
  const input = root.querySelector("[data-ebay-envelope-file]");
  if (!drop || !input) return;

  const mark = (on) => drop.classList.toggle("is-drop-active", on);

  drop.addEventListener("click", () => input.click());
  drop.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      input.click();
    }
  });
  drop.addEventListener("dragenter", (e) => {
    e.preventDefault();
    mark(true);
  });
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    mark(true);
  });
  drop.addEventListener("dragleave", (e) => {
    e.preventDefault();
    if (!drop.contains(e.relatedTarget)) mark(false);
  });
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    mark(false);
    const file = e.dataTransfer?.files?.[0];
    handleLabelFile(root, file);
  });
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    input.value = "";
    handleLabelFile(root, file);
  });
}
