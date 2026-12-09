# Retailer integration framework

Grocr exposes a provider-neutral connector contract in `backend/app/connectors/`.

## Current state

- Woolworths: `not_configured`; live access disabled.
- Coles: `not_configured`; live access disabled.
- Aldi: `not_configured`; live access disabled.
- CSV/manual import remains the supported ingestion path.
- No retailer websites are scraped and no authentication, CAPTCHA, bot protection, or other access controls are bypassed.

The authenticated API endpoint `GET /api/connectors/status` reports each connector's state. A status of `not_configured` is intentional and must not be represented in the UI as live catalogue access.

## Implementing an authorised adapter

An adapter must implement the `RetailerConnector` protocol:

- `status()` returns explicit enablement, source-authorisation, and last-successful-sync metadata.
- `fetch_catalogue()` returns `RetailerProduct` records with stable retailer product IDs.
- `fetch_prices()` returns `RetailerPrice` records with AUD prices, timezone-aware observation timestamps, and source provenance.

Before enabling an adapter, document the feed owner, permission or contract, authentication method, schema/version, rate limits, permitted use, retention constraints, and operational contact. Keep credentials in deployment secrets, never in source control. Add fixture-based contract tests and idempotent persistence before connecting it to the catalogue.

Do not set `verified=True` merely because a row was received. It must reflect a documented verification policy. Preserve the source timestamp rather than replacing it with the ingestion time.

## Safety and rollout

1. Obtain written permission and feed credentials.
2. Implement the adapter in a separate module and keep it disabled by default.
3. Validate payloads and reject unknown retailers, currencies, invalid prices, missing IDs, and naive timestamps.
4. Add deduplication/idempotency and tests before persistence.
5. Enable only in a controlled environment, monitor failures and freshness, and retain CSV fallback.
