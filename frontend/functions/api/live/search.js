const enc=new TextEncoder(),dec=new TextDecoder();
const b64u=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((s.length+3)%4)),c=>c.charCodeAt(0));
async function authenticated(request,secret,db){
 const header=request.headers.get("authorization")||"";
 if(!header.startsWith("Bearer "))return false;
 try{const [h,p,sig]=header.slice(7).split("."),payload=JSON.parse(dec.decode(b64u(p))),head=JSON.parse(dec.decode(b64u(h)));
  if(head.alg!=="HS256"||!payload.sub||payload.exp<Date.now()/1000)return false;
  const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  return await crypto.subtle.verify("HMAC",key,b64u(sig),enc.encode(h+"."+p))&&!!(await db.prepare("SELECT id FROM users WHERE id=?").bind(Number(payload.sub)).first());
 }catch{return false;}
}
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"private, no-store"}});
function retailerDiagnostics(raw, normalized){
 const key=value=>String(value||"").trim().toLowerCase().replace(/[^a-z]/g,"");
 const counts={Coles:0,Woolworths:0,Aldi:0,Other:0};
 for(const row of (Array.isArray(raw)?raw:[])){
  const v=key(row?.store??row?.retailer??row?.supermarket??row?.chain??row?.storeName??row?.store_name??row?.retailerName??row?.retailer_name);
  if(v.includes("coles"))counts.Coles++;
  else if(v.includes("woolworth"))counts.Woolworths++;
  else if(v.includes("aldi"))counts.Aldi++;
  else counts.Other++;
 }
 const accepted={Coles:0,Woolworths:0,Aldi:0};
 for(const row of (Array.isArray(normalized)?normalized:[])){if(accepted[row.retailer]!==undefined)accepted[row.retailer]++;}
 return {provider_rows:Array.isArray(raw)?raw.length:0,provider_store_counts:counts,accepted_store_counts:accepted,filtered_rows:(Array.isArray(raw)?raw.length:0)-(Array.isArray(normalized)?normalized.length:0)};
}
function normalize(raw){
 const canonicalStore=value=>{
  const s=String(value||"").trim().toLowerCase().replace(/[^a-z]/g,"");
  if(s==="aldi"||s.includes("aldiaustralia"))return "Aldi";
  if(s==="coles"||s.includes("coles"))return "Coles";
  if(s==="woolworths"||s.includes("woolworth"))return "Woolworths";
  return null;
 };
 if(!Array.isArray(raw))return [];
 return raw.map(x=>{
  if(!x||typeof x.name!=="string")return null;
  const retailer=canonicalStore(x.store??x.retailer??x.supermarket??x.chain);
  const price=Number(x.price);
  if(!retailer||!(price>0))return null;
  return {retailer,name:x.name,brand:x.brand||null,size:x.size||null,price,was_price:Number(x.wasPrice??x.was_price)>0?Number(x.wasPrice??x.was_price):null,on_special:Boolean(x.onSpecial??x.on_special),special_label:x.specialLabel||x.special_label||null,unit_price:Number.isFinite(Number(x.pricePerUnit??x.price_per_unit??x.unitPrice??x.unit_price))?Number(x.pricePerUnit??x.price_per_unit??x.unitPrice??x.unit_price):null,unit:x.perUnit||x.unit||x.unitOfMeasure||null,unit_price_text:x.unitPriceText||x.unit_price_text||null,barcode:x.barcode||null,available:x.available??x.inStock??null,product_url:x.productUrl||x.product_url||x.url||null,special_label:x.specialLabel||x.special_label||x.promoText||null,image_url:x.image||x.imageUrl||null};
 }).filter(Boolean);
}
async function getDataset(env,datasetId){
 const response=await fetch("https://api.apify.com/v2/datasets/"+encodeURIComponent(datasetId)+"/items?clean=true&format=json",{headers:{authorization:"Bearer "+env.APIFY_TOKEN,accept:"application/json"}});
 if(!response.ok)return null;
 const raw=await response.json().catch(()=>null);
 return Array.isArray(raw)?raw:null;
}
export async function onRequest({request,env}){
 if(request.method!=="GET")return reply({detail:"Method not allowed"},405);
 if(!env.DB||!env.JWT_SECRET)return reply({detail:"Grocr API is not configured"},503);
 if(!await authenticated(request,env.JWT_SECRET,env.DB))return reply({detail:"Sign in required"},401);
 if(!env.APIFY_TOKEN)return reply({detail:"Live pricing is not configured. Add APIFY_TOKEN in Cloudflare Pages."},503);
 const term=(new URL(request.url).searchParams.get("q")||"").trim().replace(/\\s+/g," ");
 if(term.length<2||term.length>80)return reply({detail:"Search term must be between 2 and 80 characters"},422);
 const cacheKey="v3:"+term.toLocaleLowerCase("en-AU");
 const cached=await env.DB.prepare("SELECT payload,fetched_at FROM live_search_cache WHERE query_key=?").bind(cacheKey).first();
 const cacheAge=cached?Date.now()-Date.parse(cached.fetched_at):Infinity;
 const cachedResults=cached?JSON.parse(cached.payload):null;
 if(cached&&cacheAge<30*60*1000)
  return reply({query:term,source:"Grocr cached retailer results",fetched_at:cached.fetched_at,cached:true,results:cachedResults});
 // Serve recent cached prices immediately while refreshing in the background-facing poll flow.
 const staleResults=cached&&cacheAge<24*60*60*1000?cachedResults:[];
 let upstream;
 try{
  upstream=await fetch("https://api.apify.com/v2/acts/cliqtomedia~au-supermarket-prices/runs?waitForFinish=0&timeout=180&memory=512",{
   method:"POST",headers:{"content-type":"application/json",accept:"application/json",authorization:"Bearer "+env.APIFY_TOKEN},
   body:JSON.stringify({searchTerms:[term],stores:["coles","woolworths","aldi"],maxItems:12})
  });
 }catch{return reply({detail:"Live pricing provider could not be reached. Try again shortly."},502);}
 if(!upstream.ok){
  const status=upstream.status,body=await upstream.text().catch(()=>"");let message=null;
  try{const parsed=JSON.parse(body);message=parsed?.error?.message||parsed?.message||null;}catch{}
  const safe=typeof message==="string"?message.replace(/apify_api_[A-Za-z0-9_-]+/g,"[redacted]").slice(0,220):null;
  if(status===401||status===403)return reply({detail:"Apify rejected the API token. Check that APIFY_TOKEN is valid and active."},502);
  if(status===402)return reply({detail:"Apify account or usage limit requires attention."},503);
  if(status===429)return reply({detail:"Live pricing provider rate limit reached. Try again later."},429);
  return reply({detail:"Apify request failed (HTTP "+status+")."+(safe?" "+safe:"")},status>=500?502:503);
 }
 const payload=await upstream.json().catch(()=>null),run=payload?.data||payload;
 if(!run?.id)return reply({detail:"Apify did not return a valid run identifier."},502);
 if(run.status!=="SUCCEEDED")return reply({query:term,run_id:run.id,status:run.status||"RUNNING",source:"Apify Cliqto Media AU Supermarket Prices",results:staleResults,cached:staleResults.length>0,stale:staleResults.length>0,fetched_at:cached?.fetched_at||null},202);
 if(!run.defaultDatasetId)return reply({detail:"Apify completed without a result dataset."},502);
 const raw=await getDataset(env,run.defaultDatasetId);
 if(!raw)return reply({detail:"Apify finished but its results could not be retrieved."},502);
 const results=normalize(raw),diagnostics=retailerDiagnostics(raw,results),fetchedAt=new Date().toISOString();
 await env.DB.prepare("INSERT INTO live_search_cache(query_key,payload,fetched_at) VALUES(?,?,?) ON CONFLICT(query_key) DO UPDATE SET payload=excluded.payload,fetched_at=excluded.fetched_at").bind(cacheKey,JSON.stringify(results),fetchedAt).run();
 return reply({query:term,source:"Apify Serenido AU Supermarket Prices",fetched_at:fetchedAt,cached:false,results,diagnostics});
}
