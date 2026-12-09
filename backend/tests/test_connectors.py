import pytest

from app.connectors import (
    ConnectorUnavailableError,
    RetailerPrice,
    RetailerProduct,
    connector_statuses,
    get_connector,
)


def test_both_retailers_are_disabled_until_authorised_feed_exists():
    statuses = connector_statuses()
    assert [item.retailer for item in statuses] == ["Woolworths", "Coles", "Aldi"]
    assert all(item.enabled is False for item in statuses)
    assert all(item.authorised_source_configured is False for item in statuses)
    assert all(item.state == "not_configured" for item in statuses)


@pytest.mark.parametrize("retailer", ["Woolworths", "Coles", "Aldi"])
def test_disabled_connector_never_attempts_live_access(retailer):
    connector = get_connector(retailer)
    with pytest.raises(ConnectorUnavailableError, match="no authorised feed"):
        connector.fetch_catalogue()
    with pytest.raises(ConnectorUnavailableError, match="no authorised feed"):
        connector.fetch_prices()


def test_aldi_is_a_supported_disabled_retailer():
    status = get_connector("Aldi").status()
    assert status.retailer == "Aldi"
    assert status.state == "not_configured"
    assert status.enabled is False


def test_unknown_retailer_is_rejected():
    with pytest.raises(ValueError, match="Woolworths, Coles or Aldi"):
        get_connector("IGA")


def test_product_contract_requires_identity():
    with pytest.raises(ValueError, match="ID and name"):
        RetailerProduct(retailer="Coles", retailer_product_id="", name="Milk")


def test_price_contract_requires_aud_and_timezone():
    from datetime import datetime
    from decimal import Decimal

    with pytest.raises(ValueError, match="AUD"):
        RetailerPrice(
            retailer="Coles",
            retailer_product_id="123",
            price=Decimal("3.50"),
            observed_at=datetime.now().astimezone(),
            source="authorised_feed",
            currency="USD",
        )
    with pytest.raises(ValueError, match="timezone-aware"):
        RetailerPrice(
            retailer="Coles",
            retailer_product_id="123",
            price=Decimal("3.50"),
            observed_at=datetime(2026, 1, 1),
            source="authorised_feed",
        )


def test_price_contract_rejects_invalid_special_price():
    from datetime import datetime, timezone
    from decimal import Decimal

    with pytest.raises(ValueError, match="Was price"):
        RetailerPrice(
            retailer="Woolworths",
            retailer_product_id="456",
            price=Decimal("5.00"),
            was_price=Decimal("4.00"),
            observed_at=datetime.now(timezone.utc),
            source="authorised_feed",
        )
