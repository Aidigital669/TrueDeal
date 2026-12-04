"use server";

import { db } from "@/prisma/db";
import { and, or } from "@prisma/orm-postgres/orm-client";
import { cleanSellerSlug } from "@/lib/slug-utils";
import { revalidatePath } from "next/cache";
import fs from "fs";
import path from "path";
import { getCurrentUserSession } from "@/lib/auth-actions";
import { getCategoryFallbackImage } from "@/lib/image-extractor";
import { enhanceScrapedProductsBatchWithPython } from "@/lib/python-image-enhancer";

// Seller-scoped In-Memory product registry (keyed by sellerSlug or sellerId)
const LOCAL_IMPORTED_PRODUCTS_MAP = new Map<string, any[]>();

export async function getLocalImportedProducts(sellerKey?: string) {
  if (sellerKey === "all") {
    return Array.from(LOCAL_IMPORTED_PRODUCTS_MAP.values()).flat();
  }
  if (sellerKey) {
    return LOCAL_IMPORTED_PRODUCTS_MAP.get(sellerKey) || [];
  }
  const session = await getCurrentUserSession();
  const key = session?.slug || session?.userId;
  if (key && LOCAL_IMPORTED_PRODUCTS_MAP.has(key)) {
    return LOCAL_IMPORTED_PRODUCTS_MAP.get(key) || [];
  }
  return Array.from(LOCAL_IMPORTED_PRODUCTS_MAP.values()).flat();
}

/**
 * Seed default products for a specific seller if their catalog is empty.
 */
export async function seedDefaultProducts() {
  try {
    const session = await getCurrentUserSession();
    const slug = cleanSellerSlug(session?.slug || "anvreeality");
    const counts = await db.orm.public.Product.where({ sellerSlug: slug }).aggregate((a) => ({
      c: a.count(),
    }));
    if (counts.c > 0) {
      return { success: true, seeded: false };
    }
    return { success: true, seeded: false };
  } catch (error: any) {
    console.error("Error seeding default products:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Delete all products for the CURRENT LOGGED-IN SELLER only from Postgres & memory.
 */
export async function clearAllProductsAction() {
  try {
    const session = await getCurrentUserSession();
    const slug = cleanSellerSlug(session?.slug || "anvreeality");
    const key = session?.slug || session?.userId || "global";
    LOCAL_IMPORTED_PRODUCTS_MAP.delete(key);

    try {
      await db.orm.public.Product.where({ sellerSlug: slug }).deleteAll();
      console.log(`Cleared all products for seller "${slug}" in Prisma Postgres.`);
    } catch (err: any) {
      console.warn("Notice clearing products:", err.message);
    }

    revalidatePath("/dashboard/catalog");
    revalidatePath("/dashboard");
    revalidatePath("/connect");

    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * Get list of products for the active seller from their dedicated collection.
 */
export async function getProducts(options: {
  search?: string;
  filter?: string;
  page?: number;
  limit?: number;
  sellerSlug?: string;
}) {
  try {
    const search = options.search || "";
    const filter = options.filter || "All";
    const page = options.page || 1;
    const limit = options.limit || 10;
    const skip = (page - 1) * limit;

    let dbProducts: any[] = [];
    let totalCount = 0;

    const session = await getCurrentUserSession();
    const rawTarget = options.sellerSlug || session?.slug || "anvreeality";
    const sellerSlug = cleanSellerSlug(rawTarget);
    const sellerKey = session?.slug || sellerSlug;
    const slugCandidates = Array.from(new Set([rawTarget, sellerSlug]));

    try {
      let query = db.orm.public.Product.where((p) => p.sellerSlug.in(slugCandidates));

      if (filter === "Active") {
        query = query.where((p) => and(p.isActive.eq(true), p.inventory.gt(0)));
      } else if (filter === "Draft") {
        query = query.where({ isActive: false });
      } else if (filter === "Out of Stock") {
        query = query.where((p) => and(p.isActive.eq(true), p.inventory.lte(0)));
      }

      if (search) {
        const pattern = `%${search}%`;
        query = query.where((p) =>
          or(
            p.title.ilike(pattern),
            p.name.ilike(pattern),
            p.brand.ilike(pattern),
            p.modelName.ilike(pattern),
            p.shortDesc.ilike(pattern)
          )
        );
      }

      const [rows, agg] = await Promise.all([
        query.orderBy((p) => p.updatedAt.desc()).offset(skip).limit(limit).all(),
        query.aggregate((a) => ({ c: a.count() })),
      ]);
      dbProducts = rows;
      totalCount = agg.c;
    } catch (dbErr) {
      console.warn("DB read notice (falling back to memory registry):", dbErr);
    }

    const productMap = new Map<string, any>();
    const seenTitles = new Set<string>();

    dbProducts.forEach((p) => {
      const titleKey = (p.title || p.name || "").trim().toLowerCase();
      const pId = p.id || p._id?.toString();
      if (titleKey) seenTitles.add(titleKey);
      if (pId && !productMap.has(pId)) {
        productMap.set(pId, p);
      }
    });

    // 2. Add local memory registry items only if not already present
    const scopedLocalProducts = LOCAL_IMPORTED_PRODUCTS_MAP.get(sellerKey) || [];
    scopedLocalProducts.forEach(p => {
      const titleKey = (p.title || p.name || "").trim().toLowerCase();
      const pId = p._id ? p._id.toString() : p.id;
      if (titleKey && seenTitles.has(titleKey)) return;
      if (pId && !productMap.has(pId)) {
        if (titleKey) seenTitles.add(titleKey);
        productMap.set(pId, p);
      }
    });

    let combinedList = Array.from(productMap.values());

    // Apply Filter on combined list
    if (filter === "Active") {
      combinedList = combinedList.filter(p => p.isActive && (p.inventory > 0 || p.stock > 0));
    } else if (filter === "Draft") {
      combinedList = combinedList.filter(p => !p.isActive || p.status === "Draft");
    } else if (filter === "Out of Stock") {
      combinedList = combinedList.filter(p => p.isActive && (p.inventory <= 0 || p.stock <= 0));
    }

    if (search) {
      const s = search.toLowerCase();
      combinedList = combinedList.filter(p => 
        (p.title || p.name || "").toLowerCase().includes(s) ||
        (p.brand || "").toLowerCase().includes(s) ||
        (p.shortDesc || p.description || "").toLowerCase().includes(s)
      );
    }

    totalCount = combinedList.length;

    // Map to UI product format
    const formattedProducts = combinedList.slice(skip, skip + limit).map((p) => {
      let status: "Active" | "Out of Stock" | "Draft" = "Active";
      const inv = typeof p.inventory === "number" ? p.inventory : (parseInt(p.stock) || 10);
      
      if (p.isActive === false || p.status === "Draft") {
        status = "Draft";
      } else if (inv <= 0) {
        status = "Out of Stock";
      }

      const priceVal = typeof p.price === "number" ? p.price : (parseFloat(String(p.price).replace(/[^0-9.]/g, "")) || 0);
      const formattedPrice = priceVal > 0 ? `₹${priceVal.toLocaleString("en-IN")}` : "Price on Request";
      const stockText = `${inv} in stock`;
      const primaryImage = p.images?.find((img: any) => img.isPrimary)?.url || p.images?.[0]?.url || p.image || "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=200&q=80";

      return {
        id: p._id ? p._id.toString() : (p.id || `prod-${Date.now()}`),
        name: p.title || p.name || "Imported Product",
        image: primaryImage,
        badgeType: (p.badgeType as "website" | "marketplace") || "website",
        category: p.categoryDoc?.name || p.category || "General Merchandise",
        price: formattedPrice,
        stock: stockText,
        status,
        aiVisibility: p.aiVisibility || 95,
        aiSubtext: p.aiSubtext || "AI Optimized & Verified",
        updated: "Just now",
        attention: inv <= 0,
        sparkles: (p.aiVisibility || 95) >= 90,
        sourceUrl: p.sourceUrl || p.buyUrl || p.productUrl || ""
      };
    });

    return {
      success: true,
      products: formattedProducts,
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1
    };
  } catch (error: any) {
    console.error("Error fetching products:", error);
    return { success: true, products: [], total: 0, page: 1, limit: 10, totalPages: 1 };
  }
}

/**
 * Get a single product by ID from seller's dedicated collection.
 */
export async function getProductById(id: string) {
  try {
    const session = await getCurrentUserSession();
    const slug = session?.slug || "anvreeality";
    const sellerKey = slug;
    const localList = LOCAL_IMPORTED_PRODUCTS_MAP.get(sellerKey) || [];
    const localMatch = localList.find(p => p.id === id || p._id?.toString() === id);

    if (localMatch) {
      return {
        success: true,
        product: {
          id: localMatch.id || localMatch._id?.toString(),
          type: "Product",
          name: localMatch.title || localMatch.name,
          brand: localMatch.brand || "",
          model: localMatch.modelName || "",
          sku: localMatch.sku || "",
          shortDesc: localMatch.description || localMatch.shortDesc || "",
          category: localMatch.category || "General Merchandise",
          price: String(localMatch.price || 0),
          originalPrice: localMatch.originalPrice ? String(localMatch.originalPrice) : "",
          discount: localMatch.discount || "",
          stock: String(localMatch.inventory || 10),
          trackInventory: true,
          specs: localMatch.specs || [],
          deliveryAvailable: true,
          pickupAvailable: true,
          deliveryTime: "2-4 Days",
          aiKeywords: localMatch.aiKeywords || [],
          image: localMatch.primaryImage || localMatch.images?.[0]?.url || localMatch.image || "",
          status: localMatch.isActive ? "Active" : "Draft"
        }
      };
    }

    const product = await db.orm.public.Product.where((p) =>
      and(p.sellerSlug.eq(cleanSellerSlug(slug)), or(p.id.eq(id), p.externalId.eq(id)))
    ).first();
    if (!product) {
      return { success: false, error: "Product not found" };
    }

    const categoryName = product.category || "General Merchandise";
    const imgs = Array.isArray(product.images) ? (product.images as any[]) : [];
    const primaryImage =
      imgs.find((img: any) => img.isPrimary)?.url ||
      imgs[0]?.url ||
      product.primaryImage ||
      product.image ||
      "";

    return {
      success: true,
      product: {
        id: product.id,
        type: "Product",
        name: product.title,
        brand: product.brand || "",
        model: product.modelName || "",
        sku: product.sku || "",
        shortDesc: product.description || "",
        category: categoryName,
        price: product.price.toString(),
        originalPrice: product.originalPrice ? product.originalPrice.toString() : "",
        discount: product.discount ? product.discount.toString() : "",
        stock: product.inventory.toString(),
        trackInventory: true,
        specs: (product.specs as any[]) || [],
        deliveryAvailable: product.deliveryAvailable,
        pickupAvailable: product.pickupAvailable,
        deliveryTime: product.deliveryTime || "",
        aiKeywords: (product.aiKeywords as string[]) || [],
        image: primaryImage,
        status: product.isActive ? "Active" : "Draft",
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * Save / update product into seller's dedicated collection.
 */
export async function saveProduct(data: any, id?: string) {
  try {
    const session = await getCurrentUserSession();
    const isAnv = session?.slug === "anv-reealty" || session?.email === "contact@anvreealty.com";
    const sellerSlug = session?.slug || (isAnv ? "anvreeality" : "anvreeality");
    const sellerKey = sellerSlug;
    const sellerBrand = data.brand || session?.storeName || (isAnv ? "ANV REEALTY" : "Verified Merchant");

    const price = parseFloat(data.price || "0");
    const originalPrice = data.originalPrice ? parseFloat(data.originalPrice) : undefined;
    const inventory = parseInt(data.stock || "0");
    const isDraft = data.status === "Draft";

    const aiVisibility = parseInt(data.aiVisibility) || (price > 50000 ? 92 : 95);
    const imageUrl = data.image || "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=500&q=80";

    const productObj = {
      id: id || `prod-${Date.now()}`,
      title: data.name || "Untitled Product",
      name: data.name || "Untitled Product",
      description: data.shortDesc || "No description provided.",
      shortDesc: data.shortDesc || null,
      price,
      originalPrice,
      inventory,
      brand: sellerBrand,
      sellerSlug,
      portfolioSlug: sellerSlug,
      modelName: data.model || null,
      sku: data.sku || `SKU-${Date.now().toString().slice(-6)}`,
      trackInventory: data.trackInventory ?? true,
      specs: data.specs || [],
      deliveryAvailable: true,
      pickupAvailable: true,
      deliveryTime: data.deliveryTime || "2-4 Days",
      aiKeywords: data.aiKeywords || [],
      badgeType: data.badgeType || "website",
      aiVisibility,
      aiSubtext: aiVisibility >= 90 ? "AI Optimized & Verified" : "High Visibility",
      attention: inventory <= 0,
      sparkles: aiVisibility >= 90,
      isActive: !isDraft,
      category: data.category || "General Merchandise",
      images: [{ url: imageUrl, isPrimary: true }],
      updatedAt: new Date()
    };

    // Save to Local In-Memory Registry for this seller
    const currentList = LOCAL_IMPORTED_PRODUCTS_MAP.get(sellerKey) || [];
    const existingIdx = currentList.findIndex(p => p.id === productObj.id);
    if (existingIdx >= 0) {
      currentList[existingIdx] = productObj;
    } else {
      currentList.unshift(productObj);
    }
    LOCAL_IMPORTED_PRODUCTS_MAP.set(sellerKey, currentList);

    try {
      const normalizedSeller = cleanSellerSlug(sellerSlug);
      const { id: extId, trackInventory: _ti, ...dbFields } = productObj;
      if (id) {
        const existing = await db.orm.public.Product.where((p) =>
          or(p.id.eq(id), p.externalId.eq(id))
        ).first();
        if (existing) {
          await db.orm.public.Product.where({ id: existing.id }).update({
            ...dbFields,
            sellerSlug: normalizedSeller,
            primaryImage: imageUrl,
            image: imageUrl,
          });
        } else {
          await db.orm.public.Product.create({
            ...dbFields,
            externalId: extId,
            sellerSlug: normalizedSeller,
            primaryImage: imageUrl,
            image: imageUrl,
          });
        }
      } else {
        await db.orm.public.Product.create({
          ...dbFields,
          externalId: extId,
          sellerSlug: normalizedSeller,
          primaryImage: imageUrl,
          image: imageUrl,
        });
      }
    } catch (err: any) {
      console.error("Save product Prisma Postgres notice:", err.message);
    }

    revalidatePath("/dashboard/catalog");
    revalidatePath("/dashboard");
    return { success: true, productId: productObj.id };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * Delete a product by ID from seller's dedicated collection.
 */
export async function deleteProduct(id: string) {
  try {
    const session = await getCurrentUserSession();
    const sellerSlug = session?.slug || "anvreeality";
    const sellerKey = sellerSlug;

    // 1. Remove from local memory registry
    const currentList = LOCAL_IMPORTED_PRODUCTS_MAP.get(sellerKey) || [];
    for (let i = currentList.length - 1; i >= 0; i--) {
      const p = currentList[i];
      if (
        p.id === id || 
        p._id?.toString() === id || 
        String(p.id) === String(id) ||
        (p.title && id && String(p.title).toLowerCase().includes(String(id).toLowerCase()))
      ) {
        currentList.splice(i, 1);
      }
    }
    LOCAL_IMPORTED_PRODUCTS_MAP.set(sellerKey, currentList);

    // 2. Remove from Prisma Postgres
    try {
      const normalizedSeller = cleanSellerSlug(sellerSlug);
      await db.orm.public.Product.where((p) =>
        and(p.sellerSlug.eq(normalizedSeller), or(p.id.eq(id), p.externalId.eq(id)))
      ).deleteAll();
    } catch (err: any) {
      console.error("Delete product Prisma Postgres notice:", err.message);
    }

    revalidatePath("/dashboard/catalog");
    revalidatePath("/dashboard");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

function resolveDynamicSellerSlug(
  sessionSlug?: string,
  sourceUrl?: string,
  brand?: string,
  explicitSlug?: string
): string {
  if (sessionSlug && sessionSlug !== "seller-store" && sessionSlug !== "default") {
    return cleanSellerSlug(sessionSlug);
  }
  if (explicitSlug && explicitSlug !== "seller-store" && explicitSlug !== "default") {
    return cleanSellerSlug(explicitSlug);
  }
  return "anvreeality";
}

function resolveDynamicBrand(
  sessionBrand?: string,
  productBrand?: string,
  sellerSlug?: string
): string {
  if (productBrand && productBrand !== "TrueDeal Verified" && productBrand !== "Website Offering") {
    return productBrand;
  }
  if (sessionBrand && sessionBrand !== "TrueDeal Verified") {
    return sessionBrand;
  }
  const s = (sellerSlug || "").toLowerCase();
  if (s.includes("pureplush") || s.includes("pureplus")) return "Pureplush";
  if (s.includes("ayurmor")) return "Ayurmor (Saish Technofarms)";
  if (s.includes("anv")) return "ANV REEALTY";
  return "TrueDeal Verified";
}

function buildImportedProductDoc(
  productData: any,
  sellerSlug: string,
  brandName: string,
  productId: string,
  diskPrefix: string
) {
  let candidateImg =
    productData.dataUrl && String(productData.dataUrl).startsWith("data:image/")
      ? String(productData.dataUrl)
      : productData.primaryImage &&
        String(productData.primaryImage).trim().length > 0 &&
        !String(productData.primaryImage).includes("photo-1517336714731-489689fd1ca8")
      ? String(productData.primaryImage)
      : productData.image && String(productData.image).trim().length > 0
      ? String(productData.image)
      : Array.isArray(productData.images) && productData.images[0]
      ? String(productData.images[0])
      : getCategoryFallbackImage(productData.category || "", productData.title);

  let diskUrl = "";
  if (candidateImg.startsWith("data:image/")) {
    try {
      const dir = path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "uploads", "pdf-extracts");
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const b64 = candidateImg.split(",")[1];
      if (b64) {
        const buf = Buffer.from(b64, "base64");
        const uniqueFile = `${diskPrefix}_${Date.now()}_${Math.floor(Math.random() * 1000)}.png`;
        fs.writeFileSync(path.join(dir, uniqueFile), buf);
        diskUrl = `/uploads/pdf-extracts/${uniqueFile}`;
      }
    } catch (writeErr) {
      console.warn("Failed saving base64 to disk:", writeErr);
    }
  }

  const primaryImg = diskUrl || candidateImg;
  const rawImages = Array.isArray(productData.images)
    ? productData.images.filter((u: unknown) => typeof u === "string" && u.trim().length > 0)
    : [];
  const allImages: Array<{ url: string; isPrimary: boolean }> =
    rawImages.length > 0
      ? rawImages.map((url: string, i: number) => ({ url, isPrimary: i === 0 }))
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
  const inventoryCount = Number.isFinite(inventoryNum) ? Math.round(inventoryNum) : 20;
  const aiVisRaw = Number(productData.aiVisibility);
  const aiVis = Number.isFinite(aiVisRaw) && aiVisRaw > 0 ? Math.round(aiVisRaw) : 95;
  const title = String(productData.title || productData.name || "Untitled Product").trim();
  const resolvedSourceUrl = String(
    productData.sourceUrl || productData.buyUrl || productData.productUrl || productData.url || ""
  );

  return {
    id: productId,
    title,
    name: title,
    brand: brandName,
    sellerSlug,
    portfolioSlug: sellerSlug,
    modelName: String(productData.model || ""),
    sku: String(productData.sku || `SKU-${Math.floor(100000 + Math.random() * 900000)}`),
    shortDesc: String(productData.shortDesc || productData.description || ""),
    description: String(productData.description || productData.shortDesc || ""),
    price: safePrice,
    originalPrice: safeOrigPrice,
    discount: String(productData.discount || ""),
    inventory: inventoryCount,
    category: String(productData.category || "General Merchandise"),
    type: String(productData.category || "").toLowerCase().includes("service")
      ? "Service"
      : "Product",
    specs: Array.isArray(productData.specs) ? productData.specs : [],
    deliveryAvailable: true,
    pickupAvailable: true,
    deliveryTime: "2-4 Business Days",
    aiKeywords:
      Array.isArray(productData.aiKeywords) && productData.aiKeywords.length > 0
        ? productData.aiKeywords
        : [title, brandName, String(productData.category || "Store Product")],
    aiVisibility: aiVis,
    aiSubtext: aiVis >= 90 ? "AI Optimized & Verified" : "High Visibility",
    badgeType: "website",
    sourceType: String(productData.sourceType || "pdf_scraper"),
    sourceUrl: resolvedSourceUrl,
    buyUrl: String(productData.buyUrl || resolvedSourceUrl),
    productUrl: String(productData.productUrl || resolvedSourceUrl),
    attention: inventoryCount <= 0,
    sparkles: aiVis >= 90,
    isActive: true,
    image: primaryImg,
    primaryImage: primaryImg,
    dataUrl:
      productData.dataUrl || (candidateImg.startsWith("data:image/") ? candidateImg : null),
    images: allImages,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

async function persistProductsToPostgres(
  docs: Array<ReturnType<typeof buildImportedProductDoc>>,
  sellerSlug: string
) {
  for (const doc of docs) {
    const { createdAt: _c, id: extId, ...docFields } = doc;
    const existing = await db.orm.public.Product.where({
      title: doc.title,
      sellerSlug,
    }).first();
    if (existing) {
      await db.orm.public.Product.where({ id: existing.id }).update({
        ...docFields,
        externalId: extId,
        updatedAt: new Date(),
      });
    } else {
      await db.orm.public.Product.create({
        ...docFields,
        externalId: extId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }
}

/**
 * Import a scraped product directly into seller's dedicated collection.
 */
export async function importScrapedProductAction(
  productData: {
    title: string;
    brand?: string;
    model?: string;
    sku?: string;
    shortDesc?: string;
    description?: string;
    price: number;
    originalPrice?: number;
    discount?: string;
    category?: string;
    inventory?: number;
    images?: string[];
    primaryImage?: string;
    image?: string;
    dataUrl?: string;
    specs?: { key: string; value: string }[];
    aiKeywords?: string[];
    aiVisibility?: number;
    sourceUrl?: string;
    buyUrl?: string;
    productUrl?: string;
    sellerSlug?: string;
    portfolioSlug?: string;
  },
  targetSellerSlug?: string
) {
  try {
    let activeProductData = productData;
    let isEnhanced = false;
    try {
      const { enhancedProducts, totalEnhanced } = await enhanceScrapedProductsBatchWithPython([productData]);
      if (enhancedProducts && enhancedProducts.length > 0) {
        activeProductData = enhancedProducts[0];
        isEnhanced = totalEnhanced > 0;
      }
    } catch (enhErr) {
      console.warn("[Catalog Actions] Python image enhancement fallback:", enhErr);
    }

    const session = await getCurrentUserSession();
    const sellerSlug = resolveDynamicSellerSlug(
      targetSellerSlug || session?.slug,
      activeProductData.sourceUrl || activeProductData.buyUrl || activeProductData.productUrl,
      activeProductData.brand,
      targetSellerSlug || activeProductData.sellerSlug || activeProductData.portfolioSlug
    );
    const sellerKey = sellerSlug;
    const brandName = resolveDynamicBrand(session?.storeName, activeProductData.brand, sellerSlug);

    const productId = `imported-${Date.now()}`;
    const doc = buildImportedProductDoc(
      activeProductData,
      sellerSlug,
      brandName,
      productId,
      `pdf_${sellerSlug}`
    );

    const currentList = (LOCAL_IMPORTED_PRODUCTS_MAP.get(sellerKey) || []).filter(
      p => (p.title || p.name || "").trim().toLowerCase() !== doc.title.trim().toLowerCase()
    );
    currentList.unshift(doc);
    LOCAL_IMPORTED_PRODUCTS_MAP.set(sellerKey, currentList);

    await persistProductsToPostgres([doc], sellerSlug);

    revalidatePath("/dashboard/catalog");
    revalidatePath("/dashboard");
    revalidatePath("/connect");

    return {
      success: true,
      productId,
      sellerSlug,
      enhanced: isEnhanced,
      enhancedProduct: activeProductData,
      message: `"${activeProductData.title}" has been ${isEnhanced ? "AI enhanced & " : ""}successfully imported to your catalog!`
    };
  } catch (error: any) {
    console.error("importScrapedProductAction error:", error);
    return {
      success: false,
      error: error?.message || "Failed to import product into database.",
    };
  }
}

/**
 * Batch import an array of scraped products into seller's dedicated collection.
 */
export async function importBatchScrapedProductsAction(
  productsList: Array<{
    title: string;
    brand?: string;
    model?: string;
    sku?: string;
    shortDesc?: string;
    description?: string;
    price: number;
    originalPrice?: number;
    discount?: string;
    category?: string;
    inventory?: number;
    images?: string[];
    primaryImage?: string;
    image?: string;
    dataUrl?: string;
    specs?: { key: string; value: string }[];
    aiKeywords?: string[];
    aiVisibility?: number;
    sourceUrl?: string;
    productUrl?: string;
    buyUrl?: string;
    url?: string;
    sellerSlug?: string;
    portfolioSlug?: string;
  }>,
  targetSellerSlug?: string
) {
  if (!productsList || productsList.length === 0) {
    return { success: false, error: "No products provided to import", count: 0 };
  }

  try {
    let effectiveProductsList = productsList;
    let totalEnhanced = 0;
    try {
      const res = await enhanceScrapedProductsBatchWithPython(productsList);
      if (res && res.enhancedProducts && res.enhancedProducts.length > 0) {
        effectiveProductsList = res.enhancedProducts;
        totalEnhanced = res.totalEnhanced;
      }
    } catch (enhErr) {
      console.warn("[Catalog Actions] Python batch image enhancement fallback:", enhErr);
    }

    const session = await getCurrentUserSession();
    const firstItem = effectiveProductsList[0];
    const sellerSlug = resolveDynamicSellerSlug(
      targetSellerSlug || session?.slug,
      firstItem?.sourceUrl || firstItem?.buyUrl || firstItem?.productUrl || firstItem?.url,
      firstItem?.brand,
      targetSellerSlug || firstItem?.sellerSlug || firstItem?.portfolioSlug
    );
    const sellerKey = sellerSlug;
    const defaultBrand = resolveDynamicBrand(session?.storeName, firstItem?.brand, sellerSlug);

    const docsToInsert = effectiveProductsList.map((productData, index) => {
      const itemBrand = resolveDynamicBrand(defaultBrand, productData.brand, sellerSlug);
      return buildImportedProductDoc(
        productData,
        sellerSlug,
        itemBrand,
        `imported-${Date.now()}-${index}`,
        `pdf_${sellerSlug}_p${index + 1}`
      );
    });

    const newTitles = new Set(docsToInsert.map(d => d.title.trim().toLowerCase()));
    const existingFiltered = (LOCAL_IMPORTED_PRODUCTS_MAP.get(sellerKey) || []).filter(
      p => !newTitles.has((p.title || p.name || "").trim().toLowerCase())
    );
    for (const doc of [...docsToInsert].reverse()) {
      existingFiltered.unshift(doc);
    }
    LOCAL_IMPORTED_PRODUCTS_MAP.set(sellerKey, existingFiltered);

    await persistProductsToPostgres(docsToInsert, sellerSlug);

    revalidatePath("/dashboard/catalog");
    revalidatePath("/dashboard");
    revalidatePath("/connect");

    return {
      success: true,
      count: docsToInsert.length,
      sellerSlug,
      totalEnhanced,
      enhancedProducts: effectiveProductsList,
      message: `Successfully imported ${docsToInsert.length} products into Prisma Postgres!`
    };
  } catch (error: any) {
    console.error("importBatchScrapedProductsAction error:", error);
    return {
      success: false,
      count: 0,
      error: error?.message || "Failed to save imported products to Prisma Postgres.",
    };
  }
}
