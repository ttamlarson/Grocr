"""Retailer connector registry."""
from .base import (
    ConnectorStatus,
    ConnectorUnavailableError,
    DisabledRetailerConnector,
    RetailerConnector,
    RetailerPrice,
    RetailerProduct,
)

_CONNECTORS: dict[str, RetailerConnector] = {
    "Woolworths": DisabledRetailerConnector("Woolworths"),
    "Coles": DisabledRetailerConnector("Coles"),
    "Aldi": DisabledRetailerConnector("Aldi"),
}


def get_connector(retailer: str) -> RetailerConnector:
    try:
        return _CONNECTORS[retailer]
    except KeyError as exc:
        raise ValueError("Retailer must be Woolworths, Coles or Aldi") from exc


def connector_statuses() -> list[ConnectorStatus]:
    return [_CONNECTORS[name].status() for name in ("Woolworths", "Coles", "Aldi")]
