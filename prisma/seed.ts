/**
 * TrueDeal Prisma 8 Postgres Seed / Push Script
 * Reads the full MongoDB dump from `prisma/mongodb-backup.json`
 * and pushes all records idempotently into Prisma Postgres.
 *
 * Usage:
 *   DATABASE_URL="postgresql://..." npx tsx prisma/seed.ts
 *   (or with Prisma Cloud / local Postgres DATABASE_URL in .env)
 */

try {
  process.loadEnvFile?.();
} catch {}
import fs from "fs";
import path from "path";
import { createStandaloneDb } from "../src/prisma/db";

const BACKUP_PATH = path.join(process.cwd(), "prisma", "mongodb-backup.json");

interface BackupPayload {
  meta: {
    sourceDatabase: string;
    exportedAt: string;
    totalCollections: number;
    totalDocuments: number;
    counts: Record<string, number>;
    unifiedProductCount: number;
  };
  collections: Record<string, any[]>;
  unifiedProducts: any[];
}

function toDate(val: unknown, fallback = new Date()): Date {
  if (!val) return fallback;
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? fallback : d;
}

async function runInBatches<T>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<unknown>
) {
  for (let i = 0; i < items.length; i += batchSize) {
    await Promise.all(items.slice(i, i + batchSize).map(fn));
  }
}

async function main() {
  if (!fs.existsSync(BACKUP_PATH)) {
    throw new Error(
      `Backup file not found at ${BACKUP_PATH}. Run "node scripts/export-mongodb.mjs" first.`
    );
  }

  const raw = fs.readFileSync(BACKUP_PATH, "utf8");
  const backup: BackupPayload = JSON.parse(raw);
  const cols = backup.collections || {};
  const db = createStandaloneDb();

  console.log(
    `Loaded MongoDB backup from ${backup.meta.exportedAt} (${backup.meta.totalDocuments} total docs)`
  );

  try {
    // 1. Users
    const users = cols.users || [];
    const validUserIds = new Set<string>();
    for (const u of users) {
      const id = String(u._id);
      validUserIds.add(id);
      const email = String(u.email || `${id}@placeholder.local`).toLowerCase().trim();
      await db.orm.public.User.upsert({
        conflictOn: { email },
        create: {
          id,
          name: u.name ?? null,
          firstName: u.firstName ?? null,
          lastName: u.lastName ?? null,
          email,
          image: u.image ?? null,
          avatar: u.avatar ?? null,
          passwordSalt: u.passwordSalt ?? null,
          passwordHash: u.passwordHash ?? null,
          role: u.role || "customer",
          phone: u.phone ?? null,
          isAdmin: Boolean(u.isAdmin),
          twoFactorEnabled: Boolean(u.twoFactorEnabled),
          billing: u.billing ?? null,
          apiKeys: u.apiKeys ?? null,
          createdAt: toDate(u.createdAt),
          updatedAt: toDate(u.updatedAt),
        },
        update: {
          name: u.name ?? null,
          passwordSalt: u.passwordSalt ?? null,
          passwordHash: u.passwordHash ?? null,
          role: u.role || "customer",
          phone: u.phone ?? null,
          isAdmin: Boolean(u.isAdmin),
          updatedAt: toDate(u.updatedAt),
        },
      });
    }
    console.log(`Pushed users: ${users.length}`);

    // 2. Sellers (handles orphaned userId safely)
    const sellers = cols.sellers || [];
    for (const s of sellers) {
      const id = String(s._id);
      const rawUserId = s.userId ? String(s.userId) : null;
      const userId = rawUserId && validUserIds.has(rawUserId) ? rawUserId : null;
      await db.orm.public.Seller.upsert({
        conflictOn: { slug: String(s.slug) },
        create: {
          id,
          userId,
          legacyUserId: rawUserId,
          storeName: String(s.storeName || s.slug),
          slug: String(s.slug),
          collectionName: s.collectionName ?? null,
          phone: s.phone ?? null,
          email: s.email ?? null,
          businessType: s.businessType ?? null,
          city: s.city ?? null,
          website: s.website ?? null,
          gstin: s.gstin ?? null,
          description: s.description ?? null,
          isActive: s.isActive !== false,
          createdAt: toDate(s.createdAt),
          updatedAt: toDate(s.updatedAt),
        },
        update: {
          userId,
          legacyUserId: rawUserId,
          storeName: String(s.storeName || s.slug),
          collectionName: s.collectionName ?? null,
          phone: s.phone ?? null,
          email: s.email ?? null,
          businessType: s.businessType ?? null,
          city: s.city ?? null,
          website: s.website ?? null,
          gstin: s.gstin ?? null,
          description: s.description ?? null,
          isActive: s.isActive !== false,
          updatedAt: toDate(s.updatedAt),
        },
      });
    }
    console.log(`Pushed sellers: ${sellers.length}`);

    // 3. Portfolios (handles orphaned userId safely)
    const portfolios = cols.portfolios || [];
    for (const p of portfolios) {
      const id = String(p._id);
      const rawUserId = p.userId ? String(p.userId) : null;
      const userId = rawUserId && validUserIds.has(rawUserId) ? rawUserId : null;
      await db.orm.public.Portfolio.upsert({
        conflictOn: { slug: String(p.slug) },
        create: {
          id,
          userId,
          legacyUserId: rawUserId,
          slug: String(p.slug),
          isPublished: Boolean(p.isPublished),
          companyName: String(p.companyName || p.slug),
          tagline: p.tagline ?? null,
          about: p.about ?? null,
          logo: p.logo ?? null,
          bannerImage: p.bannerImage ?? null,
          businessType: p.businessType ?? null,
          yearEstablished: p.yearEstablished ?? null,
          teamSize: p.teamSize ?? null,
          gstin: p.gstin ?? null,
          address: p.address ?? null,
          city: p.city ?? null,
          state: p.state ?? null,
          pincode: p.pincode ?? null,
          country: p.country ?? null,
          workingHours: p.workingHours ?? null,
          phone: p.phone ?? null,
          whatsapp: p.whatsapp ?? null,
          email: p.email ?? null,
          website: p.website ?? null,
          socialLinks: p.socialLinks ?? null,
          specialities: p.specialities ?? null,
          certifications: p.certifications ?? null,
          achievements: p.achievements ?? null,
          rating: typeof p.rating === "number" ? p.rating : 0,
          totalReviews: typeof p.totalReviews === "number" ? p.totalReviews : 0,
          reviews: p.reviews ?? null,
          gallery: p.gallery ?? null,
          faqs: p.faqs ?? null,
          createdAt: toDate(p.createdAt),
          updatedAt: toDate(p.updatedAt),
        },
        update: {
          userId,
          legacyUserId: rawUserId,
          isPublished: Boolean(p.isPublished),
          companyName: String(p.companyName || p.slug),
          tagline: p.tagline ?? null,
          about: p.about ?? null,
          logo: p.logo ?? null,
          bannerImage: p.bannerImage ?? null,
          businessType: p.businessType ?? null,
          yearEstablished: p.yearEstablished ?? null,
          teamSize: p.teamSize ?? null,
          gstin: p.gstin ?? null,
          address: p.address ?? null,
          city: p.city ?? null,
          state: p.state ?? null,
          pincode: p.pincode ?? null,
          country: p.country ?? null,
          workingHours: p.workingHours ?? null,
          phone: p.phone ?? null,
          whatsapp: p.whatsapp ?? null,
          email: p.email ?? null,
          website: p.website ?? null,
          socialLinks: p.socialLinks ?? null,
          specialities: p.specialities ?? null,
          certifications: p.certifications ?? null,
          achievements: p.achievements ?? null,
          rating: typeof p.rating === "number" ? p.rating : 0,
          totalReviews: typeof p.totalReviews === "number" ? p.totalReviews : 0,
          reviews: p.reviews ?? null,
          gallery: p.gallery ?? null,
          faqs: p.faqs ?? null,
          updatedAt: toDate(p.updatedAt),
        },
      });
    }
    console.log(`Pushed portfolios: ${portfolios.length}`);

    // 4. Categories
    const categories = cols.categories || [];
    for (const c of categories) {
      await db.orm.public.Category.upsert({
        conflictOn: { slug: String(c.slug) },
        create: {
          id: String(c._id),
          name: String(c.name),
          slug: String(c.slug),
          icon: c.icon ?? null,
          count: c.count !== undefined ? String(c.count) : null,
          tags: c.tags ?? null,
          isFeatured: Boolean(c.isFeatured),
          order: typeof c.order === "number" ? c.order : 0,
        },
        update: {
          name: String(c.name),
          icon: c.icon ?? null,
          count: c.count !== undefined ? String(c.count) : null,
          tags: c.tags ?? null,
          isFeatured: Boolean(c.isFeatured),
          order: typeof c.order === "number" ? c.order : 0,
        },
      });
    }
    console.log(`Pushed categories: ${categories.length}`);

    // 5. Unified Products
    const products = backup.unifiedProducts || [];
    for (const prod of products) {
      await db.orm.public.Product.upsert({
        create: {
          id: String(prod._id),
          externalId: prod.id ? String(prod.id) : null,
          title: String(prod.title || prod.name || "Untitled Product"),
          name: prod.name ?? null,
          modelName: prod.modelName ?? null,
          brand: prod.brand ?? null,
          category: prod.category ?? null,
          type: prod.type ?? null,
          sellerSlug: String(prod.sellerSlug || "anvreeality"),
          portfolioSlug: prod.portfolioSlug ?? null,
          sourceCollection: prod.sourceCollection ?? null,
          price: typeof prod.price === "number" ? prod.price : Number(prod.price) || 0,
          originalPrice:
            prod.originalPrice !== undefined && prod.originalPrice !== null
              ? Number(prod.originalPrice)
              : null,
          discount: prod.discount ?? null,
          shortDesc: prod.shortDesc ?? null,
          description: prod.description ?? null,
          sku: prod.sku ?? null,
          inventory: typeof prod.inventory === "number" ? prod.inventory : 25,
          inStock: prod.inStock !== false,
          isActive: prod.isActive !== false,
          primaryImage: prod.primaryImage ?? null,
          image: prod.image ?? null,
          images: prod.images ?? null,
          specs: prod.specs ?? null,
          aiKeywords: prod.aiKeywords ?? null,
          aiSubtext: prod.aiSubtext ?? null,
          aiVisibility: typeof prod.aiVisibility === "number" ? prod.aiVisibility : null,
          attention: Boolean(prod.attention),
          sparkles: Boolean(prod.sparkles),
          badgeType: prod.badgeType ?? null,
          deliveryAvailable: prod.deliveryAvailable !== false,
          deliveryTime: prod.deliveryTime ?? null,
          pickupAvailable: Boolean(prod.pickupAvailable),
          buyUrl: prod.buyUrl ?? null,
          productUrl: prod.productUrl ?? null,
          sourceUrl: prod.sourceUrl ?? null,
          sourceType: prod.sourceType ?? null,
          sourceDocument: prod.sourceDocument ?? null,
          dataUrl: prod.dataUrl ?? null,
          createdAt: toDate(prod.createdAt),
          updatedAt: toDate(prod.updatedAt),
        },
        update: {
          title: String(prod.title || prod.name || "Untitled Product"),
          sellerSlug: String(prod.sellerSlug || "anvreeality"),
          price: typeof prod.price === "number" ? prod.price : Number(prod.price) || 0,
          isActive: prod.isActive !== false,
          updatedAt: toDate(prod.updatedAt),
        },
      });
    }
    console.log(`Pushed unified products: ${products.length}`);

    // 6. Chat Sessions (deduplicated by sessionId)
    const rawSessions = cols.chat_sessions || [];
    const sessionMap = new Map<string, any>();
    for (const cs of rawSessions) {
      const sid = String(cs.sessionId);
      const prev = sessionMap.get(sid);
      if (!prev || toDate(cs.updatedAt) > toDate(prev.updatedAt)) {
        sessionMap.set(sid, cs);
      }
    }
    for (const [sessionId, cs] of sessionMap.entries()) {
      await db.orm.public.ChatSession.upsert({
        conflictOn: { sessionId },
        create: {
          id: String(cs._id),
          sessionId,
          userId: String(cs.userId || "guest"),
          title: String(cs.title || "New Conversation"),
          isPinned: Boolean(cs.isPinned),
          messageCount: typeof cs.messageCount === "number" ? cs.messageCount : 0,
          lastMessageSnippet: cs.lastMessageSnippet ?? null,
          createdAt: toDate(cs.createdAt),
          updatedAt: toDate(cs.updatedAt),
        },
        update: {
          userId: String(cs.userId || "guest"),
          title: String(cs.title || "New Conversation"),
          isPinned: Boolean(cs.isPinned),
          messageCount: typeof cs.messageCount === "number" ? cs.messageCount : 0,
          lastMessageSnippet: cs.lastMessageSnippet ?? null,
          updatedAt: toDate(cs.updatedAt),
        },
      });
    }
    console.log(`Pushed chat_sessions: ${sessionMap.size}`);

    // 7. Chat Messages (create stub session for orphaned messages)
    const chatMessages = cols.chat_messages || [];
    for (const m of chatMessages) {
      const sid = String(m.sessionId);
      if (!sessionMap.has(sid)) {
        await db.orm.public.ChatSession.upsert({
          conflictOn: { sessionId: sid },
          create: {
            sessionId: sid,
            userId: "legacy_orphan",
            title: "Recovered Conversation",
            messageCount: 0,
            createdAt: toDate(m.createdAt),
            updatedAt: toDate(m.createdAt),
          },
          update: {},
        });
        sessionMap.set(sid, { sessionId: sid });
      }
      await db.orm.public.ChatMessage.upsert({
        create: {
          id: String(m._id),
          sessionId: sid,
          role: String(m.role || "user"),
          content: String(m.content || ""),
          metadata: m.metadata ?? null,
          createdAt: toDate(m.createdAt),
        },
        update: {
          content: String(m.content || ""),
          metadata: m.metadata ?? null,
        },
      });
    }
    console.log(`Pushed chat_messages: ${chatMessages.length}`);

    // 8. Orders, Inquiries, OTPs, Platform Settings
    for (const o of cols.orders || []) {
      await db.orm.public.Order.upsert({
        conflictOn: { orderNumber: String(o.orderNumber) },
        create: {
          id: String(o._id),
          orderNumber: String(o.orderNumber),
          productId: o.productId ?? null,
          productTitle: String(o.productTitle || ""),
          sellerSlug: String(o.sellerSlug || ""),
          sellerName: o.sellerName ?? null,
          buyerName: String(o.buyerName || ""),
          buyerEmail: o.buyerEmail ?? null,
          buyerPhone: String(o.buyerPhone || ""),
          shippingAddress: String(o.shippingAddress || ""),
          city: o.city ?? null,
          pincode: o.pincode ?? null,
          quantity: typeof o.quantity === "number" ? o.quantity : 1,
          unitPrice: typeof o.unitPrice === "number" ? o.unitPrice : 0,
          totalAmount: typeof o.totalAmount === "number" ? o.totalAmount : 0,
          paymentMethod: String(o.paymentMethod || "cod"),
          paymentStatus: String(o.paymentStatus || "pending"),
          orderStatus: String(o.orderStatus || "confirmed"),
          notes: o.notes ?? null,
          createdAt: toDate(o.createdAt),
          updatedAt: toDate(o.updatedAt),
        },
        update: {
          paymentStatus: String(o.paymentStatus || "pending"),
          orderStatus: String(o.orderStatus || "confirmed"),
          updatedAt: toDate(o.updatedAt),
        },
      });
    }
    console.log(`Pushed orders: ${(cols.orders || []).length}`);

    for (const inq of cols.inquiries || []) {
      await db.orm.public.Inquiry.upsert({
        create: {
          id: String(inq._id),
          sellerSlug: String(inq.sellerSlug || ""),
          name: String(inq.name || ""),
          email: inq.email ?? null,
          phone: inq.phone ?? null,
          productTitle: inq.productTitle ?? null,
          message: String(inq.message || ""),
          status: String(inq.status || "New"),
          source: inq.source ?? null,
          orderNumber: inq.orderNumber ?? null,
          createdAt: toDate(inq.createdAt),
        },
        update: { status: String(inq.status || "New") },
      });
    }
    console.log(`Pushed inquiries: ${(cols.inquiries || []).length}`);

    for (const otp of cols.otps || []) {
      await db.orm.public.Otp.upsert({
        conflictOn: { identifier: String(otp.identifier) },
        create: {
          id: String(otp._id),
          identifier: String(otp.identifier),
          otp: String(otp.otp),
          isEmail: Boolean(otp.isEmail),
          expiresAt: toDate(otp.expiresAt),
          createdAt: toDate(otp.createdAt),
        },
        update: {
          otp: String(otp.otp),
          expiresAt: toDate(otp.expiresAt),
        },
      });
    }

    for (const st of cols.platform_settings || []) {
      const key = String(st.key || "global_config");
      await db.orm.public.PlatformSetting.upsert({
        conflictOn: { key },
        create: {
          id: String(st._id),
          key,
          marketplaceName: st.marketplaceName ?? null,
          tagline: st.tagline ?? null,
          supportEmail: st.supportEmail ?? null,
          supportPhone: st.supportPhone ?? null,
          maintenanceMode: Boolean(st.maintenanceMode),
          announcementBanner: st.announcementBanner ?? null,
          geminiModel: st.geminiModel ?? null,
          razorpayMode: st.razorpayMode ?? null,
          autoVerifySellers: Boolean(st.autoVerifySellers),
          updatedAt: toDate(st.updatedAt),
        },
        update: {
          marketplaceName: st.marketplaceName ?? null,
          updatedAt: toDate(st.updatedAt),
        },
      });
    }

    // 9. Bulk telemetry & search logs (upserted in concurrent batches)
    const visitorEvents = cols.visitor_events || [];
    await runInBatches(visitorEvents, 20, (v) =>
      db.orm.public.VisitorEvent.upsert({
        create: {
          id: String(v._id),
          visitorId: String(v.visitorId || ""),
          sessionId: v.sessionId ?? null,
          path: v.path ?? null,
          storeSlug: v.storeSlug ?? null,
          isHeartbeat: Boolean(v.isHeartbeat),
          device: v.device ?? null,
          browser: v.browser ?? null,
          os: v.os ?? null,
          channel: v.channel ?? null,
          referrer: v.referrer ?? null,
          ip: v.ip ?? null,
          city: v.city ?? null,
          state: v.state ?? null,
          country: v.country ?? null,
          createdAt: toDate(v.createdAt),
        },
        update: {},
      })
    );
    console.log(`Pushed visitor_events: ${visitorEvents.length}`);

    const searches = cols.searches || [];
    await runInBatches(searches, 20, (s) =>
      db.orm.public.Search.upsert({
        create: {
          id: String(s._id),
          query: String(s.query || ""),
          visitorId: s.visitorId ?? null,
          userId: s.userId ?? null,
          sessionId: s.sessionId ?? null,
          userEmail: s.userEmail ?? null,
          userName: s.userName ?? null,
          resultsCount: typeof s.resultsCount === "number" ? s.resultsCount : 0,
          matchedListings: s.matchedListings ?? null,
          appliedFilters: s.appliedFilters ?? null,
          ip: s.ip ?? null,
          userAgent: s.userAgent ?? null,
          source: s.source ?? null,
          createdAt: toDate(s.createdAt),
        },
        update: {},
      })
    );
    console.log(`Pushed searches: ${searches.length}`);

    const searchLogs = cols.search_logs || [];
    await runInBatches(searchLogs, 20, (s) =>
      db.orm.public.SearchLog.upsert({
        create: {
          id: String(s._id),
          query: String(s.query || ""),
          visitorId: s.visitorId ?? null,
          userId: s.userId ?? null,
          sessionId: s.sessionId ?? null,
          userEmail: s.userEmail ?? null,
          userName: s.userName ?? null,
          resultsCount: typeof s.resultsCount === "number" ? s.resultsCount : 0,
          matchedListings: s.matchedListings ?? null,
          appliedFilters: s.appliedFilters ?? null,
          ip: s.ip ?? null,
          userAgent: s.userAgent ?? null,
          source: s.source ?? null,
          createdAt: toDate(s.createdAt),
        },
        update: {},
      })
    );
    console.log(`Pushed search_logs: ${searchLogs.length}`);

    console.log("\nAll MongoDB data pushed into Prisma Postgres successfully!");
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error("Prisma seed failed:", err);
  process.exit(1);
});
