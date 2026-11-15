from datetime import datetime, timezone
from sqlalchemy import String, Float, Integer, Boolean, DateTime, ForeignKey, Text, UniqueConstraint, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .db import Base

def now(): return datetime.now(timezone.utc)
class User(Base):
    __tablename__='users'
    id: Mapped[int]=mapped_column(primary_key=True)
    email: Mapped[str]=mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str]=mapped_column(String(256))
    created_at: Mapped[datetime]=mapped_column(DateTime(timezone=True), default=now)
class Product(Base):
    __tablename__='products'
    id: Mapped[int]=mapped_column(primary_key=True)
    name: Mapped[str]=mapped_column(String(300), index=True)
    brand: Mapped[str|None]=mapped_column(String(160), nullable=True)
    barcode: Mapped[str|None]=mapped_column(String(64), index=True, nullable=True)
    category: Mapped[str|None]=mapped_column(String(100), nullable=True)
    size: Mapped[float|None]=mapped_column(Float, nullable=True)
    unit: Mapped[str|None]=mapped_column(String(16), nullable=True)
    match_group: Mapped[str|None]=mapped_column(String(160), index=True, nullable=True)
    created_at: Mapped[datetime]=mapped_column(DateTime(timezone=True), default=now)
    listings: Mapped[list['Listing']]=relationship(back_populates='product', cascade='all, delete-orphan')
class Listing(Base):
    __tablename__='listings'
    __table_args__=(UniqueConstraint('product_id','retailer','retailer_product_id',name='uq_listing_identity'),)
    id: Mapped[int]=mapped_column(primary_key=True)
    product_id: Mapped[int]=mapped_column(ForeignKey('products.id'), index=True)
    retailer: Mapped[str]=mapped_column(String(32), index=True)
    retailer_product_id: Mapped[str|None]=mapped_column(String(160), nullable=True)
    product_url: Mapped[str|None]=mapped_column(Text, nullable=True)
    store_name: Mapped[str|None]=mapped_column(String(160), nullable=True)
    postcode: Mapped[str|None]=mapped_column(String(12), nullable=True)
    product: Mapped[Product]=relationship(back_populates='listings')
    observations: Mapped[list['PriceObservation']]=relationship(back_populates='listing', cascade='all, delete-orphan')
class PriceObservation(Base):
    __tablename__='price_observations'
    __table_args__=(Index('ix_price_listing_observed','listing_id','observed_at'),)
    id: Mapped[int]=mapped_column(primary_key=True)
    listing_id: Mapped[int]=mapped_column(ForeignKey('listings.id'), index=True)
    price: Mapped[float]=mapped_column(Float)
    was_price: Mapped[float|None]=mapped_column(Float, nullable=True)
    currency: Mapped[str]=mapped_column(String(3), default='AUD')
    source: Mapped[str]=mapped_column(String(100), default='manual_import')
    verified: Mapped[bool]=mapped_column(Boolean, default=False)
    observed_at: Mapped[datetime]=mapped_column(DateTime(timezone=True), default=now, index=True)
    valid_until: Mapped[datetime|None]=mapped_column(DateTime(timezone=True), nullable=True)
    listing: Mapped[Listing]=relationship(back_populates='observations')
class ShoppingList(Base):
    __tablename__='shopping_lists'
    id: Mapped[int]=mapped_column(primary_key=True)
    user_id: Mapped[int]=mapped_column(ForeignKey('users.id'), index=True)
    name: Mapped[str]=mapped_column(String(160), default='Weekly shop')
    created_at: Mapped[datetime]=mapped_column(DateTime(timezone=True), default=now)
class BasketItem(Base):
    __tablename__='basket_items'
    id: Mapped[int]=mapped_column(primary_key=True)
    list_id: Mapped[int]=mapped_column(ForeignKey('shopping_lists.id', ondelete='CASCADE'), index=True)
    product_id: Mapped[int]=mapped_column(ForeignKey('products.id'))
    quantity: Mapped[int]=mapped_column(Integer, default=1)
class WatchlistItem(Base):
    __tablename__='watchlist_items'
    __table_args__=(UniqueConstraint('user_id','product_id',name='uq_watch_user_product'),)
    id: Mapped[int]=mapped_column(primary_key=True)
    user_id: Mapped[int]=mapped_column(ForeignKey('users.id'), index=True)
    product_id: Mapped[int]=mapped_column(ForeignKey('products.id'))
    target_price: Mapped[float|None]=mapped_column(Float, nullable=True)
