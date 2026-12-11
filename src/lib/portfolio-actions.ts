"use server";

import { db } from "@/prisma/db";
import { and, or } from "@prisma/orm-postgres/orm-client";
import { cleanSellerSlug, generateUrlSlug, getSellerProductCollectionName } from "./slug-utils";
import { revalidatePath } from "next/cache";
import { getCurrentUserSession, resolveAuthenticatedSellerScope } from "./auth-actions";
import { cookies } from "next/headers";
import { runPythonImageEnhancer } from "./python-image-enhancer";
import { isHttpsRequest } from "./cookie-utils";

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface PortfolioReview {
  id: string;
  author: string;
  role?: string;
  rating: number;
  date: string;
  comment: string;
  verified: boolean;
  avatar?: string;
}

export interface PortfolioSpeciality {
  id: string;
  title: string;
  description: string;
  iconName?: string;
  tag?: string;
}

export interface PortfolioGalleryItem {
  id: string;
  url: string;
  caption: string;
  category?: string;
}

export interface PortfolioFAQ {
  id: string;
  question: string;
  answer: string;
}

export interface WorkingDay {
  day: string;
  open: string;
  close: string;
  isClosed: boolean;
}

export interface PortfolioData {
  _id?: string;
  slug: string;
  isPublished: boolean;
  
  // Basic & Branding
  companyName: string;
  tagline: string;
  about: string;
  mission?: string;
  logo: string;
  bannerImage: string;
  businessType: string;
  yearEstablished: string;
  teamSize: string;
  gstin?: string;
  
  // Location & Working Hours
  address: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  landmark?: string;
  mapEmbedUrl?: string;
  workingHours: WorkingDay[];
  
  // Contact & Social
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  socialLinks: {
    linkedin?: string;
    twitter?: string;
    instagram?: string;
    facebook?: string;
    youtube?: string;
  };
  
  // Specialities & Trust
  specialities: PortfolioSpeciality[];
  certifications: string[];
  achievements: {
    stat: string;
    label: string;
  }[];
  
  // Reviews & Ratings
  rating: number;
  totalReviews: number;
  reviews: PortfolioReview[];
  
  // Gallery & FAQs
  gallery: PortfolioGalleryItem[];
  faqs: PortfolioFAQ[];
  
  // Products
  featuredProductIds?: string[];
  
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

const DEFAULT_PORTFOLIO: PortfolioData = {
  slug: "",
  isPublished: true,
  companyName: "Verified Storefront",
  tagline: "",
  about: "",
  mission: "",
  logo: "",
  bannerImage: "",
  businessType: "",
  yearEstablished: "",
  teamSize: "",
  gstin: "",
  
  address: "",
  city: "",
  state: "",
  pincode: "",
  country: "India",
  workingHours: [],
  
  phone: "",
  whatsapp: "",
  email: "",
  website: "",
  socialLinks: {},
  
  specialities: [],
  certifications: [],
  achievements: [],
  
  rating: 5.0,
  totalReviews: 0,
  reviews: [],
  gallery: [],
  faqs: []
};

function pickPortfolioFields(data: Record<string, any>) {
  const out: Record<string, any> = {};
  const allowed = [
    "userId",
    "legacyUserId",
    "slug",
    "isPublished",
    "companyName",
    "tagline",
    "about",
    "logo",
    "bannerImage",
    "businessType",
    "yearEstablished",
    "teamSize",
    "gstin",
    "address",
    "city",
    "state",
    "pincode",
    "country",
    "workingHours",
    "phone",
    "whatsapp",
    "email",
    "website",
    "socialLinks",
    "specialities",
    "certifications",
    "achievements",
    "rating",
    "totalReviews",
    "reviews",
    "gallery",
    "faqs",
  ];
  for (const key of allowed) {
    if (data[key] !== undefined) out[key] = data[key];
  }
  return out;
}

/**
 * Fetch portfolio for the seller dashboard editor from Prisma Postgres
 */
export async function getSellerPortfolio(): Promise<{ success: boolean; portfolio: PortfolioData; error?: string }> {
  try {
    const scope = await resolveAuthenticatedSellerScope();
    if (!scope.authorized || !scope.slug || !scope.user) {
      return { success: false, portfolio: DEFAULT_PORTFOLIO, error: "Unauthorized" };
    }
    const session = scope.user;
    const slug = scope.slug;

    let portfolioDoc: any = await db.orm.public.Portfolio.where((p) =>
      session.userId ? or(p.slug.eq(slug), p.userId.eq(session.userId)) : p.slug.eq(slug)
    ).first();

    if (!portfolioDoc) {
      const sellerSlugs = Array.from(
        new Set([slug, cleanSellerSlug(slug), generateUrlSlug(slug)].filter(Boolean))
      );
      const sellerDoc = await db.orm.public.Seller.where((s) => s.slug.in(sellerSlugs)).first();
      const storeName =
        sellerDoc?.storeName || session?.storeName || session?.name || "Verified Storefront";

      portfolioDoc = await db.orm.public.Portfolio.create({
        slug,
        isPublished: true,
        companyName: storeName,
        tagline: sellerDoc?.businessType ? `Verified ${sellerDoc.businessType}` : "",
        about: sellerDoc?.description || "",
        businessType: sellerDoc?.businessType || "Verified Business",
        city: sellerDoc?.city || "",
        address: "",
        email: sellerDoc?.email || session?.email || "",
        phone: sellerDoc?.phone || "",
        whatsapp: sellerDoc?.phone || "",
        website: sellerDoc?.website || "",
        workingHours: [],
        socialLinks: {},
        specialities: [],
        certifications: [],
        achievements: [],
        rating: 5.0,
        totalReviews: 0,
        reviews: [],
        gallery: [],
        faqs: [],
      });
    }

    const plainDoc = portfolioDoc ? JSON.parse(JSON.stringify(portfolioDoc)) : null;

    const portfolio: PortfolioData = plainDoc
      ? {
          ...DEFAULT_PORTFOLIO,
          ...plainDoc,
          _id: plainDoc.id || plainDoc._id || "",
        }
      : DEFAULT_PORTFOLIO;

    return { success: true, portfolio };
  } catch (error: any) {
    console.error("Error retrieving seller portfolio:", error);
    return { success: true, portfolio: DEFAULT_PORTFOLIO };
  }
}

/**
 * Save / Update portfolio from seller dashboard editor into Prisma Postgres
 */
export async function saveSellerPortfolio(
  data: Partial<PortfolioData>
): Promise<{ success: boolean; slug?: string; error?: string }> {
  try {
    const scope = await resolveAuthenticatedSellerScope(data.slug);
    if (!scope.authorized || !scope.user) {
      return { success: false, error: "Unauthorized: Please sign in as a seller." };
    }
    const session = scope.user;
    const rawSlug = (scope.isAdmin ? data.slug : null) || scope.slug || data.companyName || "company-portfolio";
    const newSlug =
      rawSlug
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, "")
        .replace(/[\s_-]+/g, "-")
        .replace(/^-+|-+$/g, "") || "company-portfolio";

    const cleanFields = pickPortfolioFields({
      ...data,
      slug: newSlug,
    });

    await db.orm.public.Portfolio.upsert({
      conflictOn: { slug: newSlug },
      create: {
        ...cleanFields,
        slug: newSlug,
        companyName: cleanFields.companyName || "Verified Storefront",
      } as any,
      update: {
        ...cleanFields,
        updatedAt: new Date(),
      } as any,
    });

    await db.orm.public.Seller.upsert({
      conflictOn: { slug: newSlug },
      create: {
        slug: newSlug,
        storeName: data.companyName || newSlug,
        description: data.about ?? null,
        phone: data.phone ?? null,
        website: data.website ?? null,
        city: data.city ?? null,
        collectionName: getSellerProductCollectionName(newSlug),
      },
      update: {
        ...(data.companyName ? { storeName: data.companyName } : {}),
        ...(data.about !== undefined ? { description: data.about } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.website !== undefined ? { website: data.website } : {}),
        ...(data.city !== undefined ? { city: data.city } : {}),
        collectionName: getSellerProductCollectionName(newSlug),
        updatedAt: new Date(),
      },
    });

    if (session) {
      try {
        const cookieStore = await cookies();
        cookieStore.set("truedeal_session", JSON.stringify({
          ...session,
          slug: newSlug,
          storeName: data.companyName || session.storeName
        }), {
          httpOnly: true,
          secure: await isHttpsRequest(),
          sameSite: "lax",
          maxAge: 60 * 60 * 24 * 30,
          path: "/"
        });
      } catch {}
    }
    
    revalidatePath("/dashboard/portfolio");
    revalidatePath("/dashboard/business");
    revalidatePath("/dashboard");
    revalidatePath(`/portfolio/${newSlug}`);
    revalidatePath(`/p/${newSlug}`);
    
    return { success: true, slug: newSlug };
  } catch (error: any) {
    console.error("Error saving seller portfolio:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Get public portfolio and all active products for a specific company slug
 * Products are loaded directly from the seller's dedicated collection ("products_<cleanSlug>")
 */
export async function getPublicPortfolio(slug: string): Promise<{
  success: boolean;
  portfolio: PortfolioData | null;
  products: any[];
}> {
  try {
    const cleanSlug = (slug || "").toLowerCase().trim();
    if (!cleanSlug) {
      return { success: false, portfolio: null, products: [] };
    }

    // 1. Fetch portfolio from Prisma Postgres (exact slug variants first, ilike fallback last)
    const cleanUrlSlug = generateUrlSlug(cleanSlug);
    const cleanDbSlug = cleanSellerSlug(cleanSlug);
    const exactCandidates = Array.from(
      new Set([cleanSlug, cleanUrlSlug, cleanDbSlug].filter(Boolean))
    );

    let portfolioDoc: any =
      (await db.orm.public.Portfolio.where((p) => p.slug.in(exactCandidates)).first()) ||
      (await db.orm.public.Portfolio.where((p) => p.slug.ilike(`%${cleanSlug}%`)).first());

    if (!portfolioDoc) {
      const sellerDoc =
        (await db.orm.public.Seller.where((s) => s.slug.in(exactCandidates)).first()) ||
        (await db.orm.public.Seller.where((s) => s.slug.ilike(`%${cleanSlug}%`)).first());
      if (sellerDoc) {
        portfolioDoc = {
          ...DEFAULT_PORTFOLIO,
          slug: sellerDoc.slug,
          companyName: sellerDoc.storeName,
          about: sellerDoc.description || "",
          phone: sellerDoc.phone || "",
          email: sellerDoc.email || "",
          website: sellerDoc.website || "",
          city: sellerDoc.city || "",
          businessType: sellerDoc.businessType || "",
        };
      }
    }

    if (!portfolioDoc) {
      return { success: false, portfolio: null, products: [] };
    }

    const plainPortfolio = JSON.parse(JSON.stringify(portfolioDoc));
    const portfolio: PortfolioData = {
      ...DEFAULT_PORTFOLIO,
      ...plainPortfolio,
      _id: plainPortfolio.id || plainPortfolio._id || "",
    };

    // 2. Fetch products strictly for this seller
    const normalizedSlug = cleanSellerSlug(cleanSlug);
    const rawProducts = await db.orm.public.Product.where((p) =>
      and(
        p.isActive.eq(true),
        or(
          p.sellerSlug.eq(normalizedSlug),
          p.sellerSlug.eq(cleanSlug),
          p.portfolioSlug.eq(cleanSlug)
        )
      )
    )
      .orderBy((p) => p.updatedAt.desc())
      .limit(100)
      .all();

    const products = rawProducts.map((p: any) => ({
      id: p.id,
      title: p.title || p.name || "Untitled Product",
      description: p.description || p.shortDesc || "",
      price: p.price,
      originalPrice: p.originalPrice,
      brand: p.brand || portfolio.companyName,
      category: p.category || "Database Listing",
      inventory: p.inventory,
      image:
        p.images?.find((img: any) => img.isPrimary)?.url ||
        p.images?.[0]?.url ||
        p.primaryImage ||
        p.image ||
        "https://images.unsplash.com/photo-1557821552-17105176677c?w=500&q=80",
      badgeType: p.badgeType || "website",
      aiVisibility: p.aiVisibility || 90,
      sourceUrl: p.sourceUrl || p.buyUrl || p.productUrl || "",
      buyUrl: p.buyUrl || p.sourceUrl || p.productUrl || "",
      productUrl: p.productUrl || p.buyUrl || p.sourceUrl || "",
    }));

    return {
      success: true,
      portfolio,
      products
    };
  } catch (error: any) {
    console.error("Error retrieving public portfolio from database:", error.message);
    return {
      success: false,
      portfolio: null,
      products: []
    };
  }
}

/**
 * Handle buyer RFQ / inquiry form submissions into inquiries collection
 */
export async function submitPortfolioInquiry(data: {
  sellerSlug: string;
  name: string;
  email: string;
  phone: string;
  subject?: string;
  message: string;
  productTitle?: string;
}) {
  try {
    await db.orm.public.Inquiry.create({
      sellerSlug: data.sellerSlug,
      name: data.name,
      email: data.email || null,
      phone: data.phone || null,
      productTitle: data.productTitle || null,
      message: data.subject ? `${data.subject}: ${data.message}` : data.message,
      status: "NEW",
      source: "portfolio",
    });

    return { success: true };
  } catch (error: any) {
    console.error("Error submitting portfolio inquiry:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Import and synchronize full scraped company data into Prisma Postgres
 */
export async function importScrapedPortfolioAction(companyData: any) {
  try {
    const session = await getCurrentUserSession();
    const slug = session?.slug || companyData.slug || "company-portfolio";

    // Format reviews
    const scrapedReviews: PortfolioReview[] = (companyData.reviews || []).map((r: any, idx: number) => ({
      id: `rev-${Date.now()}-${idx}`,
      author: r.author || "Verified Buyer",
      role: r.role || "Verified Client",
      rating: typeof r.rating === "number" && r.rating > 0 ? r.rating : 5,
      date: r.date || "Recent",
      comment: r.comment || "Great service and verified experience.",
      verified: r.verified !== undefined ? Boolean(r.verified) : true,
      avatar: r.avatar || `https://images.unsplash.com/photo-${1535713875002 + (idx % 10)}?w=120&q=80`
    }));

    let avgRating = 4.9;
    if (scrapedReviews.length > 0) {
      const sum = scrapedReviews.reduce((acc, curr) => acc + (curr.rating || 5), 0);
      avgRating = Number((sum / scrapedReviews.length).toFixed(1));
    }

    // Gather and enhance portfolio gallery, logo and banner with Python AI
    const galleryItems = (companyData.gallery || []).filter((g: any) => Boolean(g && g.url));
    const mediaUrlsToEnhance: string[] = galleryItems.map((g: any) => g.url);
    if (companyData.logo && typeof companyData.logo === "string") mediaUrlsToEnhance.push(companyData.logo);
    if (companyData.bannerImage && typeof companyData.bannerImage === "string") mediaUrlsToEnhance.push(companyData.bannerImage);

    const enhancedMediaMap = new Map<string, string>();
    try {
      if (mediaUrlsToEnhance.length > 0) {
        const enhResults = await runPythonImageEnhancer(mediaUrlsToEnhance);
        for (const r of enhResults) {
          if (r && r.enhancedUrl) enhancedMediaMap.set(r.originalUrl, r.enhancedUrl);
        }
      }
    } catch (e) {
      console.warn("[Portfolio Actions] Python media enhancement fallback:", e);
    }

    // Format gallery
    const scrapedGallery: PortfolioGalleryItem[] = galleryItems.map((g: any, idx: number) => ({
      id: `gal-${Date.now()}-${idx}`,
      url: enhancedMediaMap.get(g.url) || g.url,
      caption: g.caption || `${companyData.name || "Showcase"} Photo ${idx + 1}`,
      category: g.category || "Showcase"
    }));

    // Format FAQs
    const scrapedFaqs: PortfolioFAQ[] = (companyData.faqs || [])
      .filter((f: any) => Boolean(f && f.question && f.answer))
      .map((f: any, idx: number) => ({
        id: `faq-${Date.now()}-${idx}`,
        question: f.question,
        answer: f.answer
      }));

    // Format Specialities
    const scrapedSpecialities: PortfolioSpeciality[] = (companyData.specialities || []).map((s: any, idx: number) => ({
      id: `spec-${Date.now()}-${idx}`,
      title: s.title,
      description: s.description,
      tag: s.tag || "Signature Service",
      iconName: "Sparkles"
    }));

    // Build update object
    const updatePayload: any = {
      isPublished: true,
      slug,
      updatedAt: new Date()
    };

    if (companyData.name) updatePayload.companyName = companyData.name;
    if (companyData.tagline) updatePayload.tagline = companyData.tagline;
    if (companyData.about) updatePayload.about = companyData.about;
    if (companyData.mission) updatePayload.mission = companyData.mission;
    if (companyData.logo) updatePayload.logo = enhancedMediaMap.get(companyData.logo) || companyData.logo;
    if (companyData.bannerImage) updatePayload.bannerImage = enhancedMediaMap.get(companyData.bannerImage) || companyData.bannerImage;
    if (companyData.businessType) updatePayload.businessType = companyData.businessType;
    if (companyData.yearEstablished) updatePayload.yearEstablished = companyData.yearEstablished;
    if (companyData.teamSize) updatePayload.teamSize = companyData.teamSize;
    if (companyData.gstin) updatePayload.gstin = companyData.gstin;

    if (companyData.address) updatePayload.address = companyData.address;
    if (companyData.city) updatePayload.city = companyData.city;
    if (companyData.state) updatePayload.state = companyData.state;
    if (companyData.pincode) updatePayload.pincode = companyData.pincode;
    if (companyData.landmark) updatePayload.landmark = companyData.landmark;
    if (companyData.mapEmbedUrl) updatePayload.mapEmbedUrl = companyData.mapEmbedUrl;
    if (companyData.workingHours) updatePayload.workingHours = companyData.workingHours;

    if (companyData.phone) updatePayload.phone = companyData.phone;
    if (companyData.whatsapp) updatePayload.whatsapp = companyData.whatsapp;
    if (companyData.email) updatePayload.email = companyData.email;
    if (companyData.website) updatePayload.website = companyData.website;
    if (companyData.socialLinks) updatePayload.socialLinks = companyData.socialLinks;

    if (scrapedSpecialities.length > 0) updatePayload.specialities = scrapedSpecialities;
    if (companyData.certifications && companyData.certifications.length > 0) {
      updatePayload.certifications = companyData.certifications;
    }

    if (scrapedReviews.length > 0) {
      updatePayload.reviews = scrapedReviews;
      updatePayload.totalReviews = scrapedReviews.length;
      updatePayload.rating = avgRating;
    }

    if (scrapedGallery.length > 0) {
      updatePayload.gallery = scrapedGallery;
    }

    if (scrapedFaqs.length > 0) {
      updatePayload.faqs = scrapedFaqs;
    }

    const cleanUpdate = pickPortfolioFields(updatePayload);
    await db.orm.public.Portfolio.upsert({
      conflictOn: { slug },
      create: {
        ...cleanUpdate,
        slug,
        isPublished: true,
        companyName: cleanUpdate.companyName || slug,
      } as any,
      update: cleanUpdate as any,
    });

    await db.orm.public.Seller.upsert({
      conflictOn: { slug },
      create: {
        slug,
        storeName: companyData.name || slug,
        description: companyData.about ?? null,
        website: companyData.website ?? null,
        phone: companyData.phone ?? null,
        city: companyData.city ?? null,
        collectionName: getSellerProductCollectionName(slug),
      },
      update: {
        ...(companyData.name ? { storeName: companyData.name } : {}),
        ...(companyData.about ? { description: companyData.about } : {}),
        ...(companyData.website ? { website: companyData.website } : {}),
        ...(companyData.phone ? { phone: companyData.phone } : {}),
        ...(companyData.city ? { city: companyData.city } : {}),
        collectionName: getSellerProductCollectionName(slug),
        updatedAt: new Date(),
      },
    });

    // Update active session cookie
    if (session) {
      try {
        const cookieStore = await cookies();
        const updatedSession = {
          ...session,
          slug,
          storeName: companyData.name || session.storeName
        };
        cookieStore.set("truedeal_session", JSON.stringify(updatedSession), {
          httpOnly: true,
          secure: await isHttpsRequest(),
          sameSite: "lax",
          maxAge: 60 * 60 * 24 * 30,
          path: "/"
        });
      } catch {}
    }

    revalidatePath("/dashboard/portfolio");
    revalidatePath("/dashboard/business");
    revalidatePath("/dashboard");
    revalidatePath(`/portfolio/${slug}`);
    revalidatePath(`/p/${slug}`);
    revalidatePath("/connect");

    return {
      success: true,
      slug,
      message: `Successfully imported portfolio: ${scrapedReviews.length} reviews, ${scrapedGallery.length} photos, and ${scrapedFaqs.length} FAQs synced into your portfolio!`,
      counts: {
        reviews: scrapedReviews.length,
        gallery: scrapedGallery.length,
        faqs: scrapedFaqs.length
      }
    };
  } catch (error: any) {
    console.error("Error importing scraped portfolio:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Import ONLY Scraped Reviews into Portfolio
 */
export async function importScrapedReviewsAction(reviews: Array<any>) {
  try {
    const scope = await resolveAuthenticatedSellerScope();
    if (!scope.authorized || !scope.slug || !scope.user) {
      return { success: false, error: "Unauthorized" };
    }
    const session = scope.user;
    const slug = scope.slug;

    const formattedReviews: PortfolioReview[] = (reviews || []).map((r, idx) => ({
      id: `rev-${Date.now()}-${idx}`,
      author: r.author || "Verified Buyer",
      role: r.role || "Verified Client",
      rating: typeof r.rating === "number" && r.rating > 0 ? r.rating : 5,
      date: r.date || "Recent",
      comment: r.comment || "Great service.",
      verified: r.verified !== undefined ? Boolean(r.verified) : true,
      avatar: r.avatar || `https://images.unsplash.com/photo-${1535713875002 + (idx % 10)}?w=120&q=80`,
    }));

    let avgRating = 4.9;
    if (formattedReviews.length > 0) {
      const sum = formattedReviews.reduce((acc, curr) => acc + (curr.rating || 5), 0);
      avgRating = Number((sum / formattedReviews.length).toFixed(1));
    }

    await db.orm.public.Portfolio.upsert({
      conflictOn: { slug },
      create: {
        slug,
        companyName: session?.storeName || slug,
        reviews: formattedReviews as any,
        totalReviews: formattedReviews.length,
        rating: avgRating,
      },
      update: {
        reviews: formattedReviews as any,
        totalReviews: formattedReviews.length,
        rating: avgRating,
        updatedAt: new Date(),
      },
    });

    revalidatePath("/dashboard/portfolio");
    revalidatePath("/dashboard");
    revalidatePath("/connect");

    return {
      success: true,
      count: formattedReviews.length,
      message: `Successfully imported ${formattedReviews.length} customer reviews into your portfolio!`,
    };
  } catch (error: any) {
    console.error("Error importing reviews:", error);
    return { success: false, error: error.message };
  }
}

async function resolveTargetPortfolioForSession() {
  const session = await getCurrentUserSession();
  if (!session) return null;
  if (session.userId) {
    const byUser = await db.orm.public.Portfolio.where({ userId: session.userId }).first();
    if (byUser) return { session, portfolio: byUser };
  }
  if (session.slug) {
    const bySlug = await db.orm.public.Portfolio.where({ slug: session.slug }).first();
    if (bySlug) return { session, portfolio: bySlug };
  }
  return { session, portfolio: null };
}

/**
 * Import ONLY Scraped Gallery Photos into Portfolio
 */
export async function importScrapedGalleryAction(gallery: Array<any>) {
  try {
    const resolved = await resolveTargetPortfolioForSession();
    if (!resolved) return { success: false, error: "Unauthorized" };

    const formattedGallery: PortfolioGalleryItem[] = (gallery || [])
      .filter((g) => Boolean(g && g.url))
      .map((g, idx) => ({
        id: `gal-${Date.now()}-${idx}`,
        url: g.url,
        caption: g.caption || `Showcase Photo ${idx + 1}`,
        category: g.category || "Showcase",
      }));

    if (resolved.portfolio) {
      await db.orm.public.Portfolio.where({ id: resolved.portfolio.id }).update({
        gallery: formattedGallery as any,
        updatedAt: new Date(),
      });
    } else {
      const slug = resolved.session.slug;
      if (!slug) return { success: false, error: "No seller slug associated with this account" };
      await db.orm.public.Portfolio.upsert({
        conflictOn: { slug },
        create: {
          slug,
          userId: resolved.session.userId || null,
          companyName: resolved.session.storeName || slug,
          gallery: formattedGallery as any,
        },
        update: { gallery: formattedGallery as any, updatedAt: new Date() },
      });
    }

    revalidatePath("/dashboard/portfolio");
    revalidatePath("/dashboard");
    revalidatePath("/connect");

    return {
      success: true,
      count: formattedGallery.length,
      message: `Successfully imported ${formattedGallery.length} showcase photos into your portfolio gallery!`,
    };
  } catch (error: any) {
    console.error("Error importing gallery:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Import ONLY Scraped FAQs into Portfolio
 */
export async function importScrapedFaqsAction(faqs: Array<any>) {
  try {
    const resolved = await resolveTargetPortfolioForSession();
    if (!resolved) return { success: false, error: "Unauthorized" };

    const formattedFaqs: PortfolioFAQ[] = (faqs || [])
      .filter((f) => Boolean(f && f.question && f.answer))
      .map((f, idx) => ({
        id: `faq-${Date.now()}-${idx}`,
        question: f.question,
        answer: f.answer,
      }));

    if (resolved.portfolio) {
      await db.orm.public.Portfolio.where({ id: resolved.portfolio.id }).update({
        faqs: formattedFaqs as any,
        updatedAt: new Date(),
      });
    } else {
      const slug = resolved.session.slug;
      if (!slug) return { success: false, error: "No seller slug associated with this account" };
      await db.orm.public.Portfolio.upsert({
        conflictOn: { slug },
        create: {
          slug,
          userId: resolved.session.userId || null,
          companyName: resolved.session.storeName || slug,
          faqs: formattedFaqs as any,
        },
        update: { faqs: formattedFaqs as any, updatedAt: new Date() },
      });
    }

    revalidatePath("/dashboard/portfolio");
    revalidatePath("/dashboard");
    revalidatePath("/connect");

    return {
      success: true,
      count: formattedFaqs.length,
      message: `Successfully imported ${formattedFaqs.length} FAQs into your portfolio!`,
    };
  } catch (error: any) {
    console.error("Error importing FAQs:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Import ONLY Scraped Company Profile Info into Portfolio
 */
export async function importScrapedCompanyProfileAction(companyData: any) {
  try {
    const resolved = await resolveTargetPortfolioForSession();
    if (!resolved) return { success: false, error: "Unauthorized" };

    const updatePayload = pickPortfolioFields({
      companyName: companyData.name,
      tagline: companyData.tagline,
      about: companyData.about,
      logo: companyData.logo,
      bannerImage: companyData.bannerImage,
      businessType: companyData.businessType,
      yearEstablished: companyData.yearEstablished,
      teamSize: companyData.teamSize,
      gstin: companyData.gstin,
      address: companyData.address,
      city: companyData.city,
      phone: companyData.phone,
      whatsapp: companyData.whatsapp,
    });

    if (resolved.portfolio) {
      await db.orm.public.Portfolio.where({ id: resolved.portfolio.id }).update({
        ...updatePayload,
        updatedAt: new Date(),
      } as any);
    } else {
      const slug = resolved.session.slug;
      if (!slug) return { success: false, error: "No seller slug associated with this account" };
      await db.orm.public.Portfolio.upsert({
        conflictOn: { slug },
        create: {
          slug,
          userId: resolved.session.userId || null,
          companyName: updatePayload.companyName || resolved.session.storeName || slug,
          ...updatePayload,
        } as any,
        update: { ...updatePayload, updatedAt: new Date() } as any,
      });
    }

    revalidatePath("/dashboard/portfolio");
    revalidatePath("/dashboard/business");
    revalidatePath("/dashboard");
    revalidatePath("/connect");

    return {
      success: true,
      message: `Successfully imported company profile info into your portfolio!`,
    };
  } catch (error: any) {
    console.error("Error importing company profile:", error);
    return { success: false, error: error.message };
  }
}
