/**
 * TrueDeal Full MongoDB Data Exporter
 * Pulls every collection (including dynamic per-seller `products_*` collections)
 * from the `Truedeal` MongoDB database and writes a normalized JSON file ready
 * for Prisma seeding (`prisma/mongodb-backup.json`).
 *
 * Usage:
 *   node scripts/export-mongodb.mjs
 */

import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";

const ROOT_DIR = process.cwd();
const OUTPUT_PATH = path.join(ROOT_DIR, "prisma", "mongodb-backup.json");

function getMongoUri() {
  if (process.env.MONGODB_URI) return process.env.MONGODB_URI;
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("mongodb")) {
    return process.env.DATABASE_URL;
  }
  const envPath = path.join(ROOT_DIR, ".env");
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, "utf8");
    const m =
      envContent.match(/MONGODB_URI=["']?([^"'\r\n]+)/) ||
      envContent.match(/DATABASE_URL=["']?([^"'\r\n]+)/);
    if (m && m[1].startsWith("mongodb")) return m[1];
  }
  throw new Error(
    "Missing MongoDB connection string. Set MONGODB_URI or MongoDB DATABASE_URL in .env"
  );
}

/**
 * Recursively convert BSON types (ObjectId, Date, Binary) to JSON-safe primitives
 */
function serializeBson(val) {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "object") {
    if (val._bsontype === "ObjectId" || typeof val.toHexString === "function") {
      return val.toString();
    }
    if (val._bsontype === "Binary" && val.buffer) {
      return Buffer.from(val.buffer).toString("base64");
    }
    if (Array.isArray(val)) {
      return val.map(serializeBson);
    }
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = serializeBson(v);
    }
    return out;
  }
  return val;
}

async function main() {
  const uri = getMongoUri();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });

  console.log("Connecting to MongoDB...");
  await client.connect();

  const dbName = "Truedeal";
  const db = client.db(dbName);
  const cols = await db.listCollections().toArray();
  const collectionNames = cols.map((c) => c.name).sort();

  const collections = {};
  const counts = {};
  let totalDocuments = 0;

  for (const name of collectionNames) {
    const docs = await db.collection(name).find({}).toArray();
    const serialized = docs.map(serializeBson);
    collections[name] = serialized;
    counts[name] = serialized.length;
    totalDocuments += serialized.length;
    console.log(`  Pulled ${name}: ${serialized.length} document(s)`);
  }

  await client.close();

  // Also build a unified products array combining `products` + all `products_*`
  const unifiedProducts = [];
  for (const name of collectionNames) {
    if (name === "products" || name.startsWith("products_")) {
      const derivedSlug = name === "products" ? undefined : name.replace(/^products_/, "");
      for (const doc of collections[name]) {
        unifiedProducts.push({
          ...doc,
          sellerSlug: doc.sellerSlug || derivedSlug || "anvreeality",
          sourceCollection: name,
        });
      }
    }
  }

  const payload = {
    meta: {
      sourceDatabase: dbName,
      exportedAt: new Date().toISOString(),
      totalCollections: collectionNames.length,
      totalDocuments,
      counts,
      unifiedProductCount: unifiedProducts.length,
    },
    collections,
    unifiedProducts,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload, null, 2), "utf8");

  console.log(`\nExport complete!`);
  console.log(`Saved ${totalDocuments} documents across ${collectionNames.length} collections to:`);
  console.log(`  ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error("MongoDB export failed:", err);
  process.exit(1);
});
