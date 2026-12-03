/**
 * Pure slug & multi-tenant normalization helpers (safe for client & server imports).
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
  return (
    s
      .replace(/[^a-z0-9_]/g, "_")
      .replace(/^_+|_+$/g, "") || "anvreeality"
  );
}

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

export function generateUrlSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
