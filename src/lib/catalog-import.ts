import fs from "fs";
import path from "path";
import sharp from "sharp";
import { db } from "@/prisma/db";
import { cleanSellerSlug, generateUrlSlug } from "@/lib/slug-utils";
import { getCategoryFallbackImage } from "@/lib/image-extractor";

export interface RawImportProductInput {
  title: string;
  name?: string;
  brand?: string;
  model?: string;
  sku?: string;
  shortDesc?: string;
  description?: string;
  price?: number | string;
  originalPrice?: number | string | null;
  discount?: string | null;
  category?: string;
  inventory?: number | string;
  inStock?: boolean;
  images?: Array<string | { url?: string; isPrimary?: boolean }>;
  primaryImage?: string;
  image?: string;
  dataUrl?: string;
  specs?: Array<{ key: string; value: string }>;
  aiKeywords?: string[];
  aiVisibility?: number | string;
  sourceUrl?: string;
  buyUrl?: string;
  productUrl?: string;
  url?: string;
  sourceType?: string;
  sourceDocument?: string;
  sellerSlug?: string;
  portfolioSlug?: string;
}

export interface BuiltProductDoc {
  id: string;
  title: string;
  name: string;
  brand: string;
  sellerSlug: string;
  portfolioSlug: string;
  modelName: string;
  sku: string;
  shortDesc: string;
  description: string;
  price: number;
  originalPrice: number;
  discount: string;
  inventory: number;
  inStock: boolean;
  category: string;
  type: string;
  specs: Array<{ key: string; value: string }>;
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  deliveryTime: string;
  aiKeywords: string[];
  aiVisibility: number;
  aiSubtext: string;
  badgeType: string;
  sourceType: string;
  sourceDocument: string | null;
  sourceUrl: string;
  buyUrl: string;
  productUrl: string;
  attention: boolean;
  sparkles: boolean;
  isActive: boolean;
  image: string;
  primaryImage: string;
  dataUrl: string | null;
  images: Array<{ url: string; isPrimary: boolean }>;
  createdAt: Date;
  updatedAt: Date;
}

function normalizeImageUrlList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === "string" && item.trim().length > 0) {
      out.push(item.trim());
    } else if (item && typeof item === "object" && typeof (item as { url?: unknown }).url === "string") {
      const u = String((item as { url: string }).url).trim();
      if (u.length > 0) out.push(u);
    }
  }
  return Array.from(new Set(out));
}

function resolveUploadDiskPath(uploadUrl: string): string | null {
  if (!uploadUrl || !uploadUrl.startsWith("/uploads/")) return null;
  const rel = uploadUrl.replace(/^\/+/, "");
  const candidates = [
    path.join(/*turbopackIgnore: true*/ process.cwd(), "public", rel),
    path.resolve(/*turbopackIgnore: true*/ process.cwd(), "..", "..", "public", rel),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

/**
 * Resolves accessible product images on the server, preferring verified local `/uploads/`
 * files, then stored Postgres `dataUrl`, then valid remote URLs, then category fallback.
 */
export function resolveAccessibleProductImages(product: {
  images?: unknown;
  image?: unknown;
  primaryImage?: unknown;
  dataUrl?: unknown;
  category?: string | null;
  title?: string | null;
  name?: string | null;
}): string[] {
  const orderedCandidates: string[] = [];
  const pushUrl = (raw: unknown) => {
    if (typeof raw !== "string") return;
    const clean = raw.trim();
    if (clean && !orderedCandidates.includes(clean)) {
      orderedCandidates.push(clean);
    }
  };

  if (Array.isArray(product.images)) {
    const primaryFirst = product.images.filter((i: any) => i && typeof i === "object" && i.isPrimary);
    const rest = product.images.filter((i: any) => !(i && typeof i === "object" && i.isPrimary));
    for (const img of [...primaryFirst, ...rest]) {
      if (typeof img === "string") pushUrl(img);
      else if (img && typeof img === "object") pushUrl((img as { url?: unknown }).url);
    }
  }
  pushUrl(product.primaryImage);
  pushUrl(product.image);
  pushUrl(product.dataUrl);

  const accessible: string[] = [];
  for (const url of orderedCandidates) {
    if (url.startsWith("/uploads/")) {
      if (resolveUploadDiskPath(url) && !accessible.includes(url)) {
        accessible.push(url);
      }
    } else if (url.startsWith("data:image/") || url.startsWith("http://") || url.startsWith("https://")) {
      if (!accessible.includes(url)) {
        accessible.push(url);
      }
    } else if (url.startsWith("/") && !accessible.includes(url)) {
      accessible.push(url);
    }
  }

  if (accessible.length === 0) {
    accessible.push(
      getCategoryFallbackImage(
        String(product.category || ""),
        String(product.title || product.name || "")
      )
    );
  }

  return accessible;
}

export function resolveAccessiblePrimaryImage(product: {
  images?: unknown;
  image?: unknown;
  primaryImage?: unknown;
  dataUrl?: unknown;
  category?: string | null;
  title?: string | null;
  name?: string | null;
}): string {
  return resolveAccessibleProductImages(product)[0];
}

async function generateCompactWebpDataUrl(doc: BuiltProductDoc): Promise<string | null> {
  if (doc.dataUrl && doc.dataUrl.startsWith("data:image/")) {
    return doc.dataUrl;
  }
  const sourcePath = resolveUploadDiskPath(doc.primaryImage || doc.image);
  if (!sourcePath) return null;

  try {
    const webpBuf = await sharp(sourcePath)
      .resize({ width: 520, height: 520, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();
    if (webpBuf.length <= 80000) {
      return `data:image/webp;base64,${webpBuf.toString("base64")}`;
    }
  } catch (err) {
    console.warn("Compact WebP thumbnail generation skipped:", err);
  }
  return null;
}

function persistDataUrlToDisk(dataUrl: string, diskPrefix: string): string {
  try {
    const dir = path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "uploads", "pdf-extracts");
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const b64 = dataUrl.split(",")[1];
    if (!b64) return "";
    const buf = Buffer.from(b64, "base64");
    const uniqueFile = `${diskPrefix}_${Date.now()}_${Math.floor(Math.random() * 1000)}.png`;
    fs.writeFileSync(path.join(dir, uniqueFile), buf);
    return `/uploads/pdf-extracts/${uniqueFile}`;
  } catch (err) {
    console.warn("Failed saving base64 image to disk:", err);
    return "";
  }
}

export function buildImportedProductDoc(
  productData: RawImportProductInput,
  sellerSlug: string,
  brandName: string,
  productId: string,
  diskPrefix: string
): BuiltProductDoc {
  const title = String(productData.title || productData.name || "Untitled Product").trim();
  const normalizedImagesList = normalizeImageUrlList(productData.images);
  const nonGenericUrl = (u?: string | null) =>
    Boolean(
      u &&
        u.trim().length > 0 &&
        !u.includes("photo-1517336714731-489689fd1ca8")
    );

  // Prefer lightweight URL/upload paths ahead of large base64 data URLs
  const preferredUrlCandidate = [
    productData.primaryImage,
    productData.image,
    ...normalizedImagesList,
  ].find((u) => nonGenericUrl(u) && !String(u).startsWith("data:image/"));

  let candidateImg =
    preferredUrlCandidate ||
    (productData.dataUrl && String(productData.dataUrl).startsWith("data:image/")
      ? String(productData.dataUrl)
      : nonGenericUrl(productData.primaryImage)
      ? String(productData.primaryImage)
      : nonGenericUrl(productData.image)
      ? String(productData.image)
      : normalizedImagesList[0] || getCategoryFallbackImage(productData.category || "", title));

  const persistedImages: string[] = [];
  for (let i = 0; i < normalizedImagesList.length; i++) {
    const imgUrl = normalizedImagesList[i];
    if (imgUrl.startsWith("data:image/")) {
      const saved = persistDataUrlToDisk(imgUrl, `${diskPrefix}_${i + 1}`);
      if (saved) persistedImages.push(saved);
    } else {
      persistedImages.push(imgUrl);
    }
  }

  let diskUrl = "";
  if (candidateImg.startsWith("data:image/")) {
    diskUrl = persistedImages[0] || persistDataUrlToDisk(candidateImg, diskPrefix);
  }

  const primaryImg = diskUrl || candidateImg;
  const dedupedUrls = Array.from(new Set(persistedImages.filter(Boolean)));
  const allImages: Array<{ url: string; isPrimary: boolean }> =
    dedupedUrls.length > 0
      ? dedupedUrls.map((url, i) => ({ url, isPrimary: i === 0 }))
      : [{ url: primaryImg, isPrimary: true }];

  if (diskUrl && !allImages.some((img) => img.url === diskUrl)) {
    allImages.unshift({ url: diskUrl, isPrimary: true });
  }

  const priceNum = Number(productData.price);
  const safePrice = Number.isFinite(priceNum) ? priceNum : 0;
  const origRaw = Number(productData.originalPrice);
  const safeOrigPrice =
    Number.isFinite(origRaw) && origRaw > 0
      ? origRaw
      : safePrice > 0
      ? Math.round(safePrice * 1.15)
      : 0;
  const inventoryNum = Number(productData.inventory);
  const inventoryCount = Number.isFinite(inventoryNum) ? Math.round(inventoryNum) : 25;
  const aiVisRaw = Number(productData.aiVisibility);
  const aiVis = Number.isFinite(aiVisRaw) && aiVisRaw > 0 ? Math.round(aiVisRaw) : 95;
  const resolvedSourceUrl = String(
    productData.sourceUrl || productData.buyUrl || productData.productUrl || productData.url || ""
  );

  const safeSpecs = Array.isArray(productData.specs)
    ? productData.specs.map((s) => ({
        key: String(s?.key || "Detail"),
        value: String(s?.value || ""),
      }))
    : [];

  return {
    id: productId,
    title,
    name: title,
    brand: brandName || "Verified Brand",
    sellerSlug,
    portfolioSlug: sellerSlug,
    modelName: String(productData.model || ""),
    sku: String(productData.sku || `SKU-${Math.floor(100000 + Math.random() * 900000)}`),
    shortDesc: String(productData.shortDesc || productData.description || title),
    description: String(productData.description || productData.shortDesc || title),
    price: safePrice,
    originalPrice: safeOrigPrice,
    discount: String(productData.discount || ""),
    inventory: inventoryCount,
    inStock: productData.inStock !== false && inventoryCount > 0,
    category: String(productData.category || "General Merchandise"),
    type: String(productData.category || "").toLowerCase().includes("service")
      ? "Service"
      : "Product",
    specs: safeSpecs,
    deliveryAvailable: true,
    pickupAvailable: true,
    deliveryTime: "2-4 Business Days",
    aiKeywords:
      Array.isArray(productData.aiKeywords) && productData.aiKeywords.length > 0
        ? productData.aiKeywords.map(String)
        : [title, brandName, String(productData.category || "Store Product")],
    aiVisibility: aiVis,
    aiSubtext: aiVis >= 90 ? "AI Optimized & Verified" : "High Visibility",
    badgeType: "website",
    sourceType: String(productData.sourceType || "pdf_scraper"),
    sourceDocument: productData.sourceDocument ? String(productData.sourceDocument) : null,
    sourceUrl: resolvedSourceUrl,
    buyUrl: String(productData.buyUrl || resolvedSourceUrl),
    productUrl: String(productData.productUrl || resolvedSourceUrl),
    attention: inventoryCount <= 0,
    sparkles: aiVis >= 90,
    isActive: true,
    image: primaryImg,
    primaryImage: primaryImg,
    dataUrl:
      !diskUrl && candidateImg.startsWith("data:image/") && candidateImg.length < 180000
        ? candidateImg
        : null,
    images: allImages,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

/**
 * Ensures a Seller + Portfolio entry exists when importing into a new merchant slug
 * (e.g. when selecting "New Merchant Store" from PDF company extraction).
 */
export async function ensureSellerAccountForSlug(
  rawSlug: string,
  companyMeta?: {
    name?: string;
    phone?: string;
    email?: string;
    website?: string;
    address?: string;
    tagline?: string;
  }
) {
  const normalizedSlug = cleanSellerSlug(rawSlug);
  const urlSlug = generateUrlSlug(rawSlug) || normalizedSlug;
  const candidates = Array.from(new Set([rawSlug, normalizedSlug, urlSlug].filter(Boolean)));

  const existingSeller = await db.orm.public.Seller.where((s) => s.slug.in(candidates)).first();
  if (!existingSeller) {
    const storeName =
      companyMeta?.name?.trim() ||
      rawSlug.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

    await db.orm.public.Seller.create({
      storeName,
      slug: urlSlug,
      collectionName: `products_${normalizedSlug}`,
      phone: companyMeta?.phone || null,
      email: companyMeta?.email || null,
      website: companyMeta?.website || null,
      description: companyMeta?.tagline || `${storeName} Verified Catalog`,
      isActive: true,
    });

    const existingPortfolio = await db.orm.public.Portfolio.where((p) =>
      p.slug.in(candidates)
    ).first();
    if (!existingPortfolio) {
      await db.orm.public.Portfolio.create({
        slug: urlSlug,
        isPublished: true,
        companyName: storeName,
        tagline: companyMeta?.tagline || "Verified Merchant Catalog",
        about: companyMeta?.address
          ? `${storeName} — ${companyMeta.address}`
          : `${storeName} product & catalog offerings.`,
        phone: companyMeta?.phone || null,
        email: companyMeta?.email || null,
        website: companyMeta?.website || null,
        address: companyMeta?.address || null,
      });
    }
  }

  return normalizedSlug;
}

/**
 * Fast batched persistence to Postgres:
 * - Pre-loads existing titles/SKUs for the seller in ONE round trip.
 * - Upserts in parallel chunks of 8 to avoid gateway timeouts on large catalogs.
 */
export async function persistProductsToPostgres(
  docs: BuiltProductDoc[],
  sellerSlug: string
): Promise<{ savedCount: number; createdCount: number; updatedCount: number; savedIds: string[] }> {
  if (!docs || docs.length === 0) {
    return { savedCount: 0, createdCount: 0, updatedCount: 0, savedIds: [] };
  }

  const normalizedSeller = cleanSellerSlug(sellerSlug);
  const existingRows = await db.orm.public.Product.where({ sellerSlug: normalizedSeller }).all();

  const existingByTitle = new Map<string, string>();
  for (const row of existingRows) {
    const key = (row.title || "").trim().toLowerCase();
    if (key && !existingByTitle.has(key)) {
      existingByTitle.set(key, row.id);
    }
  }

  let createdCount = 0;
  let updatedCount = 0;
  const savedIds: string[] = [];

  const CHUNK_SIZE = 8;
  for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
    const chunk = docs.slice(i, i + CHUNK_SIZE);
    const results = await Promise.all(
      chunk.map(async (doc) => {
        const compactDataUrl = await generateCompactWebpDataUrl(doc);
        const docWithThumb = compactDataUrl ? { ...doc, dataUrl: compactDataUrl } : doc;
        const { createdAt: _c, id: extId, ...docFields } = docWithThumb;
        const normalizedTitleKey = doc.title.trim().toLowerCase();
        const existingId = existingByTitle.get(normalizedTitleKey);

        if (existingId) {
          await db.orm.public.Product.where({ id: existingId }).update({
            ...docFields,
            sellerSlug: normalizedSeller,
            portfolioSlug: normalizedSeller,
            externalId: extId,
            updatedAt: new Date(),
          });
          return { mode: "updated" as const, id: existingId };
        }

        const created = await db.orm.public.Product.create({
          ...docFields,
          sellerSlug: normalizedSeller,
          portfolioSlug: normalizedSeller,
          externalId: extId,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        existingByTitle.set(normalizedTitleKey, created.id);
        return { mode: "created" as const, id: created.id };
      })
    );

    for (const r of results) {
      savedIds.push(r.id);
      if (r.mode === "created") createdCount++;
      else updatedCount++;
    }
  }

  return {
    savedCount: createdCount + updatedCount,
    createdCount,
    updatedCount,
    savedIds,
  };
}
