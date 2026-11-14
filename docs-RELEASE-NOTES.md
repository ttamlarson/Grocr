# Grocr V3 release notes

## Included in this consolidated build
- Rebranded Grocr PWA with updated app icon, iOS touch icon, manifest and service-worker cache identity.
- FastAPI backend with account registration/login and signed bearer tokens.
- SQLite local development and PostgreSQL Docker Compose deployment scaffold.
- Alembic initial schema migration.
- Shared product/listing catalogue with append-only timestamped price observations.
- CSV import with 5 MB cap, UTF-8 validation, row validation and idempotent listing reuse on repeat imports.
- Product search, price history, unit-price helpers and freshness-aware basket comparison.
- Account-scoped basket and watchlist.
- iPhone/desktop responsive PWA and static asset offline caching.
- Windows PowerShell local-start script and deployment documentation.

## Verification performed for this package
- Backend service tests: 8 passed.
- Python compile check: passed.
- Frontend JavaScript syntax checks: passed.
- Live retailer integration: not available or enabled.

## Explicitly not claimed as production-complete
- No authorised live Woolworths or Coles feeds.
- No automatic price alerts or email/push delivery.
- No store-specific route optimisation, stock availability, loyalty/member pricing or delivery fees.
- Catalogue records are shared across accounts; baskets and watchlists are private.
- No password reset/email verification/rate limiting/admin moderation/managed backup/monitoring included.
- Deployment needs a persistent strong `JWT_SECRET`, HTTPS, restrictive CORS origins, backup and restore procedures before public exposure.
