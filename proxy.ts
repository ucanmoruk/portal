import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATH_PREFIXES = [
  "/api/integrations/customer-requests",
  "/api/integrations/spektrotek", // kendi API anahtarı kontrolü route içinde
  "/api/auth",
  "/api/musteriler",
  "/api/root-koz-gorsel", // Trendyol'un indirdiği ürün görselleri; HMAC imzalı adres route içinde doğrulanır
  "/rapordogrulama",
  "/api/rapor-dogrula",
  "/_next/static",
  "/_next/image",
  "/favicon.ico",
  "/manifest.webmanifest",
  "/login",
];

function isPublicPath(pathname: string) {
  return (
    // Storage readiness exposes only backend/version, never application data.
    pathname === "/api/integrations/website-assistant" ||
    pathname === "/api/health/storage" ||
    // This cron route authenticates its own Bearer secret, without a login cookie.
    pathname === "/api/cron/payment-report" ||
    pathname === "/api/cron/kys-telegram" ||
    pathname === "/api/cron/unique-talep" ||
    pathname === "/api/telegram/kys" ||
    PUBLIC_PATH_PREFIXES.some((path) => pathname.startsWith(path)) ||
    /^\/api\/teklifler\/[^/]+\/onay(?:\/|$)/.test(pathname)
  );
}

export default async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const token = await getToken({ req });
  if (token) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Oturum suresi doldu. Lutfen tekrar giris yapin." },
      { status: 401 },
    );
  }

  const loginUrl = new URL("/login", req.url);
  loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    /*
     * Yalnizca giris yapilmis kullanicilarin erisebilecegi rotalar korunur.
     * API istekleri oturum yoksa HTML login sayfasi yerine JSON 401 doner.
     */
    "/((?!api/auth|api/root-koz-gorsel|api/musteriler|api/teklifler/[^/]+/onay|rapordogrulama|api/rapor-dogrula|_next/static|_next/image|favicon.ico|manifest.webmanifest|login).*)",
  ],
};
