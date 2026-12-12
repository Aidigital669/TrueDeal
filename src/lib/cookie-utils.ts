import { headers } from "next/headers";

/**
 * Determine whether the incoming request arrived over HTTPS so cookies
 * work reliably on both HTTPS production and plain HTTP local/self-hosted servers.
 */
export async function isHttpsRequest(): Promise<boolean> {
  try {
    const h = await headers();
    const proto = h.get("x-forwarded-proto");
    if (proto) {
      return proto.split(",")[0]?.trim().toLowerCase() === "https";
    }
    const forwarded = h.get("forwarded") || "";
    const protoMatch = forwarded.match(/proto=(https?)/i);
    if (protoMatch) {
      return protoMatch[1].toLowerCase() === "https";
    }
    const origin = h.get("origin") || h.get("referer") || "";
    if (origin.startsWith("https://")) return true;
    if (origin.startsWith("http://")) return false;
  } catch {
    // Fallback when headers() is unavailable
  }
  return false;
}
