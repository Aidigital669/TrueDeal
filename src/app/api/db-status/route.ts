import { NextResponse } from "next/server";
import { getDb } from "@/prisma/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const startTime = Date.now();

  try {
    const db = getDb();

    await db.query(db.raw.sql`SELECT 1 AS ok`.returnsRow({ ok: "pg/int4@1" }).build());
    const pingMs = Date.now() - startTime;

    const tableCounters: Array<{ name: string; count: () => Promise<number> }> = [
      { name: "users", count: async () => (await db.orm.public.User.aggregate((a) => ({ c: a.count() }))).c },
      { name: "sellers", count: async () => (await db.orm.public.Seller.aggregate((a) => ({ c: a.count() }))).c },
      { name: "portfolios", count: async () => (await db.orm.public.Portfolio.aggregate((a) => ({ c: a.count() }))).c },
      { name: "categories", count: async () => (await db.orm.public.Category.aggregate((a) => ({ c: a.count() }))).c },
      { name: "products", count: async () => (await db.orm.public.Product.aggregate((a) => ({ c: a.count() }))).c },
      { name: "orders", count: async () => (await db.orm.public.Order.aggregate((a) => ({ c: a.count() }))).c },
      { name: "inquiries", count: async () => (await db.orm.public.Inquiry.aggregate((a) => ({ c: a.count() }))).c },
      { name: "chat_sessions", count: async () => (await db.orm.public.ChatSession.aggregate((a) => ({ c: a.count() }))).c },
      { name: "chat_messages", count: async () => (await db.orm.public.ChatMessage.aggregate((a) => ({ c: a.count() }))).c },
      { name: "visitor_events", count: async () => (await db.orm.public.VisitorEvent.aggregate((a) => ({ c: a.count() }))).c },
      { name: "searches", count: async () => (await db.orm.public.Search.aggregate((a) => ({ c: a.count() }))).c },
      { name: "search_logs", count: async () => (await db.orm.public.SearchLog.aggregate((a) => ({ c: a.count() }))).c },
      { name: "otps", count: async () => (await db.orm.public.Otp.aggregate((a) => ({ c: a.count() }))).c },
      { name: "platform_settings", count: async () => (await db.orm.public.PlatformSetting.aggregate((a) => ({ c: a.count() }))).c },
    ];

    const collectionStats = await Promise.all(
      tableCounters.map(async (t) => {
        try {
          return { name: t.name, documentCount: await t.count() };
        } catch {
          return { name: t.name, documentCount: 0 };
        }
      })
    );

    const totalDocuments = collectionStats.reduce((acc, c) => acc + c.documentCount, 0);

    return NextResponse.json({
      success: true,
      status: "CONNECTED",
      engine: "Prisma 8 (PostgreSQL)",
      databaseName: "prisma-postgres",
      pingMs,
      pingResult: { ok: 1 },
      totalTables: collectionStats.length,
      totalCollections: collectionStats.length,
      totalRows: totalDocuments,
      totalDocuments,
      tables: collectionStats,
      collections: collectionStats,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    const pingMs = Date.now() - startTime;
    return NextResponse.json(
      {
        success: false,
        status: "DISCONNECTED",
        error: error.message || "Failed to establish connection to Prisma Postgres.",
        pingMs,
        troubleshooting: [
          "Verify Prisma Postgres is provisioned in module.mjs / service.mjs",
          "Ensure migrations have been planned and applied (`npx prisma migration plan` / `npx prisma db migrate`)",
          "For local non-Composer runs, verify postgresql:// DATABASE_URL in .env",
        ],
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
