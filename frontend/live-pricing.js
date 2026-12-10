(() => {
  const query = document.getElementById("query");
  if (!query) return;
  const button = document.createElement("button");
  button.id = "liveSearch";
  button.type = "button";
  button.textContent = "Search live prices · Coles, Woolworths & Aldi";
  button.style.marginTop = "10px";
  const output = document.createElement("div");
  output.id = "liveResults";
  output.className = "cards";
  output.style.marginTop = "16px";
  query.insertAdjacentElement("afterend", button);
  const spudshedLink = document.createElement("a");
  spudshedLink.href = "https://stores.spudshed.com.au/";
  spudshedLink.target = "_blank";
  spudshedLink.rel = "noopener noreferrer";
  spudshedLink.textContent = "Spudshed stores & online catalogue";
  spudshedLink.style.display = "inline-block";
  spudshedLink.style.marginTop = "8px";
  button.insertAdjacentElement("afterend", spudshedLink);
  const spudshedNote = document.createElement("p");
  spudshedNote.className = "muted";
  spudshedNote.textContent = "Spudshed: authorised live feed pending. You can add permitted Spudshed catalogue prices through CSV import; they will appear in product and basket comparisons.";
  spudshedNote.style.marginTop = "6px";
  spudshedLink.insertAdjacentElement("afterend", spudshedNote);
  spudshedNote.insertAdjacentElement("afterend", output);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const aud = n => new Intl.NumberFormat("en-AU", { style:"currency", currency:"AUD" }).format(n);
  const renderRows = (rows, target) => {
    target.replaceChildren();
    if (!rows.length) { const empty=document.createElement("p"); empty.className="empty"; empty.textContent="No matching products returned for this search."; target.append(empty); return; }
    rows.forEach(x => {
      const card=document.createElement("article"); card.className="card";
      const special=x.on_special ? " · SPECIAL"+(x.special_label ? " — "+x.special_label : "") : "";
      const unit=x.unit_price_text || (x.unit_price!=null ? aud(x.unit_price)+" / "+(x.unit||"unit") : "");
      card.innerHTML='<div><h3>'+esc(x.name)+'</h3><p class="muted">'+esc(x.brand||"")+(x.size?" · "+esc(x.size):"")+'</p><p><b>'+aud(x.price)+'</b>'+(x.was_price?' <s>'+aud(x.was_price)+'</s>':'')+esc(special)+'</p><p class="muted">'+esc(x.retailer)+(unit?" · "+esc(unit):"")+'</p></div>';
      const actions=document.createElement("div"); actions.className="actions";
      const add=document.createElement("button"); add.type="button"; add.textContent="Add to basket";
      add.addEventListener("click",async()=>{
        add.disabled=true; add.textContent="Adding…";
        try {
          const headers={"Content-Type":"application/json",Authorization:"Bearer "+(localStorage.getItem("gi_token")||"")};
          const base=window.GI_API||"";
          const productResponse=await fetch(base+"/api/products",{method:"POST",headers,body:JSON.stringify({name:String(x.name||"").trim(),brand:x.brand||null,size:Number.isFinite(Number(x.size))?Number(x.size):null,unit:x.unit||null,barcode:x.barcode||null,category:x.category||null})});
          const product=await productResponse.json();
          if(!productResponse.ok)throw new Error(product.detail||"Could not save product");
          if(x.product_url&&x.retailer){const listingResponse=await fetch(base+"/api/listings",{method:"POST",headers,body:JSON.stringify({product_id:Number(product.id),retailer:String(x.retailer),product_url:String(x.product_url)})});if(!listingResponse.ok&&listingResponse.status!==409){const listingError=await listingResponse.json().catch(()=>({}));throw new Error(listingError.detail||"Could not save the seller product link")}}
          const basketResponse=await fetch(base+"/api/basket",{method:"POST",headers,body:JSON.stringify({product_id:Number(product.id),quantity:1})});
          const basket=await basketResponse.json();
          if(!basketResponse.ok)throw new Error(basket.detail||"Could not add product to basket");
          if(basket.ok!==true)throw new Error("The server did not confirm the basket update");
          add.textContent="Added ✓";
          const feedback=document.getElementById("basketFeedback"); if(feedback){feedback.textContent="Added "+product.name+" to your basket.";feedback.className="success-message"}
          const basketTab=document.querySelector('[data-tab="basket"]'); if(basketTab)basketTab.click();
        } catch(error) {add.disabled=false;add.textContent="Try again";const feedback=document.getElementById("basketFeedback");if(feedback){feedback.textContent="Could not add item: "+error.message;feedback.className="error-message"}else alert(error.message)}
      });
      actions.append(add); card.append(actions);
      try {
        const link=new URL(x.product_url);
        const trusted=["woolworths.com.au","coles.com.au","aldi.com.au","spudshed.com.au"].some(domain=>link.hostname===domain||link.hostname.endsWith("."+domain));
        if(link.protocol==="https:"&&trusted){const a=document.createElement("a");a.href=link.href;a.target="_blank";a.rel="noopener noreferrer";a.textContent="View retailer listing";card.append(a);}
      } catch {}
      target.append(card);
    });
  };
  button.addEventListener("click", async () => {
    const q = query.value.trim();
    if (q.length < 2) { output.textContent = "Enter a product to search."; return; }
    button.disabled = true; button.textContent = "Searching supermarket prices…";
    output.textContent = "Fetching current listings. This can take a few seconds.";
    try {
      const headers = { Authorization: "Bearer " + (localStorage.getItem("gi_token") || "") };
      const base = window.GI_API || "";
      let response = await fetch(base + "/api/live/search?q=" + encodeURIComponent(q), { headers });
      let data = await response.json();
      if (!response.ok && response.status !== 202) throw new Error(data.detail || "Live search failed");
      if (response.status === 202 && data.run_id) {
        if (Array.isArray(data.results) && data.results.length) { const cachedNote=document.createElement("p"); cachedNote.className="muted"; cachedNote.textContent="Showing recent saved prices while refreshing live listings…"; output.replaceChildren(cachedNote); renderRows(data.results, output); output.prepend(cachedNote); } else output.textContent = "Search started. Checking supermarket results…";
        const runId = data.run_id;
        let completed = false;
        for (let attempt = 0; attempt < 60; attempt++) {
          await new Promise(resolve => setTimeout(resolve, 1500));
          button.textContent = attempt < 10 ? "Searching supermarkets…" : "Still checking listings…";
          response = await fetch(base + "/api/live/status?runId=" + encodeURIComponent(runId) + "&q=" + encodeURIComponent(q), { headers });
          data = await response.json();
          if (response.status === 202) {
            if (Array.isArray(data.results) && data.results.length) {
              const progress=document.createElement("p");
              progress.className="muted";
              progress.textContent=data.results.length+" products found so far — checking remaining listings…";
              output.replaceChildren(progress);
              renderRows(data.results, output);
              output.prepend(progress);
            }
            continue;
          }
          if (!response.ok) throw new Error(data.detail || "Live search failed");
          completed = true;
          break;
        }
        if (!completed) throw new Error("This search is taking longer than expected. Try again shortly; the search may still be running.");
      }
      const rows = data.results || [];
      const meta = document.createElement("p");
      meta.className = "muted";
      const counts=data.diagnostics?.provider_store_counts;
      const countNote=counts ? " · Provider rows — Coles "+counts.Coles+", Woolworths "+counts.Woolworths+", Aldi "+counts.Aldi+", other "+counts.Other : "";
      meta.textContent = "Source: " + data.source +  (data.fetched_at ? " · Retrieved " + new Date(data.fetched_at).toLocaleString("en-AU") : "") + (data.cached ? (data.stale ? " · saved prices, refreshing" : " · cached for 30 minutes") : " · live request") + countNote;
      output.replaceChildren(meta);
      renderRows(rows, output);
      output.prepend(meta);
    } catch (error) { output.textContent = error.message; }
    finally { button.disabled = false; button.textContent = "Search live supermarket prices"; }
  });
})();