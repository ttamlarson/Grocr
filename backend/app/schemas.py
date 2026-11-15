from pydantic import BaseModel, Field, EmailStr
from typing import Optional
class AuthIn(BaseModel): email:EmailStr; password:str=Field(min_length=10,max_length=128)
class ProductIn(BaseModel): name:str=Field(min_length=1,max_length=300); brand:Optional[str]=None; barcode:Optional[str]=None; category:Optional[str]=None; size:Optional[float]=None; unit:Optional[str]=None; match_group:Optional[str]=None
class ListingIn(BaseModel): product_id:int; retailer:str; retailer_product_id:Optional[str]=None; product_url:Optional[str]=None; store_name:Optional[str]=None; postcode:Optional[str]=None
class PriceIn(BaseModel): listing_id:int; price:float=Field(gt=0); was_price:Optional[float]=None; source:str='manual_import'; verified:bool=False
class BasketIn(BaseModel): product_id:int; quantity:int=Field(default=1,ge=1,le=999)
class WatchIn(BaseModel): product_id:int; target_price:Optional[float]=Field(default=None,gt=0)
