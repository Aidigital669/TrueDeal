import { NextResponse } from "next/server";
import { executeSearchListings } from "@/lib/search-service";

export type { SearchListingItem } from "@/lib/search-service";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const result = await executeSearchListings(body);
  return NextResponse.json(result);
}
