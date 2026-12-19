import { db, withDbRetry } from "@/prisma/db";
import {
  DEFAULT_CONSTRUCTION_CATEGORIES,
  FRONT_CATEGORY_COLORS,
  FrontCategoryGroup,
  LEGACY_DEFAULT_SLUGS,
  parseCategoryTags,
} from "@/lib/front-categories";

const globalForCategories = globalThis as unknown as {
  __truedealCategoriesSeeded?: boolean;
  __truedealLastKnownCategories?: FrontCategoryGroup[];
};

/**
 * Ensures Postgres has the default construction category groups if empty or still
 * holding only the uncustomized legacy seed placeholders. Never overwrites custom admin rows.
 */
export async function ensureConstructionCategoriesSeeded() {
  let rows = await withDbRetry(() =>
    db.orm.public.Category.orderBy((c) => c.order.asc()).all()
  );

  const isLegacyOnly =
    rows.length > 0 &&
    rows.every((r) => LEGACY_DEFAULT_SLUGS.has(r.slug)) &&
    !rows.some((r) => typeof r.icon === "string" && r.icon.startsWith("fa"));

  if (rows.length === 0 || isLegacyOnly) {
    if (isLegacyOnly) {
      for (const legacyRow of rows) {
        await withDbRetry(() =>
          db.orm.public.Category.where({ id: legacyRow.id }).deleteAll()
        );
      }
    }

    for (const cat of DEFAULT_CONSTRUCTION_CATEGORIES) {
      await withDbRetry(() =>
        db.orm.public.Category.upsert({
          conflictOn: { slug: cat.slug },
          create: {
            name: cat.groupTitle,
            slug: cat.slug,
            icon: cat.iconKey,
            count: cat.accentColor,
            tags: cat.items,
            isFeatured: cat.isFeatured,
            order: cat.order,
          },
          update: {
            name: cat.groupTitle,
            icon: cat.iconKey,
            count: cat.accentColor,
            tags: cat.items,
            isFeatured: cat.isFeatured,
            order: cat.order,
          },
        })
      );
    }

    rows = await withDbRetry(() =>
      db.orm.public.Category.orderBy((c) => c.order.asc()).all()
    );
  }

  globalForCategories.__truedealCategoriesSeeded = true;
  return rows;
}

export function mapDbCategoryToFrontGroup(row: {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  count: string | null;
  tags: unknown;
  isFeatured: boolean;
  order: number;
}): FrontCategoryGroup {
  const accentColor =
    row.count && FRONT_CATEGORY_COLORS[row.count] ? row.count : "indigo";

  return {
    id: row.id,
    groupTitle: row.name,
    slug: row.slug,
    iconKey: row.icon || "faTags",
    accentColor,
    isFeatured: row.isFeatured !== false,
    order: row.order || 0,
    items: parseCategoryTags(row.tags),
  };
}

/**
 * Loads active featured category groups for customer-facing front screens (/, /chat).
 * Retries transient Postgres socket resets and degrades cleanly without crashing SSR.
 */
export async function getPublicFrontCategories(): Promise<FrontCategoryGroup[]> {
  try {
    const rows = globalForCategories.__truedealCategoriesSeeded
      ? await withDbRetry(() =>
          db.orm.public.Category.orderBy((c) => c.order.asc()).all()
        )
      : await ensureConstructionCategoriesSeeded();

    const featured = rows
      .filter((r) => r.isFeatured !== false)
      .map(mapDbCategoryToFrontGroup);

    const resolved = featured.length > 0 ? featured : DEFAULT_CONSTRUCTION_CATEGORIES;
    globalForCategories.__truedealLastKnownCategories = resolved;
    return resolved;
  } catch (err: any) {
    console.warn(
      "getPublicFrontCategories fallback notice:",
      err?.message || String(err)
    );
    return (
      globalForCategories.__truedealLastKnownCategories ||
      DEFAULT_CONSTRUCTION_CATEGORIES
    );
  }
}
