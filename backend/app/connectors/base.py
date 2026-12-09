"""Provider-neutral retailer integration contracts.

Live integrations must only be implemented against documented, authorised feeds.
This module deliberately contains no retailer website scraping or access-control bypass.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal
from typing import Protocol, runtime_checkable


class ConnectorUnavailableError(RuntimeError):
    """Raised when a retailer has no configured, authorised data source."""


@dataclass(frozen=True)
class RetailerProduct:
    retailer: str
    retailer_product_id: str
    name: str
    barcode: str | None = None
    brand: str | None = None
    category: str | None = None
    size: Decimal | None = None
    unit: str | None = None
    product_url: str | None = None

    def __post_init__(self) -> None:
        if self.retailer not in {"Woolworths", "Coles", "Aldi"}:
            raise ValueError("Unsupported retailer")
        if not self.retailer_product_id.strip() or not self.name.strip():
            raise ValueError("Retailer product ID and name are required")
        if self.size is not None and self.size <= 0:
            raise ValueError("Product size must be positive")


@dataclass(frozen=True)
class RetailerPrice:
    retailer: str
    retailer_product_id: str
    price: Decimal
    observed_at: datetime
    source: str
    currency: str = "AUD"
    was_price: Decimal | None = None
    store_name: str | None = None
    postcode: str | None = None
    verified: bool = False

    def __post_init__(self) -> None:
        if self.retailer not in {"Woolworths", "Coles", "Aldi"}:
            raise ValueError("Unsupported retailer")
        if self.price <= 0:
            raise ValueError("Price must be positive")
        if self.was_price is not None and self.was_price < self.price:
            raise ValueError("Was price cannot be lower than current price")
        if self.currency != "AUD":
            raise ValueError("Only AUD prices are currently supported")
        if self.observed_at.tzinfo is None:
            raise ValueError("observed_at must be timezone-aware")
        if not self.source.strip():
            raise ValueError("Price source is required")


@dataclass(frozen=True)
class ConnectorStatus:
    retailer: str
    state: str
    enabled: bool
    authorised_source_configured: bool
    last_successful_sync: datetime | None
    message: str


@runtime_checkable
class RetailerConnector(Protocol):
    retailer_name: str

    def status(self) -> ConnectorStatus:
        ...

    def fetch_catalogue(self, **kwargs) -> list[RetailerProduct]:
        """Fetch normalised catalogue rows from an authorised source."""
        ...

    def fetch_prices(self, **kwargs) -> list[RetailerPrice]:
        """Fetch normalised price observations from an authorised source."""
        ...


class DisabledRetailerConnector:
    """Safe default until an authorised feed adapter is configured."""

    def __init__(self, retailer_name: str) -> None:
        if retailer_name not in {"Woolworths", "Coles", "Aldi"}:
            raise ValueError("Unsupported retailer")
        self.retailer_name = retailer_name

    def status(self) -> ConnectorStatus:
        return ConnectorStatus(
            retailer=self.retailer_name,
            state="not_configured",
            enabled=False,
            authorised_source_configured=False,
            last_successful_sync=None,
            message=(
                "No authorised retailer feed is configured. "
                "Use CSV/manual import until an approved source is connected."
            ),
        )

    def fetch_catalogue(self, **kwargs) -> list[RetailerProduct]:
        raise ConnectorUnavailableError(
            f"{self.retailer_name}: no authorised feed configured"
        )

    def fetch_prices(self, **kwargs) -> list[RetailerPrice]:
        raise ConnectorUnavailableError(
            f"{self.retailer_name}: no authorised feed configured"
        )


def utc_now() -> datetime:
    return datetime.now(timezone.utc)
