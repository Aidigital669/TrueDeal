import { NextResponse } from "next/server";
import { getDb } from "@/prisma/db";
import { verifyAdminSession } from "@/lib/admin-actions";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      success: false,
      error: "Method Not Allowed. Use authenticated POST /api/wipe-db from an admin session.",
    },
    { status: 405 }
  );
}

export async function POST() {
  try {
    const auth = await verifyAdminSession();
    if (!auth.isAdmin) {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Admin authentication is required." },
        { status: 401 }
      );
    }

    const db = getDb();
    const deleteTasks: Array<{ table: string; run: (tx: typeof db) => Promise<number> }> = [
      { table: "chat_messages", run: (tx) => tx.orm.public.ChatMessage.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "chat_sessions", run: (tx) => tx.orm.public.ChatSession.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "visitor_events", run: (tx) => tx.orm.public.VisitorEvent.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "search_logs", run: (tx) => tx.orm.public.SearchLog.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "searches", run: (tx) => tx.orm.public.Search.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "inquiries", run: (tx) => tx.orm.public.Inquiry.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "orders", run: (tx) => tx.orm.public.Order.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "products", run: (tx) => tx.orm.public.Product.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "portfolios", run: (tx) => tx.orm.public.Portfolio.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "sellers", run: (tx) => tx.orm.public.Seller.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "categories", run: (tx) => tx.orm.public.Category.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "otps", run: (tx) => tx.orm.public.Otp.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "platform_settings", run: (tx) => tx.orm.public.PlatformSetting.where((r) => r.id.neq("")).deleteAndCount() },
      { table: "users", run: (tx) => tx.orm.public.User.where((r) => r.id.neq("")).deleteAndCount() },
    ];

    const results: Record<string, number> = {};
    let totalDeleted = 0;

    await db.transaction(async (tx) => {
      for (const task of deleteTasks) {
        const deleted = await task.run(tx as unknown as typeof db);
        results[task.table] = deleted;
        totalDeleted += deleted;
      }
    });

    return NextResponse.json({
      success: true,
      message: `Successfully wiped ${totalDeleted} total row(s) from Prisma Postgres.`,
      databaseName: "prisma-postgres",
      engine: "Prisma 8 (PostgreSQL)",
      totalDeleted,
      tables: results,
      collections: results,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to wipe database.",
      },
      { status: 500 }
    );
  }
}
