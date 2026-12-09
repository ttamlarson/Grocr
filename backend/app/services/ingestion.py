"""Idempotent persistence for normalised retailer catalogue and price records."""
from __future__ import annotations

from sqlalchemy.orm import Session

from ..connectors.base import RetailerPrice, RetailerProduct
from ..models import Listing, PriceObservation, Product


def ingest_retailer_record(
    db: Session,
    product_data: RetailerProduct,
    price_data: RetailerPrice,
) -> dict[str, int | bool]:
    """Upsert a product/listing and append a price observation only once.

    A source observation is considered identical when listing, source timestamp,
    source label, current price and was-price all match. This makes retries safe.
    The caller owns the surrounding transaction and commit.
    """
    if product_data.retailer != price_data.retailer:
        raise ValueError("Product and price retailer must match")
    if product_data.retailer_product_id != price_data.retailer_product_id:
        raise ValueError("Product and price retailer IDs must match")

    product = None
    if product_data.barcode:
        product = db.query(Product).filter_by(barcode=product_data.barcode).first()

    # A retailer's stable product ID is stronger evidence than a name match.
    listing = (
        db.query(Listing)
        .filter_by(
            retailer=product_data.retailer,
            retailer_product_id=product_data.retailer_product_id,
        )
        .first()
    )
    if product is None and listing is not None:
        product = db.get(Product, listing.product_id)

    product_created = product is None
    if product is None:
        product = Product(
            name=product_data.name,
            brand=product_data.brand,
            barcode=product_data.barcode,
            category=product_data.category,
            size=float(product_data.size) if product_data.size is not None else None,
            unit=product_data.unit,
        )
        db.add(product)
        db.flush()
    else:
        # Enrich only missing catalogue metadata; never silently overwrite identity.
        if not product.brand and product_data.brand:
            product.brand = product_data.brand
        if not product.category and product_data.category:
            product.category = product_data.category
        if product.size is None and product_data.size is not None:
            product.size = float(product_data.size)
        if not product.unit and product_data.unit:
            product.unit = product_data.unit

    listing_created = listing is None
    if listing is None:
        listing = Listing(
            product_id=product.id,
            retailer=product_data.retailer,
            retailer_product_id=product_data.retailer_product_id,
            product_url=product_data.product_url,
            store_name=price_data.store_name,
            postcode=price_data.postcode,
        )
        db.add(listing)
        db.flush()
    else:
        if listing.product_id != product.id:
            # Existing retailer identity is authoritative; use its linked product.
            product = db.get(Product, listing.product_id)
        if not listing.product_url and product_data.product_url:
            listing.product_url = product_data.product_url
        if not listing.store_name and price_data.store_name:
            listing.store_name = price_data.store_name
        if not listing.postcode and price_data.postcode:
            listing.postcode = price_data.postcode

    duplicate = (
        db.query(PriceObservation)
        .filter_by(
            listing_id=listing.id,
            price=float(price_data.price),
            was_price=float(price_data.was_price) if price_data.was_price is not None else None,
            currency=price_data.currency,
            source=price_data.source,
            observed_at=price_data.observed_at,
        )
        .first()
    )
    if duplicate is None:
        db.add(
            PriceObservation(
                listing_id=listing.id,
                price=float(price_data.price),
                was_price=float(price_data.was_price) if price_data.was_price is not None else None,
                currency=price_data.currency,
                source=price_data.source,
                verified=price_data.verified,
                observed_at=price_data.observed_at,
            )
        )

    return {
        "product_id": product.id,
        "listing_id": listing.id,
        "product_created": product_created,
        "listing_created": listing_created,
        "observation_created": duplicate is None,
    }
