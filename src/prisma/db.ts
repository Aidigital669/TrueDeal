/**
 * TrueDeal Prisma 8 Postgres Runtime Entry Point
 * - On Prisma Cloud (or `prisma dev`): loads the provisioned database client via `service.load().db.client`.
 * - In local standalone Node/Next scripts (e.g. `npm run dev`, `prisma/seed.ts`): falls back to `DATABASE_URL` when `postgres://` or `postgresql://` is set.
 * - Lazy initialization guarantees `next build` never fails when runtime env vars are absent.
 */

import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Contract } from "./contract.d";
import contractJson from "./contract.json" with { type: "json" };
import service from "../../service.mjs";

export const contract = contractFromJson<Contract>(contractJson);
export type TrueDealDb = ReturnType<typeof postgres<Contract>>;

const globalForDb = globalThis as unknown as {
  __truedealPrismaDb?: TrueDealDb;
};

export function isTransientDbError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || "");
  const name = String((err as any)?.name || "");
  return /ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|socket hang up|Connection terminated|SqlConnectionError|terminating connection/i.test(
    `${name} ${msg}`
  );
}

export function resetDb(): void {
  globalForDb.__truedealPrismaDb = undefined;
}

export async function withDbRetry<T>(fn: () => PromiseLike<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientDbError(err) || attempt === maxRetries) {
        throw err;
      }
      if (attempt >= 1) {
        resetDb();
      }
      await new Promise((resolve) => setTimeout(resolve, 120 * (attempt + 1)));
    }
  }
  throw lastError;
}

export function createStandaloneDb(url?: string): TrueDealDb {
  const connectionUrl = url || process.env["DATABASE_URL"];
  if (!connectionUrl || !connectionUrl.startsWith("postgres")) {
    throw new Error(
      'Postgres DATABASE_URL is not configured. Deploy via Prisma Cloud / `prisma dev`, or set a postgresql:// DATABASE_URL in .env.'
    );
  }
  return postgres({
    contract,
    url: connectionUrl,
  });
}

export function getDb(): TrueDealDb {
  if (globalForDb.__truedealPrismaDb) {
    return globalForDb.__truedealPrismaDb;
  }

  // 1. Try Prisma Composer runtime binding (Prisma Cloud / `prisma dev`)
  try {
    const loaded = service.load();
    if (loaded?.db?.client) {
      const client = loaded.db.client as unknown as TrueDealDb;
      globalForDb.__truedealPrismaDb = client;
      return client;
    }
  } catch {
    // Not running inside Composer runtime; fall back to DATABASE_URL below.
  }

  // 2. Fallback to direct DATABASE_URL (local dev / scripts)
  const client = createStandaloneDb();
  globalForDb.__truedealPrismaDb = client;
  return client;
}

/**
 * Convenience proxy so callers can import `db` and access `db.orm.public.*`, `db.sql.public.*`, `db.raw`, etc. lazily.
 */
export const db: TrueDealDb = new Proxy({} as TrueDealDb, {
  get(_target, prop) {
    const instance = getDb() as unknown as Record<PropertyKey, unknown>;
    const val = instance[prop];
    return typeof val === "function" ? val.bind(instance) : val;
  },
});
