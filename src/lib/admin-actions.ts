"use server";

import { db } from "@/prisma/db";
import { and, or } from "@prisma/orm-postgres/orm-client";
import { cleanSellerSlug, generateUrlSlug, getSellerProductCollectionName } from "./slug-utils";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getCurrentUserSession, UserSession } from "./auth-actions";
import { getRealVisitorAnalytics } from "./telemetry";
import { isHttpsRequest } from "./cookie-utils";
import {
  DEFAULT_CONSTRUCTION_CATEGORIES,
  FrontCategoryItem,
  parseCategoryTags,
} from "./front-categories";
import { ensureConstructionCategoriesSeeded } from "./front-category-service";

const SESSION_COOKIE_NAME = "truedeal_session";

/**
 * 1. Admin Verification & Session Authentication Guard
 */
export async function verifyAdminSession(): Promise<{ isAdmin: boolean; user: UserSession | null }> {
  try {
    const session = await getCurrentUserSession();
    if (!session) {
      return { isAdmin: false, user: null };
    }

    if (session.role === "admin") {
      return { isAdmin: true, user: session };
    }

    const email = session.email?.toLowerCase().trim();
    const userDoc = await db.orm.public.User.where((u) =>
      email ? or(u.id.eq(session.userId), u.email.eq(email)) : u.id.eq(session.userId)
    ).first();

    if (userDoc && (userDoc.role === "admin" || userDoc.isAdmin === true)) {
      return { isAdmin: true, user: session };
    }

    return { isAdmin: false, user: session };
  } catch (err) {
    console.error("verifyAdminSession error:", err);
    return { isAdmin: false, user: null };
  }
}

/**
 * 1-Click Fast Login / Switch as Super Admin for Demo & Administration
 */
export async function loginAsAdminAction() {
  try {
    const adminEmail = "admin@truedeal.in";

    let adminUser = await db.orm.public.User.where((u) =>
      or(u.email.eq(adminEmail), u.role.eq("admin"))
    ).first();

    if (!adminUser) {
      adminUser = await db.orm.public.User.create({
        name: "Super Admin",
        email: adminEmail,
        role: "admin",
        isAdmin: true,
        phone: "+91-9800000000",
      });
    } else if (adminUser.role !== "admin") {
      await db.orm.public.User.where({ id: adminUser.id }).update({
        role: "admin",
        isAdmin: true,
        updatedAt: new Date(),
      });
    }

    const sessionPayload: UserSession = {
      userId: adminUser.id,
      email: adminUser.email,
      name: adminUser.name || "Super Admin",
      role: "admin",
      phone: adminUser.phone || "+91-9800000000",
    };

    const cookieStore = await cookies();
    const secure = await isHttpsRequest();
    cookieStore.set(SESSION_COOKIE_NAME, JSON.stringify(sessionPayload), {
      httpOnly: true,
      secure,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });

    revalidatePath("/admin");
    revalidatePath("/dashboard");
    revalidatePath("/");

    return { success: true, user: sessionPayload, redirect: "/admin" };
  } catch (err: any) {
    console.error("loginAsAdminAction error:", err);
    return { success: false, error: err.message || "Failed to switch to Admin" };
  }
}

/**
 * Impersonate any Seller Store (Admin one-click login into seller portal)
 */
export async function impersonateSellerAction(sellerSlug: string) {
  try {
    const authCheck = await verifyAdminSession();
    if (!authCheck.isAdmin) {
      return { success: false, error: "Unauthorized: Super Admin privileges required." };
    }

    const cleanSlug = cleanSellerSlug(sellerSlug);
    const urlSlug = generateUrlSlug(sellerSlug) || cleanSlug;
    const slugCandidates = Array.from(new Set([sellerSlug, cleanSlug, urlSlug].filter(Boolean)));

    const seller = await db.orm.public.Seller.where((s) => s.slug.in(slugCandidates)).first();

    const targetSlug = seller?.slug || urlSlug;
    const storeName = seller?.storeName || targetSlug;
    const email = seller?.email || `contact@${cleanSlug}.com`;

    const sessionPayload: UserSession = {
      userId: seller?.userId || `seller-${targetSlug}`,
      email,
      name: storeName,
      role: "seller",
      storeName,
      slug: targetSlug,
    };

    const cookieStore = await cookies();
    const secure = await isHttpsRequest();
    cookieStore.set(SESSION_COOKIE_NAME, JSON.stringify(sessionPayload), {
      httpOnly: true,
      secure,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });
    cookieStore.set("truedeal_seller_slug", targetSlug, {
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/portfolio");
    revalidatePath("/dashboard/catalog");
    revalidatePath("/dashboard/business");
    revalidatePath("/connect");

    return { success: true, redirect: `/dashboard?seller=${targetSlug}`, storeName };
  } catch (err: any) {
    console.error("impersonateSellerAction error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * 2. Get Comprehensive Real-Time Admin Overview Stats
 */
export async function getAdminOverviewStats() {
  const startTime = Date.now();
  try {
    const [
      totalUsersAgg,
      totalSellersAgg,
      totalCustomersAgg,
      totalAdminsAgg,
      totalInquiriesAgg,
      pendingInquiriesAgg,
      totalPortfoliosAgg,
      publishedPortfoliosAgg,
      totalProductsAgg,
      totalCategoriesAgg,
      recentSellers,
      recentInquiries,
      groupedProducts,
    ] = await Promise.all([
      db.orm.public.User.aggregate((a) => ({ c: a.count() })),
      db.orm.public.Seller.aggregate((a) => ({ c: a.count() })),
      db.orm.public.User.where({ role: "customer" }).aggregate((a) => ({ c: a.count() })),
      db.orm.public.User.where({ role: "admin" }).aggregate((a) => ({ c: a.count() })),
      db.orm.public.Inquiry.aggregate((a) => ({ c: a.count() })),
      db.orm.public.Inquiry.where((i) => i.status.in(["NEW", "New", "PENDING", ""])).aggregate((a) => ({
        c: a.count(),
      })),
      db.orm.public.Portfolio.aggregate((a) => ({ c: a.count() })),
      db.orm.public.Portfolio.where({ isPublished: true }).aggregate((a) => ({ c: a.count() })),
      db.orm.public.Product.aggregate((a) => ({ c: a.count() })),
      db.orm.public.Category.aggregate((a) => ({ c: a.count() })),
      db.orm.public.Seller.orderBy((s) => s.createdAt.desc()).limit(5).all(),
      db.orm.public.Inquiry.orderBy((i) => i.createdAt.desc()).limit(6).all(),
      db.orm.public.Product.groupBy("sellerSlug").aggregate((a) => ({ c: a.count() })),
    ]);

    const collectionStats = groupedProducts.map((g) => ({
      name: `products_${g.sellerSlug}`,
      count: g.c,
    }));

    const pingMs = Date.now() - startTime;

    return {
      success: true,
      stats: {
        totalUsers: totalUsersAgg.c,
        totalSellers: totalSellersAgg.c,
        totalCustomers: totalCustomersAgg.c,
        totalAdmins: totalAdminsAgg.c,
        totalProducts: totalProductsAgg.c,
        totalInquiries: totalInquiriesAgg.c,
        pendingInquiries: pendingInquiriesAgg.c,
        totalPortfolios: totalPortfoliosAgg.c,
        publishedPortfolios: publishedPortfoliosAgg.c,
        totalCategories: totalCategoriesAgg.c || 8,
        totalCollections: Math.max(1, collectionStats.length),
        pingMs,
        databaseName: "prisma-postgres",
      },
      collectionStats,
      recentSellers: JSON.parse(JSON.stringify(recentSellers.map((s) => ({ ...s, _id: s.id })))),
      recentInquiries: JSON.parse(JSON.stringify(recentInquiries.map((i) => ({ ...i, _id: i.id })))),
    };
  } catch (err: any) {
    console.error("getAdminOverviewStats error:", err);
    return {
      success: false,
      error: err.message,
      stats: {
        totalUsers: 0,
        totalSellers: 0,
        totalCustomers: 0,
        totalAdmins: 1,
        totalProducts: 0,
        totalInquiries: 0,
        pendingInquiries: 0,
        totalPortfolios: 0,
        publishedPortfolios: 0,
        totalCategories: 8,
        totalCollections: 1,
        pingMs: 0,
        databaseName: "prisma-postgres",
      },
      collectionStats: [],
      recentSellers: [],
      recentInquiries: [],
    };
  }
}

/**
 * 3. Multi-Tenant Seller Management
 */
export async function getAdminSellersList(params?: {
  search?: string;
  status?: string;
  verified?: string;
  page?: number;
  limit?: number;
}) {
  try {
    const search = params?.search?.trim() || "";
    let query = db.orm.public.Seller.orderBy((s) => s.createdAt.desc());

    if (params?.status === "active") {
      query = db.orm.public.Seller.where({ isActive: true }).orderBy((s) => s.createdAt.desc());
    } else if (params?.status === "inactive") {
      query = db.orm.public.Seller.where({ isActive: false }).orderBy((s) => s.createdAt.desc());
    }

    if (search) {
      const pattern = `%${search}%`;
      query = query.where((s) =>
        or(
          s.storeName.ilike(pattern),
          s.slug.ilike(pattern),
          s.email.ilike(pattern),
          s.phone.ilike(pattern),
          s.city.ilike(pattern),
          s.businessType.ilike(pattern)
        )
      );
    }

    const sellersRaw = await query.all();

    const enrichedSellers = await Promise.all(
      sellersRaw.map(async (s) => {
        const cleanSlug = cleanSellerSlug(s.slug);
        const colName = s.collectionName || getSellerProductCollectionName(s.slug);
        const prodCountAgg = await db.orm.public.Product.where((p) =>
          or(p.sellerSlug.eq(s.slug), p.sellerSlug.eq(cleanSlug))
        ).aggregate((a) => ({ c: a.count() }));

        const portfolio = await db.orm.public.Portfolio.where({ slug: s.slug }).first();
        const isVerified = Boolean(s.gstin);

        return {
          _id: s.id,
          userId: s.userId || "",
          storeName: s.storeName || "Unnamed Store",
          slug: s.slug || "seller",
          collectionName: colName,
          email: s.email || "",
          phone: s.phone || "",
          city: s.city || portfolio?.city || "Mumbai",
          businessType: s.businessType || portfolio?.businessType || "Verified Merchant",
          website: s.website || portfolio?.website || "",
          gstin: s.gstin || portfolio?.gstin || "",
          isActive: s.isActive !== false,
          isVerified,
          productCount: prodCountAgg.c,
          hasPortfolio: Boolean(portfolio),
          portfolioPublished: portfolio?.isPublished !== false,
          rating: portfolio?.rating || 4.9,
          totalReviews: portfolio?.totalReviews || 0,
          createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : new Date().toISOString(),
        };
      })
    );

    const filteredByVerified =
      params?.verified === "true"
        ? enrichedSellers.filter((s) => s.isVerified)
        : params?.verified === "false"
        ? enrichedSellers.filter((s) => !s.isVerified)
        : enrichedSellers;

    return {
      success: true,
      sellers: filteredByVerified,
      total: filteredByVerified.length,
    };
  } catch (err: any) {
    console.error("getAdminSellersList error:", err);
    return { success: false, error: err.message, sellers: [], total: 0 };
  }
}

export async function updateSellerStatusAction(
  slug: string,
  updates: {
    isActive?: boolean;
    isVerified?: boolean;
    storeName?: string;
    businessType?: string;
    city?: string;
    phone?: string;
    email?: string;
  }
) {
  try {
    const cleanSlug = cleanSellerSlug(slug);
    const { isVerified: _iv, ...validUpdates } = updates;

    await db.orm.public.Seller.where((s) => or(s.slug.eq(slug), s.slug.eq(cleanSlug))).update({
      ...validUpdates,
      updatedAt: new Date(),
    });

    if (updates.storeName) {
      await db.orm.public.Portfolio.where((p) => or(p.slug.eq(slug), p.slug.eq(cleanSlug))).update({
        companyName: updates.storeName,
        updatedAt: new Date(),
      });
    }

    revalidatePath("/admin/sellers");
    revalidatePath("/admin");
    return { success: true };
  } catch (err: any) {
    console.error("updateSellerStatusAction error:", err);
    return { success: false, error: err.message };
  }
}

export async function deleteSellerAction(slug: string, purgeCollection: boolean = false) {
  try {
    const cleanSlug = cleanSellerSlug(slug);

    await db.orm.public.Seller.where((s) => or(s.slug.eq(slug), s.slug.eq(cleanSlug))).deleteAll();
    await db.orm.public.Portfolio.where((p) => or(p.slug.eq(slug), p.slug.eq(cleanSlug))).deleteAll();

    if (purgeCollection) {
      await db.orm.public.Product.where((p) =>
        or(p.sellerSlug.eq(slug), p.sellerSlug.eq(cleanSlug))
      ).deleteAll();
    }

    revalidatePath("/admin/sellers");
    revalidatePath("/admin");
    return { success: true };
  } catch (err: any) {
    console.error("deleteSellerAction error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * 4. Global Multi-Tenant Catalog Supervision
 */
export async function getAdminProductsList(params?: {
  search?: string;
  sellerSlug?: string;
  category?: string;
  page?: number;
  limit?: number;
}) {
  try {
    const search = params?.search?.toLowerCase().trim() || "";
    const sellerSlug = params?.sellerSlug || "all";
    const categoryFilter = params?.category || "all";

    let query = db.orm.public.Product.orderBy((p) => p.createdAt.desc());

    if (sellerSlug !== "all") {
      const clean = cleanSellerSlug(sellerSlug);
      query = query.where((p) => or(p.sellerSlug.eq(sellerSlug), p.sellerSlug.eq(clean)));
    }
    if (categoryFilter !== "all") {
      query = query.where((p) => p.category.ilike(`%${categoryFilter}%`));
    }

    const items = await query.limit(300).all();

    let allProducts = items.map((item) => {
      const imgs = Array.isArray(item.images) ? (item.images as any[]) : [];
      return {
        _id: item.id,
        title: item.title || item.name || "Untitled Listing",
        description: item.description || item.shortDesc || "",
        price: item.price || 0,
        originalPrice: item.originalPrice,
        category: item.category || "General",
        brand: item.brand || item.sellerSlug,
        sellerSlug: item.sellerSlug,
        collectionName: item.sourceCollection || `products_${item.sellerSlug}`,
        image:
          imgs.find((img: any) => img.isPrimary)?.url ||
          imgs[0]?.url ||
          item.primaryImage ||
          item.image ||
          "https://images.unsplash.com/photo-1557821552-17105176677c?w=400&q=80",
        isActive: item.isActive !== false,
        isFeatured: false,
        aiVisibility: item.aiVisibility || 90,
        sourceUrl: item.sourceUrl || item.buyUrl || item.productUrl || "",
        createdAt: item.createdAt ? new Date(item.createdAt).toISOString() : new Date().toISOString(),
      };
    });

    if (search) {
      allProducts = allProducts.filter(
        (p) =>
          p.title.toLowerCase().includes(search) ||
          p.description.toLowerCase().includes(search) ||
          p.category.toLowerCase().includes(search) ||
          (p.brand || "").toLowerCase().includes(search) ||
          p.sellerSlug.toLowerCase().includes(search)
      );
    }

    return {
      success: true,
      products: allProducts,
      total: allProducts.length,
    };
  } catch (err: any) {
    console.error("getAdminProductsList error:", err);
    return { success: false, error: err.message, products: [], total: 0 };
  }
}

export async function updateAdminProductAction(
  productId: string,
  _sellerSlug: string,
  updates: {
    title?: string;
    price?: number;
    category?: string;
    isActive?: boolean;
    isFeatured?: boolean;
    aiVisibility?: number;
    description?: string;
  }
) {
  try {
    const { isFeatured: _if, ...validUpdates } = updates;
    await db.orm.public.Product.where({ id: productId }).update({
      ...validUpdates,
      updatedAt: new Date(),
    });

    revalidatePath("/admin/products");
    revalidatePath("/dashboard/catalog");
    revalidatePath("/");
    return { success: true };
  } catch (err: any) {
    console.error("updateAdminProductAction error:", err);
    return { success: false, error: err.message };
  }
}

export async function deleteAdminProductAction(productId: string, _sellerSlug: string) {
  try {
    await db.orm.public.Product.where({ id: productId }).deleteAll();

    revalidatePath("/admin/products");
    revalidatePath("/dashboard/catalog");
    return { success: true };
  } catch (err: any) {
    console.error("deleteAdminProductAction error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * 5. Buyer Inquiries & Leads Dispatch Center
 */
export async function getAdminInquiriesList(params?: {
  search?: string;
  status?: string;
  sellerSlug?: string;
}) {
  try {
    let query = db.orm.public.Inquiry.orderBy((i) => i.createdAt.desc());

    if (params?.status && params.status !== "all") {
      query = query.where({ status: params.status });
    }
    if (params?.sellerSlug && params.sellerSlug !== "all") {
      query = query.where({ sellerSlug: params.sellerSlug });
    }
    if (params?.search) {
      const pattern = `%${params.search.trim()}%`;
      query = query.where((i) =>
        or(
          i.name.ilike(pattern),
          i.email.ilike(pattern),
          i.phone.ilike(pattern),
          i.message.ilike(pattern),
          i.sellerSlug.ilike(pattern),
          i.productTitle.ilike(pattern)
        )
      );
    }

    const inquiriesRaw = await query.all();

    const formatted = inquiriesRaw.map((inq) => ({
      _id: inq.id,
      name: inq.name || "Anonymous Buyer",
      email: inq.email || "",
      phone: inq.phone || "",
      sellerSlug: inq.sellerSlug || "general",
      productTitle: inq.productTitle || "General RFQ Inquiry",
      message: inq.message || "",
      status: inq.status || "NEW",
      createdAt: inq.createdAt ? new Date(inq.createdAt).toISOString() : new Date().toISOString(),
    }));

    return {
      success: true,
      inquiries: formatted,
      total: formatted.length,
    };
  } catch (err: any) {
    console.error("getAdminInquiriesList error:", err);
    return { success: false, error: err.message, inquiries: [], total: 0 };
  }
}

export async function updateInquiryStatusAction(
  inquiryId: string,
  status: "NEW" | "IN_PROGRESS" | "RESOLVED" | "CLOSED"
) {
  try {
    await db.orm.public.Inquiry.where({ id: inquiryId }).update({ status });

    revalidatePath("/admin/inquiries");
    revalidatePath("/admin");
    return { success: true };
  } catch (err: any) {
    console.error("updateInquiryStatusAction error:", err);
    return { success: false, error: err.message };
  }
}

export async function deleteInquiryAction(inquiryId: string) {
  try {
    await db.orm.public.Inquiry.where({ id: inquiryId }).deleteAll();

    revalidatePath("/admin/inquiries");
    return { success: true };
  } catch (err: any) {
    console.error("deleteInquiryAction error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * 6. User Management & Access Elevation
 */
export async function getAdminUsersList(params?: { search?: string; role?: string }) {
  try {
    let query = db.orm.public.User.orderBy((u) => u.createdAt.desc());

    if (params?.role && params.role !== "all") {
      query = query.where({ role: params.role });
    }
    if (params?.search) {
      const pattern = `%${params.search.trim()}%`;
      query = query.where((u) =>
        or(
          u.name.ilike(pattern),
          u.email.ilike(pattern),
          u.phone.ilike(pattern),
          u.role.ilike(pattern)
        )
      );
    }

    const usersRaw = await query.all();

    const formatted = usersRaw.map((u) => ({
      _id: u.id,
      name: u.name || "User",
      email: u.email || "",
      phone: u.phone || "",
      role: u.role || "customer",
      isAdmin: u.role === "admin" || Boolean(u.isAdmin),
      isVerified: Boolean(u.phone),
      createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : new Date().toISOString(),
    }));

    return {
      success: true,
      users: formatted,
      total: formatted.length,
    };
  } catch (err: any) {
    console.error("getAdminUsersList error:", err);
    return { success: false, error: err.message, users: [], total: 0 };
  }
}

export async function updateUserRoleAction(
  userId: string,
  newRole: "admin" | "seller" | "customer"
) {
  try {
    await db.orm.public.User.where({ id: userId }).update({
      role: newRole,
      isAdmin: newRole === "admin",
      updatedAt: new Date(),
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin");
    return { success: true };
  } catch (err: any) {
    console.error("updateUserRoleAction error:", err);
    return { success: false, error: err.message };
  }
}

export async function deleteUserAction(userId: string) {
  try {
    await db.orm.public.User.where({ id: userId }).deleteAll();

    revalidatePath("/admin/users");
    return { success: true };
  } catch (err: any) {
    console.error("deleteUserAction error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * 7. Marketplace Categories & Taxonomy Engine
 */
export async function getAdminCategoriesList() {
  try {
    const auth = await verifyAdminSession();
    if (!auth.isAdmin) {
      return { success: false, error: "Admin authorization required", categories: [] };
    }

    const categories = await ensureConstructionCategoriesSeeded();

    const formatted = categories.map((c) => {
      const items = parseCategoryTags(c.tags);
      return {
        _id: c.id,
        name: c.name,
        slug: c.slug,
        icon: c.icon || "faTags",
        accentColor: c.count || "indigo",
        items,
        tags: items.map((i) => i.category),
        isFeatured: c.isFeatured !== false,
        order: c.order || 0,
      };
    });

    return { success: true, categories: formatted };
  } catch (err: any) {
    console.error("getAdminCategoriesList error:", err);
    return { success: false, error: err.message, categories: [] };
  }
}

export async function saveAdminCategoryAction(categoryData: {
  _id?: string;
  name: string;
  slug: string;
  icon?: string;
  accentColor?: string;
  items?: FrontCategoryItem[];
  tags?: string[];
  isFeatured?: boolean;
  order?: number;
}) {
  try {
    const auth = await verifyAdminSession();
    if (!auth.isAdmin) {
      return { success: false, error: "Admin authorization required" };
    }

    const normalizedItems: FrontCategoryItem[] =
      Array.isArray(categoryData.items) && categoryData.items.length > 0
        ? categoryData.items
            .map((item) => {
              const category = String(item.category || "").trim();
              const products = String(item.products || "").trim();
              if (!category) return null;
              return {
                category,
                products: products || category,
                query: String(
                  item.query || (products ? `${category}: ${products}` : category)
                ).trim(),
              };
            })
            .filter((x): x is FrontCategoryItem => x !== null)
        : parseCategoryTags(categoryData.tags || []);

    let nextOrder = typeof categoryData.order === "number" ? categoryData.order : 0;
    if (!categoryData._id && nextOrder <= 0) {
      const existing = await db.orm.public.Category.all();
      const maxOrder = existing.reduce((max, row) => Math.max(max, row.order || 0), 0);
      nextOrder = maxOrder + 1;
    }

    const payload = {
      name: categoryData.name.trim(),
      slug: categoryData.slug
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/(^-|-$)+/g, "") || `category-${Date.now()}`,
      icon: categoryData.icon || "faTags",
      count: categoryData.accentColor || "indigo",
      tags: normalizedItems,
      isFeatured: categoryData.isFeatured !== false,
      order: nextOrder,
    };

    if (categoryData._id) {
      await db.orm.public.Category.where({ id: categoryData._id }).update(payload);
    } else {
      await db.orm.public.Category.upsert({
        conflictOn: { slug: payload.slug },
        create: payload,
        update: payload,
      });
    }

    revalidatePath("/admin/categories");
    revalidatePath("/");
    revalidatePath("/chat");
    return { success: true };
  } catch (err: any) {
    console.error("saveAdminCategoryAction error:", err);
    return { success: false, error: err.message };
  }
}

export async function reorderAdminCategoryAction(categoryId: string, direction: "up" | "down") {
  try {
    const auth = await verifyAdminSession();
    if (!auth.isAdmin) {
      return { success: false, error: "Admin authorization required" };
    }

    const rows = await db.orm.public.Category.orderBy((c) => c.order.asc()).all();
    const idx = rows.findIndex((r) => r.id === categoryId);
    if (idx < 0) return { success: false, error: "Category not found" };

    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= rows.length) {
      return { success: true };
    }

    const reordered = [...rows];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    for (let i = 0; i < reordered.length; i++) {
      await db.orm.public.Category.where({ id: reordered[i].id }).update({ order: i + 1 });
    }

    revalidatePath("/admin/categories");
    revalidatePath("/");
    revalidatePath("/chat");
    return { success: true };
  } catch (err: any) {
    console.error("reorderAdminCategoryAction error:", err);
    return { success: false, error: err.message };
  }
}

export async function restoreDefaultConstructionCategoriesAction() {
  try {
    const auth = await verifyAdminSession();
    if (!auth.isAdmin) {
      return { success: false, error: "Admin authorization required" };
    }

    for (const cat of DEFAULT_CONSTRUCTION_CATEGORIES) {
      await db.orm.public.Category.upsert({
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
      });
    }

    revalidatePath("/admin/categories");
    revalidatePath("/");
    revalidatePath("/chat");
    return { success: true };
  } catch (err: any) {
    console.error("restoreDefaultConstructionCategoriesAction error:", err);
    return { success: false, error: err.message };
  }
}

export async function deleteAdminCategoryAction(categoryId: string) {
  try {
    const auth = await verifyAdminSession();
    if (!auth.isAdmin) {
      return { success: false, error: "Admin authorization required" };
    }

    await db.orm.public.Category.where({ id: categoryId }).deleteAll();

    revalidatePath("/admin/categories");
    revalidatePath("/");
    revalidatePath("/chat");
    return { success: true };
  } catch (err: any) {
    console.error("deleteAdminCategoryAction error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * 8. Database Telemetry & System Diagnostics
 */
export async function getAdminSystemStatusAction() {
  const startTime = Date.now();
  try {
    await db.query(db.raw.sql`SELECT 1 AS ok`.returnsRow({ ok: "pg/int4@1" }).build());
    const pingMs = Date.now() - startTime;

    const counters: Array<{ name: string; type: string; count: () => Promise<number> }> = [
      { name: "users", type: "System Table", count: async () => (await db.orm.public.User.aggregate((a) => ({ c: a.count() }))).c },
      { name: "sellers", type: "System Table", count: async () => (await db.orm.public.Seller.aggregate((a) => ({ c: a.count() }))).c },
      { name: "portfolios", type: "System Table", count: async () => (await db.orm.public.Portfolio.aggregate((a) => ({ c: a.count() }))).c },
      { name: "products", type: "Tenant Catalog", count: async () => (await db.orm.public.Product.aggregate((a) => ({ c: a.count() }))).c },
      { name: "categories", type: "System Table", count: async () => (await db.orm.public.Category.aggregate((a) => ({ c: a.count() }))).c },
      { name: "inquiries", type: "System Table", count: async () => (await db.orm.public.Inquiry.aggregate((a) => ({ c: a.count() }))).c },
      { name: "orders", type: "System Table", count: async () => (await db.orm.public.Order.aggregate((a) => ({ c: a.count() }))).c },
      { name: "chat_sessions", type: "System Table", count: async () => (await db.orm.public.ChatSession.aggregate((a) => ({ c: a.count() }))).c },
      { name: "chat_messages", type: "System Table", count: async () => (await db.orm.public.ChatMessage.aggregate((a) => ({ c: a.count() }))).c },
      { name: "visitor_events", type: "System Table", count: async () => (await db.orm.public.VisitorEvent.aggregate((a) => ({ c: a.count() }))).c },
      { name: "searches", type: "System Table", count: async () => (await db.orm.public.Search.aggregate((a) => ({ c: a.count() }))).c },
      { name: "search_logs", type: "System Table", count: async () => (await db.orm.public.SearchLog.aggregate((a) => ({ c: a.count() }))).c },
      { name: "otps", type: "System Table", count: async () => (await db.orm.public.Otp.aggregate((a) => ({ c: a.count() }))).c },
      { name: "platform_settings", type: "System Table", count: async () => (await db.orm.public.PlatformSetting.aggregate((a) => ({ c: a.count() }))).c },
    ];

    const collectionsWithStats = await Promise.all(
      counters.map(async (c) => ({
        name: c.name,
        type: c.type,
        documentCount: await c.count().catch(() => 0),
      }))
    );

    collectionsWithStats.sort((a, b) => b.documentCount - a.documentCount);
    const totalDocs = collectionsWithStats.reduce((acc, c) => acc + c.documentCount, 0);

    return {
      success: true,
      status: "HEALTHY",
      databaseName: "prisma-postgres",
      pingMs,
      pingResult: { ok: 1 },
      totalCollections: collectionsWithStats.length,
      totalDocuments: totalDocs,
      collections: collectionsWithStats,
      timestamp: new Date().toISOString(),
    };
  } catch (err: any) {
    console.error("getAdminSystemStatusAction error:", err);
    return {
      success: false,
      status: "DEGRADED",
      error: err.message,
      pingMs: Date.now() - startTime,
      totalCollections: 0,
      totalDocuments: 0,
      collections: [],
    };
  }
}

/**
 * 9. Platform Global Settings
 */
export interface PlatformSettings {
  marketplaceName: string;
  tagline: string;
  supportEmail: string;
  supportPhone: string;
  maintenanceMode: boolean;
  announcementBanner: {
    enabled: boolean;
    text: string;
    type: "info" | "warning" | "success";
  };
  geminiModel: string;
  razorpayMode: "test" | "live";
  autoVerifySellers: boolean;
}

const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  marketplaceName: "TrueDeal Marketplace",
  tagline: "Direct Verified Merchant Network & AI Discovery",
  supportEmail: "support@truedeal.in",
  supportPhone: "+91-9820012345",
  maintenanceMode: false,
  announcementBanner: {
    enabled: false,
    text: "Welcome to TrueDeal 2.0! Instant Verified Catalog Discovery.",
    type: "info",
  },
  geminiModel: "gemini-2.0-flash",
  razorpayMode: "test",
  autoVerifySellers: false,
};

export async function getAdminPlatformSettings(): Promise<{ success: boolean; settings: PlatformSettings }> {
  try {
    const doc = await db.orm.public.PlatformSetting.where({ key: "global_config" }).first();

    if (!doc) {
      return { success: true, settings: DEFAULT_PLATFORM_SETTINGS };
    }

    return {
      success: true,
      settings: {
        marketplaceName: doc.marketplaceName || DEFAULT_PLATFORM_SETTINGS.marketplaceName,
        tagline: doc.tagline || DEFAULT_PLATFORM_SETTINGS.tagline,
        supportEmail: doc.supportEmail || DEFAULT_PLATFORM_SETTINGS.supportEmail,
        supportPhone: doc.supportPhone || DEFAULT_PLATFORM_SETTINGS.supportPhone,
        maintenanceMode: Boolean(doc.maintenanceMode),
        announcementBanner:
          (doc.announcementBanner as PlatformSettings["announcementBanner"]) ||
          DEFAULT_PLATFORM_SETTINGS.announcementBanner,
        geminiModel: doc.geminiModel || DEFAULT_PLATFORM_SETTINGS.geminiModel,
        razorpayMode:
          (doc.razorpayMode as PlatformSettings["razorpayMode"]) ||
          DEFAULT_PLATFORM_SETTINGS.razorpayMode,
        autoVerifySellers: Boolean(doc.autoVerifySellers),
      },
    };
  } catch (err: any) {
    console.error("getAdminPlatformSettings error:", err);
    return { success: true, settings: DEFAULT_PLATFORM_SETTINGS };
  }
}

export async function updateAdminPlatformSettings(settings: Partial<PlatformSettings>) {
  try {
    await db.orm.public.PlatformSetting.upsert({
      conflictOn: { key: "global_config" },
      create: {
        key: "global_config",
        ...settings,
      },
      update: {
        ...settings,
        updatedAt: new Date(),
      },
    });

    revalidatePath("/admin/settings");
    revalidatePath("/");
    return { success: true };
  } catch (err: any) {
    console.error("updateAdminPlatformSettings error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * 10. Admin Maintenance Operations (Seed, Purge, Sync)
 */
export async function runAdminMaintenanceAction(actionType: "sync_sellers" | "clean_empty_otps") {
  try {
    if (actionType === "sync_sellers") {
      const sellers = await db.orm.public.Seller.all();
      let updatedCount = 0;

      for (const s of sellers) {
        const expectedCol = getSellerProductCollectionName(s.slug);
        if (s.collectionName !== expectedCol) {
          await db.orm.public.Seller.where({ id: s.id }).update({
            collectionName: expectedCol,
            updatedAt: new Date(),
          });
          updatedCount++;
        }
      }

      revalidatePath("/admin/sellers");
      return { success: true, message: `Synchronized ${updatedCount} seller partitions successfully.` };
    }

    if (actionType === "clean_empty_otps") {
      const now = new Date();
      const deletedCount = await db.orm.public.Otp.where((o) => o.expiresAt.lt(now)).deleteAndCount();
      return { success: true, message: `Cleaned ${deletedCount} expired OTP records.` };
    }

    return { success: true, message: "Action executed successfully." };
  } catch (err: any) {
    console.error("runAdminMaintenanceAction error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * 11. Visitor Analytics & Traffic Telemetry
 */
export async function getAdminVisitorAnalyticsAction(
  timeRange: "today" | "7d" | "30d" | "90d" = "7d"
) {
  return await getRealVisitorAnalytics(timeRange);
}
