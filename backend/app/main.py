import csv, io
from datetime import datetime, timezone
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_, desc
import jwt
from jwt import InvalidTokenError
from .db import Base, engine, get_db
from .models import User, Product, Listing, PriceObservation, ShoppingList, BasketItem, WatchlistItem
from .schemas import AuthIn, ProductIn, ListingIn, PriceIn, BasketIn, WatchIn
from .security import hash_password, verify_password, create_token
from .config import settings
from .services.pricing import unit_price, is_fresh
from .services.optimiser import optimise
from .connectors import connector_statuses

app=FastAPI(title='Grocr API',version='3.0.0',description='Australian grocery price intelligence API. Retailer data must come from authorised sources.')
app.add_middleware(CORSMiddleware,allow_origins=settings.cors_origins,allow_credentials=False,allow_methods=['*'],allow_headers=['*'])
bearer=HTTPBearer(auto_error=False)
def current_user(creds:HTTPAuthorizationCredentials|None=Depends(bearer),db:Session=Depends(get_db)):
    if not creds: raise HTTPException(401,'Sign in required')
    try:
        payload=jwt.decode(creds.credentials,settings.jwt_secret,algorithms=['HS256']); uid=int(payload['sub'])
    except (InvalidTokenError,ValueError,KeyError): raise HTTPException(401,'Invalid or expired session')
    user=db.get(User,uid)
    if not user: raise HTTPException(401,'Account not found')
    return user
def latest_price(db, listing):
    return db.query(PriceObservation).filter_by(listing_id=listing.id).order_by(desc(PriceObservation.observed_at),desc(PriceObservation.id)).first()
def product_json(db,p):
    listings=[]
    for l in p.listings:
        obs=latest_price(db,l)
        listings.append({'listing_id':l.id,'retailer':l.retailer,'store_name':l.store_name,'postcode':l.postcode,'product_url':l.product_url,'price':obs.price if obs else None,'was_price':obs.was_price if obs else None,'verified':obs.verified if obs else False,'source':obs.source if obs else None,'observed_at':obs.observed_at.isoformat() if obs else None,'fresh':is_fresh(obs.observed_at) if obs else False})
    return {'id':p.id,'name':p.name,'brand':p.brand,'barcode':p.barcode,'category':p.category,'size':p.size,'unit':p.unit,'match_group':p.match_group,'unit_prices':{x['retailer']:unit_price(x['price'],p.size,p.unit) for x in listings if x['price'] is not None},'listings':listings}
@app.get('/health')
def health(db:Session=Depends(get_db)):
    from sqlalchemy import text
    db.execute(text('SELECT 1'))
    return {'status':'ok','version':'3.0.0','database':'connected'}
@app.get('/api/connectors/status')
def connectors_status(user:User=Depends(current_user)):
    """Report retailer feed readiness without attempting external access."""
    return [
        {
            'retailer': item.retailer,
            'state': item.state,
            'enabled': item.enabled,
            'authorised_source_configured': item.authorised_source_configured,
            'last_successful_sync': item.last_successful_sync.isoformat() if item.last_successful_sync else None,
            'message': item.message,
        }
        for item in connector_statuses()
    ]

@app.post('/api/auth/register')
def register(data:AuthIn,db:Session=Depends(get_db)):
    email=data.email.lower()
    if db.query(User).filter_by(email=email).first(): raise HTTPException(409,'An account with this email already exists')
    user=User(email=email,password_hash=hash_password(data.password)); db.add(user); db.commit(); db.refresh(user)
    return {'access_token':create_token(user.id),'token_type':'bearer','email':user.email}
@app.post('/api/auth/login')
def login(data:AuthIn,db:Session=Depends(get_db)):
    user=db.query(User).filter_by(email=data.email.lower()).first()
    if not user or not verify_password(data.password,user.password_hash): raise HTTPException(401,'Incorrect email or password')
    return {'access_token':create_token(user.id),'token_type':'bearer','email':user.email}
@app.get('/api/auth/me')
def me(user:User=Depends(current_user)): return {'id':user.id,'email':user.email}
@app.get('/api/products')
def products(q:str='',retailer:str='all',db:Session=Depends(get_db),user:User=Depends(current_user)):
    query=db.query(Product).options(joinedload(Product.listings)).order_by(Product.name)
    if q: query=query.filter(or_(Product.name.ilike(f'%{q}%'),Product.brand.ilike(f'%{q}%'),Product.barcode==q))
    results=query.limit(300).all(); out=[]
    for p in results:
        item=product_json(db,p)
        if retailer.lower()!='all': item['listings']=[x for x in item['listings'] if x['retailer'].lower()==retailer.lower()]
        if retailer.lower()=='all' or item['listings']: out.append(item)
    return out
@app.post('/api/products')
def create_product(data:ProductIn,db:Session=Depends(get_db),user:User=Depends(current_user)):
    if data.barcode:
        existing=db.query(Product).filter_by(barcode=data.barcode).first()
        if existing: return product_json(db,existing)
    p=Product(**data.model_dump()); db.add(p); db.commit(); db.refresh(p); return product_json(db,p)
@app.post('/api/listings')
def create_listing(data:ListingIn,db:Session=Depends(get_db),user:User=Depends(current_user)):
    if data.retailer not in ('Woolworths','Coles','Aldi'): raise HTTPException(400,'Retailer must be Woolworths, Coles or Aldi')
    if not db.get(Product,data.product_id): raise HTTPException(404,'Product not found')
    l=Listing(**data.model_dump()); db.add(l)
    try: db.commit()
    except Exception: db.rollback(); raise HTTPException(409,'This retailer listing already exists')
    db.refresh(l); return {'id':l.id}
@app.post('/api/prices')
def add_price(data:PriceIn,db:Session=Depends(get_db),user:User=Depends(current_user)):
    if not db.get(Listing,data.listing_id): raise HTTPException(404,'Listing not found')
    obs=PriceObservation(**data.model_dump(),observed_at=datetime.now(timezone.utc)); db.add(obs); db.commit(); db.refresh(obs)
    return {'id':obs.id,'observed_at':obs.observed_at.isoformat()}
@app.post('/api/import/csv')
async def import_csv(file:UploadFile=File(...),db:Session=Depends(get_db),user:User=Depends(current_user)):
    if not file.filename or not file.filename.lower().endswith('.csv'):
        raise HTTPException(400,'Upload a CSV file')
    raw_bytes=await file.read(5*1024*1024+1)
    if len(raw_bytes)>5*1024*1024:
        raise HTTPException(413,'CSV file exceeds the 5 MB limit')
    try:
        raw=raw_bytes.decode('utf-8-sig')
    except UnicodeDecodeError:
        raise HTTPException(400,'CSV must use UTF-8 encoding')
    reader=csv.DictReader(io.StringIO(raw)); required={'name','retailer','price'}
    if not reader.fieldnames or not required.issubset(set(reader.fieldnames)):
        raise HTTPException(400,'CSV requires name, retailer and price columns')
    counts={'products_created':0,'listings_created':0,'prices_added':0,'rows_skipped':0}
    for row in reader:
        try:
            retailer=(row.get('retailer') or '').strip()
            name=(row.get('name') or '').strip()
            price=float(row.get('price') or '')
            if retailer not in ('Woolworths','Coles','Aldi') or not name or not (0 < price <= 100000):
                raise ValueError('Invalid retailer, name or price')
            barcode=(row.get('barcode') or '').strip() or None
            retailer_pid=(row.get('retailer_product_id') or '').strip() or None
            store=(row.get('store_name') or '').strip() or None
            postcode=(row.get('postcode') or '').strip() or None
            size=float(row['size']) if (row.get('size') or '').strip() else None
            was=float(row['was_price']) if (row.get('was_price') or '').strip() else None
            if was is not None and was < price: raise ValueError('Was price cannot be below current price')
            with db.begin_nested():
                p=db.query(Product).filter_by(barcode=barcode).first() if barcode else None
                if p and ((size is not None and p.size is not None and abs(size-p.size)>0.0001) or ((row.get('unit') or '').strip() and p.unit and p.unit.lower()!=(row.get('unit') or '').strip().lower())):
                    raise ValueError('Barcode already exists with a conflicting pack size or unit; review product identity')
                if not p:
                    p=Product(name=name,brand=(row.get('brand') or '').strip() or None,barcode=barcode,category=(row.get('category') or '').strip() or None,size=size,unit=(row.get('unit') or '').strip() or None,match_group=(row.get('match_group') or '').strip() or None)
                    db.add(p); db.flush(); counts['products_created']+=1
                q=db.query(Listing).filter_by(product_id=p.id,retailer=retailer)
                if retailer_pid: q=q.filter_by(retailer_product_id=retailer_pid)
                else: q=q.filter_by(store_name=store,postcode=postcode)
                l=q.first()
                if not l:
                    l=Listing(product_id=p.id,retailer=retailer,retailer_product_id=retailer_pid,product_url=(row.get('product_url') or '').strip() or None,store_name=store,postcode=postcode)
                    db.add(l); db.flush(); counts['listings_created']+=1
                source=(row.get('source') or 'manual_csv_import').strip() or 'manual_csv_import'
                verified=(row.get('verified') or '').strip().lower() in ('true','1','yes')
                db.add(PriceObservation(listing_id=l.id,price=price,was_price=was,source=source,verified=verified))
                counts['prices_added']+=1
        except Exception:
            counts['rows_skipped']+=1
    db.commit(); return counts
@app.get('/api/products/{product_id}/history')
def history(product_id:int,db:Session=Depends(get_db),user:User=Depends(current_user)):
    p=db.get(Product,product_id)
    if not p: raise HTTPException(404,'Product not found')
    out=[]
    for l in p.listings:
        for o in db.query(PriceObservation).filter_by(listing_id=l.id).order_by(PriceObservation.observed_at).all(): out.append({'retailer':l.retailer,'price':o.price,'was_price':o.was_price,'verified':o.verified,'source':o.source,'observed_at':o.observed_at.isoformat()})
    return sorted(out,key=lambda x:x['observed_at'])
def get_or_create_list(db,user):
    s=db.query(ShoppingList).filter_by(user_id=user.id).first()
    if not s: s=ShoppingList(user_id=user.id,name='Weekly shop'); db.add(s); db.commit(); db.refresh(s)
    return s
@app.get('/api/basket')
def get_basket(db:Session=Depends(get_db),user:User=Depends(current_user)):
    s=get_or_create_list(db,user); rows=db.query(BasketItem).filter_by(list_id=s.id).all()
    return [{'id':r.id,'product_id':r.product_id,'quantity':r.quantity,'product':product_json(db,db.get(Product,r.product_id))} for r in rows]
@app.post('/api/basket')
def add_basket(data:BasketIn,db:Session=Depends(get_db),user:User=Depends(current_user)):
    if not db.get(Product,data.product_id): raise HTTPException(404,'Product not found')
    s=get_or_create_list(db,user); row=db.query(BasketItem).filter_by(list_id=s.id,product_id=data.product_id).first()
    if row: row.quantity=data.quantity
    else: db.add(BasketItem(list_id=s.id,product_id=data.product_id,quantity=data.quantity))
    db.commit(); return {'ok':True}
@app.delete('/api/basket/{item_id}')
def remove_basket(item_id:int,db:Session=Depends(get_db),user:User=Depends(current_user)):
    s=get_or_create_list(db,user); row=db.query(BasketItem).filter_by(id=item_id,list_id=s.id).first()
    if row: db.delete(row); db.commit()
    return {'ok':True}
@app.delete('/api/basket')
def clear_basket(db:Session=Depends(get_db),user:User=Depends(current_user)):
    s=get_or_create_list(db,user); db.query(BasketItem).filter_by(list_id=s.id).delete(); db.commit(); return {'ok':True}
@app.post('/api/basket/optimise')
def basket_optimise(store_penalty:float=0,db:Session=Depends(get_db),user:User=Depends(current_user)):
    s=get_or_create_list(db,user); rows=db.query(BasketItem).filter_by(list_id=s.id).all(); items=[]
    for r in rows:
        p=db.get(Product,r.product_id); prices={}
        for l in p.listings:
            o=latest_price(db,l)
            if o and is_fresh(o.observed_at): prices[l.retailer]=min(prices.get(l.retailer,float('inf')),o.price)
        items.append({'product_id':p.id,'quantity':r.quantity,'prices':prices})
    return optimise(items,store_penalty)
@app.get('/api/watchlist')
def watchlist(db:Session=Depends(get_db),user:User=Depends(current_user)):
    rows=db.query(WatchlistItem).filter_by(user_id=user.id).all()
    return [{'id':r.id,'product_id':r.product_id,'target_price':r.target_price,'product':product_json(db,db.get(Product,r.product_id))} for r in rows]
@app.post('/api/watchlist')
def watch(data:WatchIn,db:Session=Depends(get_db),user:User=Depends(current_user)):
    if not db.get(Product,data.product_id): raise HTTPException(404,'Product not found')
    row=db.query(WatchlistItem).filter_by(user_id=user.id,product_id=data.product_id).first()
    if row: row.target_price=data.target_price
    else: db.add(WatchlistItem(user_id=user.id,product_id=data.product_id,target_price=data.target_price))
    db.commit(); return {'ok':True}
@app.delete('/api/watchlist/{item_id}')
def unwatch(item_id:int,db:Session=Depends(get_db),user:User=Depends(current_user)):
    row=db.query(WatchlistItem).filter_by(id=item_id,user_id=user.id).first()
    if row: db.delete(row); db.commit()
    return {'ok':True}
@app.get('/api/dashboard')
def dashboard(db:Session=Depends(get_db),user:User=Depends(current_user)):
    products_count=db.query(Product).count(); listings_count=db.query(Listing).count(); obs_count=db.query(PriceObservation).count()
    verified=db.query(PriceObservation).filter_by(verified=True).count()
    return {'products':products_count,'listings':listings_count,'observations':obs_count,'verified_observations':verified,'watchlist_items':db.query(WatchlistItem).filter_by(user_id=user.id).count(),'data_note':'Only fresh observations are used in basket optimisation. Live retailer feeds are not configured. Retailer availability depends on imported or authorised data.'}
