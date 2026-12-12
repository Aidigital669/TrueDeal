import { NextResponse, NextRequest } from "next/server";
import { cookies } from "next/headers";

const COOKIES_TO_PURGE = [
  "truedeal_session",
  "truedeal_seller_slug",
  "truedeal_guest_id",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
  "next-auth.csrf-token",
  "__Host-next-auth.csrf-token",
  "next-auth.callback-url",
];

function getSafeRedirect(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/login";
  }
  return raw;
}

export async function GET(request: NextRequest) {
  const originOrReferer =
    request.headers.get("origin") || request.headers.get("referer") || "";
  const isHttps =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() === "https" ||
    originOrReferer.startsWith("https://") ||
    request.nextUrl.protocol === "https:";

  const cookieStore = await cookies();
  for (const name of COOKIES_TO_PURGE) {
    try {
      cookieStore.set(name, "", {
        path: "/",
        maxAge: 0,
        expires: new Date(0),
        httpOnly: true,
        secure: isHttps,
        sameSite: "lax",
      });
      cookieStore.delete({ name, path: "/" });
      cookieStore.delete(name);
    } catch {}
  }

  const redirectTo = getSafeRedirect(request.nextUrl.searchParams.get("redirect"));
  const response = NextResponse.redirect(new URL(redirectTo, request.url));

  for (const name of COOKIES_TO_PURGE) {
    response.cookies.set(name, "", {
      path: "/",
      maxAge: 0,
      expires: new Date(0),
      httpOnly: true,
      secure: isHttps,
      sameSite: "lax",
    });
  }

  return response;
}

export async function POST(request: NextRequest) {
  return GET(request);
}
