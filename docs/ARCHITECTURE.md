# Grocr architecture

```text
 iPhone / desktop PWA
        | HTTPS JSON (bearer token)
        v
     FastAPI (/api)
        |-- auth and account-scoped shopping data
        |-- shared canonical product/listing catalogue
        |-- append-only price observations + provenance
        |-- CSV ingestion and product identity helpers
        |-- price history, watchlists and basket optimiser
        v
 PostgreSQL (deployment) / SQLite (local development)
        ^
        `-- authorised connector adapters (inactive until approved)
```

## Runtime
- Frontend: static HTML/CSS/JavaScript PWA, served by Nginx or a local static server.
- API: Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.
- Database: PostgreSQL in Docker; SQLite for local development/tests.
- Schema: Alembic migration `0001_initial_schema`.
- Deployment: Docker Compose scaffold; TLS, backups, monitoring and managed secrets must be configured by the operator.

## Data policy
Every price observation records retailer listing, price, source label, verification assertion and observation timestamp. The `verified` value is an uploader assertion, not independent retailer verification. The optimiser excludes observations older than 48 hours. Demo rows are not live prices. No Woolworths or Coles live connector is active.

## Identity and matching
Exact barcode and explicit match-group signals assist matching but do not prove that pack size, flavour, formulation or multipack structure is equivalent. Name-only matching is not automatic. Manual review is required before grouping ambiguous variants.

## Security boundaries and known scope
Passwords are PBKDF2-SHA256 hashed; access tokens are signed bearer JWTs. A random ephemeral signing key is generated if `JWT_SECRET` is not configured, which means sessions will be invalidated on restart. Set a persistent secret for any deployment. Catalogue records are shared between accounts; basket and watchlist records are scoped to the authenticated account. This is a functional self-hosted baseline, not a fully hardened public SaaS: account recovery, email verification, rate limiting, admin moderation, alert delivery, automated backups and monitoring remain operator/build tasks.

## Retailer integrations
Only connect an API/feed or data source where use, caching, retention, redistribution and attribution are authorised. No automated scraping, login-cookie reuse, CAPTCHA bypass or anti-bot circumvention is implemented.
