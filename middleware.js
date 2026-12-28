// Edge Middleware (Dec 28, 2026): routes a venue's own domain, and <slug>.barchata.com, to its BarChata Site.
// Runs before the static files, which is why this is middleware and not a vercel.json rewrite: on "theirbar.com/" a
// rewrite would lose to index.html. barchata.com and www.barchata.com are untouched.
export const config = { matcher: ["/((?!api/|assets/|app/|bargrub/|chromaring/|founders/|vs/|.*\\..*).*)"] };

export default function middleware(request) {
  const url = new URL(request.url);
  const host = (request.headers.get("x-forwarded-host") || url.hostname || "").toLowerCase().split(":")[0];
  if (!host || host === "barchata.com" || host === "www.barchata.com" || host.endsWith(".vercel.app") || host === "localhost") return;
  const dest = new URL("/api/site", url.origin);
  const sub = host.match(/^([a-z0-9-]+)\.barchata\.com$/);
  if (sub) dest.searchParams.set("slug", sub[1]); else dest.searchParams.set("host", host);
  const pm = url.pathname.match(/^\/p\/([a-z0-9-]{1,40})\/?$/i);
  if (pm) dest.searchParams.set("page", pm[1].toLowerCase());
  const preview = url.searchParams.get("preview");
  if (preview) dest.searchParams.set("preview", preview);
  return new Response(null, { headers: { "x-middleware-rewrite": dest.toString() } });
}
