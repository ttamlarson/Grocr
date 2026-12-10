const enc = new TextEncoder();
const dec = new TextDecoder();
const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function authenticated(request, secret, db) {
  const header=request.headers.get("authorization")||"";
  if(!header.startsWith("Bearer ")) return false;
  try {
    const [h,p,sig]=header.slice(7).split("."),payload=JSON.parse(dec.decode(b64u(p))),head=JSON.parse(dec.decode(b64u(h)));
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
export async function onRequest({request,env}){
 if(request.method!=="GET")return reply({detail:"Method not allowed"},405);
 if(!env.DB||!env.JWT_SECRET||!env.APIFY_TOKEN)return reply({detail:"Live search is not configured."},503);
 if(!await authenticated(request,env.JWT_SECRET,env.DB))return reply({detail:"Sign in required"},401);
 const url=new URL(request.url),runId=url.searchParams.get("runId")||"",term=(url.searchParams.get("q")||"").trim().replace(/\s+/g," ");
 if(!/^[A-Za-z0-9]{10,30}$/.test(runId)||term.length<2||term.length>80)return reply({detail:"Invalid search session."},422);
 let response;
 try{response=await fetch("https://api.apify.com/v2/actor-runs/"+encodeURIComponent(runId),{headers:{authorization:"Bearer "+env.APIFY_TOKEN,accept:"application/json"}});}
 catch{return reply({detail:"Could not check search progress. Please retry."},502);}
 if(!response.ok)return reply({detail:"Could not retrieve Apify search status (HTTP "+response.status+")."},502);
 const payload=await response.json().catch(()=>null),run=payload?.data||payload;
 if(!run?.status)return reply({detail:"Apify returned an invalid run status."},502);
 if(!["SUCCEEDED","FAILED","ABORTED","TIMED-OUT"].includes(run.status)){
  if(run.defaultDatasetId){
   const partialResponse=await fetch("https://api.apify.com/v2/datasets/"+encodeURIComponent(run.defaultDatasetId)+"/items?clean=true&format=json&limit=36",{
    headers:{authorization:"Bearer "+env.APIFY_TOKEN,accept:"application/json"}
   });
   if(partialResponse.ok){
    const partialRaw=await partialResponse.json().catch(()=>null);
    if(Array.isArray(partialRaw)&&partialRaw.length){
     const partialResults=normalize(partialRaw),diagnostics=retailerDiagnostics(partialRaw,partialResults);
     return reply({status:run.status,partial:true,results:partialResults,diagnostics,source:"Apify Cliqto Media AU Supermarket Prices"},202);
    }
   }
  }
  return reply({status:run.status,results:[]},202);
 }
 if(run.status!=="SUCCEEDED")return reply({detail:"The supermarket search did not complete ("+run.status+"). Try again."},502);
 if(!run.defaultDatasetId)return reply({detail:"Apify completed without a result dataset."},502);
 const dr=await fetch("https://api.apify.com/v2/datasets/"+encodeURIComponent(run.defaultDatasetId)+"/items?clean=true&format=json&limit=12",{headers:{authorization:"Bearer "+env.APIFY_TOKEN,accept:"application/json"}});
 if(!dr.ok)return reply({detail:"Search completed, but results could not be downloaded."},502);
 const raw=await dr.json().catch(()=>null);
 if(!Array.isArray(raw))return reply({detail:"Apify returned an unexpected results format."},502);
 const results=normalize(raw),diagnostics=retailerDiagnostics(raw,results),fetchedAt=new Date().toISOString(),key="v3:"+term.toLocaleLowerCase("en-AU");
 await env.DB.prepare("INSERT INTO live_search_cache(query_key,payload,fetched_at) VALUES(?,?,?) ON CONFLICT(query_key) DO UPDATE SET payload=excluded.payload,fetched_at=excluded.fetched_at").bind(key,JSON.stringify(results),fetchedAt).run();
 return reply({status:"SUCCEEDED",query:term,source:"Apify Serenido AU Supermarket Prices",fetched_at:fetchedAt,cached:false,results,diagnostics});
}