(() => {
  const query = document.getElementById("query");
  if (!query) return;
  const button = document.createElement("button");
  button.id = "liveSearch";
  button.type = "button";
  button.textContent = "Search live supermarket prices";
  button.style.marginTop = "10px";
  const output = document.createElement("div");
  output.id = "liveResults";
  output.className = "cards";
  output.style.marginTop = "16px";
  query.insertAdjacentElement("afterend", button);
  button.insertAdjacentElement("afterend", output);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const aud = n => new Intl.NumberFormat("en-AU", { style:"currency", currency:"AUD" }).format(n);
  button.addEventListener("click", async () => {
    const q = query.value.trim();
    if (q.length < 2) { output.textContent = "Enter a product to search."; return; }
    button.disabled = true; button.textContent = "Checking Woolworths, Coles and Aldi…";
    output.textContent = "Fetching current listings. This can take a few seconds.";
    try {
      const response = await fetch((window.GI_API || "") + "/api/live/search?q=" + encodeURIComponent(q), {
        headers: { Authorization: "Bearer " + (localStorage.getItem("gi_token") || "") }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Live search failed");
      const rows = data.results || [];
      const meta = document.createElement("p");
      meta.className = "muted";
      meta.textContent = "Source: " + data.source + " · Retrieved " + new Date(data.fetched_at).toLocaleString("en-AU") + (data.cached ? " · cached for 15 minutes" : " · live request");
      output.replaceChildren(meta);
      if (!rows.length) { const empty = document.createElement("p"); empty.className = "empty"; empty.textContent = "No matching products returned for this search."; output.append(empty); return; }
      const cards = rows.map(x => {
        const card = document.createElement("article"); card.className = "card";
        const special = x.on_special ? " · SPECIAL" + (x.special_label ? " — " + x.special_label : "") : "";
        const unit = x.unit_price_text || (x.unit_price != null ? aud(x.unit_price) + " / " + (x.unit || "unit") : "");
        card.innerHTML = '<div><h3>' + esc(x.name) + '</h3><p class="muted">' + esc(x.brand || "") + (x.size ? " · " + esc(x.size) : "") + '</p><p><b>' + aud(x.price) + '</b>' + (x.was_price ? ' <s>' + aud(x.was_price) + '</s>' : '') + esc(special) + '</p><p class="muted">' + esc(x.retailer) + (unit ? " · " + esc(unit) : "") + '</p></div>';
        try {
          const link = new URL(x.product_url);
          const trustedRetailer = ["woolworths.com.au", "coles.com.au", "aldi.com.au"].some(domain => link.hostname === domain || link.hostname.endsWith("." + domain));
          if (link.protocol === "https:" && trustedRetailer) {
            const anchor = document.createElement("a");
            anchor.href = link.href;
            anchor.target = "_blank";
            anchor.rel = "noopener noreferrer";
            anchor.textContent = "View retailer listing";
            card.append(anchor);
          }
        } catch { /* Ignore malformed or untrusted product URLs. */ }
        return card;
      });
      cards.forEach(c => output.append(c));
    } catch (error) { output.textContent = error.message; }
    finally { button.disabled = false; button.textContent = "Search live supermarket prices"; }
  });
})();