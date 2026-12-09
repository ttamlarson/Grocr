const enc = new TextEncoder();
const dec = new TextDecoder();
const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function authenticated(request, secret, db) {
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) return false;
  try {
    const [h, p, sig] = header.slice(7).split(".");
    const payload = JSON.parse(dec.decode(b64u(p)));
    const head = JSON.parse(dec.decode(b64u(h)));
    if (head.alg !== "HS256" || !payload.sub || payload.exp < Date.now() / 1000) return false;
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!await crypto.subtle.verify("HMAC", key, b64u(sig), enc.encode(h + "." + p))) return false;
    return !!(await db.prepare("SELECT id FROM users WHERE id=?").bind(Number(payload.sub)).first());
  } catch { return false; }
}
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" } });
export async function onRequest({ request, env }) {
  if (request.method !== "GET") return reply({ detail: "Method not allowed" }, 405);
  if (!env.DB || !env.JWT_SECRET) return reply({ detail: "Grocr API is not configured" }, 503);
  if (!await authenticated(request, env.JWT_SECRET, env.DB)) return reply({ detail: "Sign in required" }, 401);
  if (!env.APIFY_TOKEN) return reply({ detail: "Live pricing is not configured yet. Add the APIFY_TOKEN secret in Cloudflare Pages." }, 503);
  const term = (new URL(request.url).searchParams.get("q") || "").trim().replace(/\s+/g, " ");
  if (term.length < 2 || term.length > 80) return reply({ detail: "Search term must be between 2 and 80 characters" }, 422);
  const cacheKey = term.toLocaleLowerCase("en-AU");
  const cached = await env.DB.prepare("SELECT payload,fetched_at FROM live_search_cache WHERE query_key=?").bind(cacheKey).first();
  if (cached && Date.now() - Date.parse(cached.fetched_at) < 15 * 60 * 1000) {
    return reply({ query: term, source: "Apify Serenido AU Supermarket Prices", fetched_at: cached.fetched_at, cached: true, results: JSON.parse(cached.payload) });
  }
  const endpoint = "https://api.apify.com/v2/acts/serenido~au-supermarket-prices/run-sync-get-dataset-items?timeout=180&memory=512";
  let upstream;
  try {
    upstream = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", "accept": "application/json", "authorization": "Bearer " + env.APIFY_TOKEN },
      body: JSON.stringify({ searchTerms: [term], maxItemsPerStore: 20, sortBy: "unit_price_low" })
    });
  } catch {
    return reply({ detail: "Live pricing provider could not be reached. Try again shortly." }, 502);
  }
  if (!upstream.ok) {
    const providerStatus = upstream.status;
    const diagnostic = await upstream.text().catch(() => "");
    let providerError = null;
    try {
      const parsed = JSON.parse(diagnostic);
      providerError = parsed?.error?.message || parsed?.message || null;
    } catch { /* Provider may return non-JSON error text. */ }
    const safeProviderError = typeof providerError === "string"
      ? providerError.replace(/apify_api_[A-Za-z0-9_-]+/g, "[redacted]").slice(0, 220)
      : null;
    console.error("Grocr Apify request failed", {
      status: providerStatus,
      type: (() => { try { return JSON.parse(diagnostic)?.error?.type || null; } catch { return null; } })(),
      response: diagnostic.slice(0, 500).replace(/apify_api_[A-Za-z0-9_-]+/g, "[redacted]")
    });
    if (providerStatus === 401 || providerStatus === 403) {
      return reply({ detail: "Apify rejected the API token (HTTP " + providerStatus + "). Check that the APIFY_TOKEN is valid and active." }, 502);
    }
    if (providerStatus === 402) {
      return reply({ detail: "Apify account or usage limit requires attention (HTTP 402)." }, 503);
    }
    if (providerStatus === 404) {
      return reply({ detail: "The configured Apify actor or endpoint was not found (HTTP 404)." }, 502);
    }
    if (providerStatus === 429) return reply({ detail: "Live pricing provider rate limit reached. Try again later." }, 429);
    return reply({ detail: "Apify request failed (HTTP " + providerStatus + ")." + (safeProviderError ? " " + safeProviderError : " Check provider status and actor configuration.") }, providerStatus >= 500 ? 502 : 503);
  }
  const raw = await upstream.json().catch(() => null);
  if (!Array.isArray(raw)) return reply({ detail: "Live pricing provider returned an unexpected response." }, 502);
  const allowed = new Set(["Woolworths", "Coles", "ALDI", "Aldi"]);
  const results = raw.filter(x => x && allowed.has(x.store) && typeof x.name === "string" && Number(x.price) > 0).map(x => ({
    retailer: x.store === "ALDI" ? "Aldi" : x.store,
    name: x.name,
    brand: x.brand || null,
    size: x.size || null,
    price: Number(x.price),
    was_price: Number(x.wasPrice) > 0 ? Number(x.wasPrice) : null,
    on_special: Boolean(x.onSpecial),
    special_label: x.specialLabel || null,
    unit_price: Number.isFinite(Number(x.pricePerUnit)) ? Number(x.pricePerUnit) : null,
    unit: x.perUnit || null,
    unit_price_text: x.unitPriceText || null,
    barcode: x.barcode || null,
    available: x.available ?? null,
    product_url: x.productUrl || null
  }));
  const fetchedAt = new Date().toISOString();
  await env.DB.prepare("INSERT INTO live_search_cache(query_key,payload,fetched_at) VALUES(?,?,?) ON CONFLICT(query_key) DO UPDATE SET payload=excluded.payload,fetched_at=excluded.fetched_at").bind(cacheKey, JSON.stringify(results), fetchedAt).run();
  return reply({ query: term, source: "Apify Serenido AU Supermarket Prices", fetched_at: fetchedAt, cached: false, results });
}
