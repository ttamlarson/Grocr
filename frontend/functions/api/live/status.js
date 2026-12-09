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
function normalize(raw){
 const allowed=new Set(["Woolworths","Coles","ALDI","Aldi"]);
 return raw.filter(x=>x&&allowed.has(x.store)&&typeof x.name==="string"&&Number(x.price)>0).map(x=>({
 retailer:x.store==="ALDI"?"Aldi":x.store,name:x.name,brand:x.brand||null,size:x.size||null,price:Number(x.price),
 was_price:Number(x.wasPrice)>0?Number(x.wasPrice):null,on_special:Boolean(x.onSpecial),special_label:x.specialLabel||null,
 unit_price:Number.isFinite(Number(x.pricePerUnit))?Number(x.pricePerUnit):null,unit:x.perUnit||null,
 unit_price_text:x.unitPriceText||null,barcode:x.barcode||null,available:x.available??null,product_url:x.productUrl||null
 }));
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
   const partialResponse=await fetch("https://api.apify.com/v2/datasets/"+encodeURIComponent(run.defaultDatasetId)+"/items?clean=true&format=json&limit=12",{
    headers:{authorization:"Bearer "+env.APIFY_TOKEN,accept:"application/json"}
   });
   if(partialResponse.ok){
    const partialRaw=await partialResponse.json().catch(()=>null);
    if(Array.isArray(partialRaw)&&partialRaw.length){
     const partialResults=normalize(partialRaw);
     return reply({status:run.status,partial:true,results:partialResults,source:"Apify Serenido AU Supermarket Prices"},202);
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
 const results=normalize(raw),fetchedAt=new Date().toISOString(),key=term.toLocaleLowerCase("en-AU");
 await env.DB.prepare("INSERT INTO live_search_cache(query_key,payload,fetched_at) VALUES(?,?,?) ON CONFLICT(query_key) DO UPDATE SET payload=excluded.payload,fetched_at=excluded.fetched_at").bind(key,JSON.stringify(results),fetchedAt).run();
 return reply({status:"SUCCEEDED",query:term,source:"Apify Serenido AU Supermarket Prices",fetched_at:fetchedAt,cached:false,results});
}