import { NextResponse } from "next/server";
import { getDb } from "@/prisma/db";

export const dynamic = "force-dynamic";

export async function GET() {
  return handleWipe();
}

export async function POST() {
  return handleWipe();
}

async function handleWipe() {
  try {
    const db = getDb();
    const tables = [
      "chat_messages",
      "chat_sessions",
      "visitor_events",
      "search_logs",
      "searches",
      "inquiries",
      "orders",
      "products",
      "portfolios",
      "sellers",
      "categories",
      "otps",
      "platform_settings",
      "users",
    ] as const;

    const results: Record<string, number> = {};
    let totalDeleted = 0;

    for (const table of tables) {
      try {
        const res = await db.execute(
          db.raw.sql`DELETE FROM "${table}"`.affectedCount().build()
        );
        results[table] = res.affectedRows ?? 0;
        totalDeleted += res.affectedRows ?? 0;
      } catch {
        results[table] = -1;
      }
    }

    return NextResponse.json({
      success: true,
      message: `Successfully wiped ${totalDeleted} total row(s) from Prisma Postgres.`,
      databaseName: "prisma-postgres",
      totalDeleted,
      collections: results,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: error.message,
      },
      { status: 500 }
    );
  }
}
