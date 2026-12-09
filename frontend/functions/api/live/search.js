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
function normalize(raw) {
  const allowed = new Set(["Woolworths", "Coles", "ALDI", "Aldi"]);
  return raw.filter(x => x && allowed.has(x.store) && typeof x.name === "string" && Number(x.price) > 0).map(x => ({
    retailer: x.store === "ALDI" ? "Aldi" : x.store, name: x.name, brand: x.brand || null, size: x.size || null,
    price: Number(x.price), was_price: Number(x.wasPrice) > 0 ? Number(x.wasPrice) : null,
    on_special: Boolean(x.onSpecial), special_label: x.specialLabel || null,
    unit_price: Number.isFinite(Number(x.pricePerUnit)) ? Number(x.pricePerUnit) : null,
    unit: x.perUnit || null, unit_price_text: x.unitPriceText || null, barcode: x.barcode || null,
    available: x.available ?? null, product_url: x.productUrl || null
  }));
}
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" } });
export async function onRequest({ request, env }) {
  if (request.method !== "GET") return reply({ detail: "Method not allowed" }, 405);
  if (!env.DB || !env.JWT_SECRET) return reply({ detail: "Grocr API is not configured" }, 503);
  if (!await authenticated(request, env.JWT_SECRET, env.DB)) return reply({ detail: "Sign in required" }, 401);
  if (!env.APIFY_TOKEN) return repl  const endpoint = "https://api.apify.com/v2/acts/serenido~au-supermarket-prices/runs?waitForFinish=5&timeout=180&memory=512";
  let upstream;
  try {
    upstream = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", "accept": "application/json", "authorization": "Bearer " + env.APIFY_TOKEN },
      body: JSON.stringify({ searchTerms: [term], maxItemsPerStore: 4, sortBy: "unit_price_low" })
    });
  } catch {
    return reply({ detail: "Live pricing provider could not be reached. Try again shortly." }, 502);
  }
  if (!upstream.ok) {
    const providerStatus = upstream.status;
    const diagnostic = await upstream.text().catch(() => "");
    let providerError = null;
    try { const parsed = JSON.parse(diagnostic); providerError = parsed?.error?.message || parsed?.message || null; } catch {}
    const safeProviderError = typeof providerError === "string" ? providerError.replace(/apify_api_[A-Za-z0-9_-]+/g, "[redacted]").slice(0, 220) : null;
    if (providerStatus === 401 || providerStatus === 403) return reply({ detail: "Apify rejected the API token. Check that APIFY_TOKEN is valid and active." }, 502);
    if (providerStatus === 402) return reply({ detail: "Apify account or usage limit requires attention." }, 503);
    if (providerStatus === 429) return reply({ detail: "Live pricing provider rate limit reached. Try again later." }, 429);
    return reply({ detail: "Apify request failed (HTTP " + providerStatus + ")." + (safeProviderError ? " " + safeProviderError : "") }, providerStatus >= 500 ? 502 : 503);
  }
  const runPayload = await upstream.json().catch(() => null);
  const run = runPayload?.data || runPayload;
  if (!run?.id) return reply({ detail: "Apify did not return a valid run identifier." }, 502);
  if (run.status !== "SUCCEEDED") {
    return reply({ query: term, run_id: run.id, status: run.status || "RUNNING", source: "Apify Serenido AU Supermarket Prices", results: [] }, 202);
  }
  if (!run.defaultDatasetId) return reply({ detail: "Apify completed without a result dataset." }, 502);
  const datasetResponse = await fetch("https://api.apify.com/v2/datasets/" + encodeURIComponent(run.defaultDatasetId) + "/items?clean=true&format=json", {
    headers: { "accept": "application/json", "authorization": "Bearer " + env.APIFY_TOKEN }
  });
  if (!datasetResponse.ok) return reply({ detail: "Apify finished but its results could not be retrieved." }, 502);
  const raw = await datasetResponse.json().catch(() => null);
  if (!Array.isArray(raw)) return reply({ detail: "Live pricing provider returned an unexpected response." }, 502);
  const results = normalize(raw);
  const fetchedAt = new Date().toISOString();
  await env.DB.prepare("INSERT INTO live_search_cache(query_key,payload,fetched_at) VALUES(?,?,?) ON CONFLICT(query_key) DO UPDATE SET payload=excluded.payload,fetched_at=excluded.fetched_at").bind(cacheKey, JSON.stringify(results), fetchedAt).run();
  return reply({ query: term, source: "Apify Serenido AU Supermarket Prices", fetched_at: fetchedAt, cached: false, results });(x.onSpecial),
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
