export async function onRequest({ env }) {
  try {
    if (!env.DB) return new Response(JSON.stringify({ status: "error", database: "not_configured" }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8" }
    });
    await env.DB.prepare("SELECT 1").first();
    return new Response(JSON.stringify({
      status: "ok",
      version: "3.1.0",
      database: "connected",
      hosting: "cloudflare-free"
    }), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
    });
  } catch {
    return new Response(JSON.stringify({ status: "error", database: "unavailable" }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
    });
  }
}
