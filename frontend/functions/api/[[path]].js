const ALLOWED_RETAILERS = new Set(["Woolworths", "Coles", "Aldi", "Spudshed"]);
const CORS_ORIGIN = "https://grocr.pages.dev";
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });
const fail = (status, detail) => json({ detail }, status);
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const enc = new TextEncoder();
const dec = new TextDecoder();
const nowIso = () => new Date().toISOString();
const num = (v, fallback = null) => v === "" || v === null || v === undefined ? fallback : Number(v);
const clean = (v) => typeof v === "string" && v.trim() ? v.trim() : null;
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
  return Array.from(salt).map(x => x.toString(16).padStart(2, "0")).join("") + ":" + Array.from(new Uint8Array(bits)).map(x => x.toString(16).padStart(2, "0")).join("");
}
async function verifyPassword(password, stored) {
  try {
    const [saltHex, expected] = stored.split(":");
    if (!saltHex || !expected) return false;
    const salt = Uint8Array.from(saltHex.match(/.{2}/g).map(x => parseInt(x, 16)));
    const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
    const actual = Array.from(new Uint8Array(bits)).map(x => x.toString(16).padStart(2, "0")).join("");
    if(actual.length!==expected.length)return false;let diff=0;for(let i=0;i<actual.length;i++)diff|=actual.charCodeAt(i)^expected.charCodeAt(i);return diff===0;
  } catch { return false; }
}
async function jwtSign(userId, secret) {
  const header = b64u(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = b64u(enc.encode(JSON.stringify({ sub: String(userId), exp: Math.floor(Date.now()/1000) + 604800 })));
  const data = header + "." + payload;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return data + "." + b64u(sig);
}
async function jwtVerify(token, secret) {
  try {
    const [h,p,s] = token.split(".");
    if (!h || !p || !s) return null;
    const header = JSON.parse(dec.decode(unb64u(h)));
    const payload = JSON.parse(dec.decode(unb64u(p)));
    if (header.alg !== "HS256" || !payload.sub || payload.exp < Date.now()/1000) return null;
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, unb64u(s), enc.encode(h + "." + p));
    return valid ? Number(payload.sub) : null;
  } catch { return null; }
}
function parseCsv(text) {
  const rows=[]; let row=[], field="", quoted=false;
  for (let i=0;i<text.length;i++) {
    const c=text[i];
    if (quoted) { if(c === '"' && text[i+1] === '"'){field+='"';i++;} else if(c === '"') quoted=false; else field+=c; }
    else if(c === '"' && field === "") quoted=true;
    else if(c === ","){row.push(field);field="";}
    else if(c === "\n"){row.push(field.replace(/\r$/,""));rows.push(row);row=[];field="";}
    else field+=c;
  }
  if(field.length || row.length){row.push(field.replace(/\r$/,""));rows.push(row);}
  if(!rows.length) return [];
  const headers=rows.shift().map(x=>x.trim());
  return rows.filter(r=>r.some(x=>x.trim())).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i] ?? ""])));
}
function unitPrice(price,size,unit) {
  if(!size || size<=0 || !unit) return null;
  const u=String(unit).toLowerCase().trim(), factors={g:1000,kg:1,ml:1000,l:1,each:1,ea:1};
  return factors[u] ? Math.round((price/(size/factors[u]))*10000)/10000 : null;
}
function fresh(iso) { const age=Date.now()-new Date(iso).getTime(); return age>=0 && age<=48*3600*1000; }
async function productJson(db,p) {
  const {results=[]}=await db.prepare(`SELECT l.id AS listing_id,l.retailer,l.store_name,l.postcode,l.product_url,o.price,o.was_price,o.verified,o.source,o.observed_at
    FROM listings l LEFT JOIN price_observations o ON o.id=(SELECT id FROM price_observations WHERE listing_id=l.id ORDER BY observed_at DESC,id DESC LIMIT 1)
    WHERE l.product_id=? ORDER BY l.retailer,l.store_name`).bind(p.id).all();
  const listings=results.map(l=>({...l,verified:!!l.verified,fresh:l.observed_at ? fresh(l.observed_at) : false}));
  const unit_prices={}; for(const l of listings) if(l.price!==null) unit_prices[l.retailer]=unitPrice(l.price,p.size,p.unit);
  return {...p,unit_prices,listings};
}
async function getUser(req, env) {
  const auth=req.headers.get("authorization")||"";
  const token=auth.startsWith("Bearer ")?auth.slice(7):"";
  const id=await jwtVerify(token,env.JWT_SECRET);
  if(!id) return null;
  return await env.DB.prepare("SELECT id,email FROM users WHERE id=?").bind(id).first();
}
async function getList(db,userId) {
  let s=await db.prepare("SELECT id FROM shopping_lists WHERE user_id=? ORDER BY id LIMIT 1").bind(userId).first();
  if(!s){const r=await db.prepare("INSERT INTO shopping_lists(user_id,name) VALUES(?,?)").bind(userId,"Weekly shop").run();s={id:r.meta.last_row_id};}
  return s.id;
}
async function handle(req, env) {
  if(!env.DB || !env.JWT_SECRET) return fail(503,"Grocr API is not configured");
  const url=new URL(req.url), path=url.pathname.replace(/\/+$/,"") || "/";
  const method=req.method.toUpperCase(), db=env.DB;
  if(path==="/health" && method==="GET") {
    await db.prepare("SELECT 1").first();
    return json({status:"ok",version:"3.1.0",database:"connected",hosting:"cloudflare-free"});
  }
  if(path==="/api/auth/register" && method==="POST" || path==="/api/auth/login" && method==="POST") {
    const data=await req.json().catch(()=>null);
    if(!data || typeof data.email!=="string" || typeof data.password!=="string") return fail(422,"Email and password are required");
    const email=data.email.trim().toLowerCase(), password=data.password;
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(422,"Enter a valid email address");
    if(password.length<10 || password.length>128) return fail(422,"Password must be between 10 and 128 characters");
    if(path.endsWith("register")) {
      const existing=await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
      if(existing) return fail(409,"An account with this email already exists");
      let hash;
      try {
        hash=await hashPassword(password);
      } catch (error) {
        console.error("Grocr password hashing failed", { name:error?.name || "Error", message:String(error?.message || "unknown").slice(0,160) });
        return fail(503,"Account security service is temporarily unavailable. Please try again shortly.");
      }
      try {
        const created=await db.prepare("INSERT INTO users(email,password_hash) VALUES(?,?)").bind(email,hash).run();
        const id=created.meta.last_row_id;
        return json({access_token:await jwtSign(id,env.JWT_SECRET),token_type:"bearer",email});
      } catch (error) {
        if (String(error?.message || "").toLowerCase().includes("unique")) return fail(409,"An account with this email already exists");
        console.error("Grocr account database insert failed", { name:error?.name || "Error", message:String(error?.message || "unknown").slice(0,160) });
        return fail(500,"Account could not be created. Please try again shortly.");
      }
    }
    const user=await db.prepare("SELECT id,email,password_hash FROM users WHERE email=?").bind(email).first();
    if(!user || !(await verifyPassword(password,user.password_hash))) return fail(401,"Incorrect email or password");
    return json({access_token:await jwtSign(user.id,env.JWT_SECRET),token_type:"bearer",email:user.email});
  }
  const user=await getUser(req,env);
  if(!user) return fail(401,"Sign in required");
  if(path==="/api/auth/me" && method==="GET") return json({id:user.id,email:user.email});
  if(path==="/api/connectors/status" && method==="GET") return json(["Woolworths","Coles","Aldi","Spudshed"].map(retailer=>({retailer,state:"pending_authorisation",enabled:false,authorised_source_configured:false,last_successful_sync:null,message:retailer==="Spudshed"?"Authorised Spudshed feed pending. Permitted Spudshed catalogue CSV imports are supported.":"No authorised retailer feed is configured. Import permitted CSV data instead."})));
  if(path==="/api/dashboard" && method==="GET") {
    const [p,l,o,v,w]=await Promise.all([
      db.prepare("SELECT COUNT(*) n FROM products").first(),db.prepare("SELECT COUNT(*) n FROM listings").first(),
      db.prepare("SELECT COUNT(*) n FROM price_observations").first(),db.prepare("SELECT COUNT(*) n FROM price_observations WHERE verified=1").first(),
      db.prepare("SELECT COUNT(*) n FROM watchlist_items WHERE user_id=?").bind(user.id).first()
    ]);
    return json({products:p.n,listings:l.n,observations:o.n,verified_observations:v.n,watchlist_items:w.n,data_note:"Only fresh observations are used in basket optimisation. Live retailer feeds are not configured."});
  }
  if(path==="/api/products" && method==="GET") {
    const q=url.searchParams.get("q")||"", retailer=url.searchParams.get("retailer")||"all";
    const rows=await db.prepare("SELECT * FROM products WHERE (?='' OR name LIKE '%'||?||'%' OR coalesce(brand,'') LIKE '%'||?||'%' OR barcode=?) ORDER BY name LIMIT 300").bind(q,q,q,q).all();
    const out=[];
    for(const p of rows.results||[]){const item=await productJson(db,p);if(retailer.toLowerCase()!=="all") item.listings=item.listings.filter(x=>x.retailer.toLowerCase()===retailer.toLowerCase());if(retailer.toLowerCase()==="all"||item.listings.length)out.push(item);}
    return json(out);
  }
  if(path==="/api/products" && method==="POST") {
    const d=await req.json().catch(()=>null);if(!d || typeof d.name!=="string" || !d.name.trim())return fail(422,"Product name is required");
    if(d.barcode){const old=await db.prepare("SELECT * FROM products WHERE barcode=? LIMIT 1").bind(d.barcode).first();if(old)return json(await productJson(db,old));}
    const r=await db.prepare("INSERT INTO products(name,brand,barcode,category,size,unit,match_group) VALUES(?,?,?,?,?,?,?)").bind(d.name.trim(),clean(d.brand),clean(d.barcode),clean(d.category),num(d.size),clean(d.unit),clean(d.match_group)).run();
    return json(await productJson(db,await db.prepare("SELECT * FROM products WHERE id=?").bind(r.meta.last_row_id).first()),201);
  }
  if(path==="/api/listings" && method==="POST") {
    const d=await req.json().catch(()=>null);if(!d || !ALLOWED_RETAILERS.has(d.retailer))return fail(400,"Retailer must be Woolworths, Coles, Aldi or Spudshed");
    if(!(await db.prepare("SELECT id FROM products WHERE id=?").bind(d.product_id).first()))return fail(404,"Product not found");
    try{const r=await db.prepare("INSERT INTO listings(product_id,retailer,retailer_product_id,product_url,store_name,postcode) VALUES(?,?,?,?,?,?)").bind(d.product_id,d.retailer,clean(d.retailer_product_id),clean(d.product_url),clean(d.store_name),clean(d.postcode)).run();return json({id:r.meta.last_row_id},201);}catch{return fail(409,"This retailer listing already exists");}
  }
  if(path==="/api/prices" && method==="POST") {
    const d=await req.json().catch(()=>null);if(!d || !(Number(d.price)>0))return fail(422,"A valid price is required");
    if(!(await db.prepare("SELECT id FROM listings WHERE id=?").bind(d.listing_id).first()))return fail(404,"Listing not found");
    const r=await db.prepare("INSERT INTO price_observations(listing_id,price,was_price,source,verified,observed_at) VALUES(?,?,?,?,?,?)").bind(d.listing_id,Number(d.price),num(d.was_price),clean(d.source)||"manual_import",d.verified?1:0,nowIso()).run();
    return json({id:r.meta.last_row_id,observed_at:nowIso()},201);
  }
  if(path==="/api/import/csv" && method==="POST") {
    const form=await req.formData(), file=form.get("file");
    if(!file || typeof file.text!=="function" || !String(file.name||"").toLowerCase().endsWith(".csv"))return fail(400,"Upload a CSV file");
    if(file.size>5*1024*1024)return fail(413,"CSV file exceeds the 5 MB limit");
    const raw=(await file.text()).replace(/^\uFEFF/,""), rows=parseCsv(raw);
    if(!rows.length || !["name","retailer","price"].every(k=>Object.hasOwn(rows[0],k)))return fail(400,"CSV requires name, retailer and price columns");
    const counts={products_created:0,listings_created:0,prices_added:0,rows_skipped:0};
    for(const row of rows){
      try{
        const retailer=clean(row.retailer),name=clean(row.name),price=Number(row.price),barcode=clean(row.barcode),retailerPid=clean(row.retailer_product_id),store=clean(row.store_name),postcode=clean(row.postcode),size=num(row.size),was=num(row.was_price);
        if(!ALLOWED_RETAILERS.has(retailer)||!name||!(price>0&&price<=100000)||(was!==null&&was<price))throw Error("invalid row");
        let p=barcode?await db.prepare("SELECT * FROM products WHERE barcode=? LIMIT 1").bind(barcode).first():null;
        if(p && ((size!==null&&p.size!==null&&Math.abs(size-p.size)>0.0001)||(clean(row.unit)&&p.unit&&p.unit.toLowerCase()!==clean(row.unit).toLowerCase())))throw Error("barcode mismatch");
        if(!p){const r=await db.prepare("INSERT INTO products(name,brand,barcode,category,size,unit,match_group) VALUES(?,?,?,?,?,?,?)").bind(name,clean(row.brand),barcode,clean(row.category),size,clean(row.unit),clean(row.match_group)).run();p=await db.prepare("SELECT * FROM products WHERE id=?").bind(r.meta.last_row_id).first();counts.products_created++;}
        let l=retailerPid?await db.prepare("SELECT * FROM listings WHERE product_id=? AND retailer=? AND retailer_product_id=?").bind(p.id,retailer,retailerPid).first():await db.prepare("SELECT * FROM listings WHERE product_id=? AND retailer=? AND retailer_product_id IS NULL AND ifnull(store_name,'')=ifnull(?,'') AND ifnull(postcode,'')=ifnull(?,'')").bind(p.id,retailer,store,postcode).first();
        if(!l){const r=await db.prepare("INSERT INTO listings(product_id,retailer,retailer_product_id,product_url,store_name,postcode) VALUES(?,?,?,?,?,?)").bind(p.id,retailer,retailerPid,clean(row.product_url),store,postcode).run();l={id:r.meta.last_row_id};counts.listings_created++;}
        await db.prepare("INSERT INTO price_observations(listing_id,price,was_price,source,verified,observed_at) VALUES(?,?,?,?,?,?)").bind(l.id,price,was,clean(row.source)||"manual_csv_import",/^(true|1|yes)$/i.test(row.verified||"")?1:0,nowIso()).run();counts.prices_added++;
      }catch{counts.rows_skipped++;}
    }
    return json(counts);
  }
  let m=path.match(/^\/api\/products\/(\d+)\/history$/);
  if(m && method==="GET") {
    const p=await db.prepare("SELECT id FROM products WHERE id=?").bind(Number(m[1])).first();if(!p)return fail(404,"Product not found");
    const r=await db.prepare("SELECT l.retailer,o.price,o.was_price,o.verified,o.source,o.observed_at FROM listings l JOIN price_observations o ON o.listing_id=l.id WHERE l.product_id=? ORDER BY o.observed_at").bind(p.id).all();
    return json((r.results||[]).map(x=>({...x,verified:!!x.verified})));
  }
  if(path==="/api/basket" && method==="GET") {
    const list=await getList(db,user.id),r=await db.prepare("SELECT b.id AS basket_item_id,b.product_id,b.quantity,p.* FROM basket_items b JOIN products p ON p.id=b.product_id WHERE b.list_id=? ORDER BY b.id").bind(list).all();
    const out=[];for(const x of r.results||[]){const {basket_item_id,product_id,quantity,...p}=x;out.push({id:basket_item_id,product_id,quantity,product:await productJson(db,p)});}return json(out);
  }
  if(path==="/api/basket" && method==="POST") {
    const d=await req.json().catch(()=>null);if(!d || !Number.isInteger(Number(d.product_id))||!Number.isInteger(Number(d.quantity||1))||Number(d.quantity||1)<1||Number(d.quantity||1)>999)return fail(422,"Invalid basket item");
    if(!(await db.prepare("SELECT id FROM products WHERE id=?").bind(d.product_id).first()))return fail(404,"Product not found");
    const list=await getList(db,user.id);await db.prepare("INSERT INTO basket_items(list_id,product_id,quantity) VALUES(?,?,?) ON CONFLICT(list_id,product_id) DO UPDATE SET quantity=excluded.quantity").bind(list,d.product_id,d.quantity||1).run();return json({ok:true});
  }
  if(path==="/api/basket" && method==="DELETE") {const list=await getList(db,user.id);await db.prepare("DELETE FROM basket_items WHERE list_id=?").bind(list).run();return json({ok:true});}
  m=path.match(/^\/api\/basket\/(\d+)$/);
  if(m && method==="DELETE"){const list=await getList(db,user.id);await db.prepare("DELETE FROM basket_items WHERE id=? AND list_id=?").bind(Number(m[1]),list).run();return json({ok:true});}
  if(path==="/api/basket/optimise" && method==="POST") {
    const list=await getList(db,user.id),rows=await db.prepare("SELECT b.product_id,b.quantity FROM basket_items b WHERE b.list_id=?").bind(list).all(),items=[];
    for(const row of rows.results||[]){const ps=await db.prepare("SELECT l.retailer,o.price,o.observed_at FROM listings l JOIN price_observations o ON o.id=(SELECT id FROM price_observations WHERE listing_id=l.id ORDER BY observed_at DESC,id DESC LIMIT 1) WHERE l.product_id=?").bind(row.product_id).all();const prices={};for(const x of ps.results||[])if(fresh(x.observed_at))prices[x.retailer]=prices[x.retailer]===undefined?x.price:Math.min(prices[x.retailer],x.price);items.push({product_id:row.product_id,quantity:row.quantity,prices});}
    const retailers=["Woolworths","Coles","Aldi","Spudshed"];for(const x of items)for(const r of Object.keys(x.prices))if(!retailers.includes(r))retailers.push(r);
    const totals=Object.fromEntries(retailers.map(r=>[r,0])),coverage=Object.fromEntries(retailers.map(r=>[r,true])),choices=[],stores=new Set();
    for(const item of items){for(const r of retailers){if(item.prices[r]===undefined)coverage[r]=false;else totals[r]+=item.prices[r]*item.quantity;}const available=Object.entries(item.prices);if(available.length){const [retailer,price]=available.sort((a,b)=>a[1]-b[1])[0];totals.split=(totals.split||0)+price*item.quantity;stores.add(retailer);choices.push({product_id:item.product_id,retailer,unit_price:price,quantity:item.quantity});}else choices.push({product_id:item.product_id,retailer:null,unit_price:null,quantity:item.quantity});}
    const penalty=Math.max(0,stores.size-1)*Math.max(0,Number(url.searchParams.get("store_penalty")||0));totals.split=(totals.split||0)+penalty;for(const r of retailers)if(items.length&&!coverage[r])totals[r]=null;
    return json({totals:Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,v===null?null:Math.round(v*100)/100])),store_count:stores.size,store_penalty:Math.round(penalty*100)/100,choices,unpriced_items:choices.filter(x=>!x.retailer).length,partial_split:choices.some(x=>!x.retailer)});
  }
  if(path==="/api/watchlist" && method==="GET") {
    const r=await db.prepare("SELECT w.id AS watchlist_item_id,w.product_id,w.target_price,p.* FROM watchlist_items w JOIN products p ON p.id=w.product_id WHERE w.user_id=? ORDER BY w.id").bind(user.id).all();const out=[];for(const x of r.results||[]){const {watchlist_item_id,product_id,target_price,...p}=x;out.push({id:watchlist_item_id,product_id,target_price,product:await productJson(db,p)});}return json(out);
  }
  if(path==="/api/watchlist" && method==="POST") {
    const d=await req.json().catch(()=>null);if(!d||!Number.isInteger(Number(d.product_id))||(d.target_price!==null&&d.target_price!==undefined&&!(Number(d.target_price)>0)))return fail(422,"Invalid watchlist item");
    if(!(await db.prepare("SELECT id FROM products WHERE id=?").bind(d.product_id).first()))return fail(404,"Product not found");
    await db.prepare("INSERT INTO watchlist_items(user_id,product_id,target_price) VALUES(?,?,?) ON CONFLICT(user_id,product_id) DO UPDATE SET target_price=excluded.target_price").bind(user.id,d.product_id,num(d.target_price)).run();return json({ok:true});
  }
  m=path.match(/^\/api\/watchlist\/(\d+)$/);
  if(m&&method==="DELETE"){await db.prepare("DELETE FROM watchlist_items WHERE id=? AND user_id=?").bind(Number(m[1]),user.id).run();return json({ok:true});}
  return fail(404,"Not found");
}
export async function onRequest(context) {
  const {request,env}=context,origin=request.headers.get("Origin")||"";
  const headers={};
  if(origin===CORS_ORIGIN) {headers["access-control-allow-origin"]=origin;headers["access-control-allow-headers"]="authorization,content-type";headers["access-control-allow-methods"]="GET,POST,DELETE,OPTIONS";headers["vary"]="Origin";}
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
  try {const response=await handle(request,env);const merged=new Headers(response.headers);for(const [k,v] of Object.entries(headers))merged.set(k,v);return new Response(response.body,{status:response.status,headers:merged});}
  catch(e){console.error("Grocr API request failed", { path:new URL(request.url).pathname, method:request.method, name:e?.name || "Error", message:String(e?.message || "unknown").slice(0,160) });return json({detail:"Server error",message:"Request could not be completed"},500,headers);}
}