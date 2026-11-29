/** The cPanel reverse proxy may expose an internal http URL to Next.js. */
export function isCrmSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  return origin === new URL(request.url).origin || origin === "https://lab.uniqueanalyse.com";
}
