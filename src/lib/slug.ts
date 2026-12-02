/**
 * Pure seller-slug helpers, free of any database imports, so client
 * components can use them without pulling the MongoDB driver in.
 */

/**
 * Clean slug into a safe, valid collection name component
 */
export function cleanSellerSlug(slug: string): string {
  if (!slug) return "anvreeality";
  const s = slug.toLowerCase().trim();
  if (
    s === "anv" ||
    s === "anv-reealty" ||
    s === "anvreeality" ||
    s === "anv_reealty" ||
    s === "anv-reality" ||
    s === "anvrealty"
  ) {
    return "anvreeality";
  }
  if (s === "seller-store" || s === "seller_store" || s === "default") {
    return "anvreeality";
  }
  return s
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/^_+|_+$/g, "") || "anvreeality";
}

/**
 * Generate isolated collection name for a seller's products inside Truedeal DB
 * Examples:
 * - "anvreeality" -> "products_anvreeality"
 * - "ayurmor-more" -> "products_ayurmor_more"
 * - "montera-tiles" -> "products_montera_tiles"
 */
export function getSellerProductCollectionName(slug?: string): string {
  if (!slug || slug === "all" || slug === "global" || slug === "master") {
    return "products";
  }
  const clean = cleanSellerSlug(slug);
  if (clean === "products") {
    return "products";
  }
  return `products_${clean}`;
}
