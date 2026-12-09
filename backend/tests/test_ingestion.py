from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import Base
from app.connectors.base import RetailerPrice, RetailerProduct
from app.models import Listing, PriceObservation, Product
from app.services.ingestion import ingest_retailer_record


def make_db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    return Session(engine)


def records(*, price="4.50", observed_at=None, barcode="930000000001"):
    observed_at = observed_at or datetime(2026, 12, 10, 4, tzinfo=timezone.utc)
    product = RetailerProduct(
        retailer="Coles",
        retailer_product_id="coles-123",
        name="Full Cream Milk",
        barcode=barcode,
        brand="Example",
        size=Decimal("2"),
        unit="L",
    )
    observation = RetailerPrice(
        retailer="Coles",
        retailer_product_id="coles-123",
        price=Decimal(price),
        observed_at=observed_at,
        source="authorised_test_feed",
        store_name="Perth CBD",
        postcode="6000",
    )
    return product, observation


def test_repeated_ingestion_does_not_duplicate_product_listing_or_price():
    db = make_db()
    product, price = records()
    first = ingest_retailer_record(db, product, price)
    db.commit()
    second = ingest_retailer_record(db, product, price)
    db.commit()

    assert first["product_created"] is True
    assert first["listing_created"] is True
    assert first["observation_created"] is True
    assert second["product_created"] is False
    assert second["listing_created"] is False
    assert second["observation_created"] is False
    assert db.query(Product).count() == 1
    assert db.query(Listing).count() == 1
    assert db.query(PriceObservation).count() == 1
    db.close()


def test_new_price_or_observation_time_is_retained_as_history():
    db = make_db()
    product, first_price = records()
    ingest_retailer_record(db, product, first_price)
    db.commit()

    _, second_price = records(
        price="4.00",
        observed_at=datetime(2026, 12, 10, 5, tzinfo=timezone.utc),
    )
    result = ingest_retailer_record(db, product, second_price)
    db.commit()

    assert result["observation_created"] is True
    assert db.query(PriceObservation).count() == 2
    db.close()


def test_stable_retailer_id_links_a_record_to_existing_product():
    db = make_db()
    product, price = records()
    ingest_retailer_record(db, product, price)
    db.commit()

    # Barcode is absent in the second feed row; stable retailer ID preserves identity.
    second_product = RetailerProduct(
        retailer="Coles",
        retailer_product_id="coles-123",
        name="Milk - updated label",
    )
    second_price = RetailerPrice(
        retailer="Coles",
        retailer_product_id="coles-123",
        price=Decimal("4.50"),
        observed_at=datetime(2026, 12, 10, 6, tzinfo=timezone.utc),
        source="authorised_test_feed",
    )
    result = ingest_retailer_record(db, second_product, second_price)
    db.commit()

    assert result["product_created"] is False
    assert db.query(Product).count() == 1
    assert db.query(Listing).count() == 1
    db.close()


def test_mismatched_product_and_price_ids_are_rejected():
    db = make_db()
    product, price = records()
    invalid_price = RetailerPrice(
        retailer="Coles",
        retailer_product_id="different-id",
        price=Decimal("4.50"),
        observed_at=datetime.now(timezone.utc),
        source="authorised_test_feed",
    )
    try:
        ingest_retailer_record(db, product, invalid_price)
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "IDs must match" in str(exc)
    db.close()
