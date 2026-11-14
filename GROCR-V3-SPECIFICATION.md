# Grocery Intelligence V3 — Audit and Locked Technical Specification

**Status:** Specification locked for the consolidated V3 build  
**Baseline audited:** `Grocery-Intelligence-V2.zip` (51,108 bytes)  
**Target market:** Australia; initial operational focus Perth, Western Australia  
**Retailers at launch:** Woolworths and Coles  
**Product form:** Installable iPhone/desktop PWA + hosted API + persistent database

## 1. Executive decision

V3 will be built as one integrated release, not as a sequence of patches. The existing V2 frontend is a useful visual prototype and the backend is a useful proof of concept, but neither is production-ready. V3 will retain the dark, responsive PWA direction while replacing the disconnected browser-only data flow with a single API-backed application.

**Non-negotiable data rule:** there will be no automatic retailer scraping or access-control circumvention. No official public Woolworths or Coles third-party developer API was verified during this planning audit. Their published website terms restrict automated retrieval and/or copying of site content. Consequently, the application will support manual/CSV imports and approved licensed/partner feeds. A connector will only be enabled after its source, contract/permission, allowed fields, rate limits, attribution and retention terms are checked. Third-party API vendors are not presumed authorised merely because they sell an API.

## 2. V2 audit findings

### What is present
- Responsive dark PWA shell, manifest, service worker and icons.
- Browser `localStorage` for product rows and basket; CSV import and JSON export.
- FastAPI backend, SQLAlchemy models, SQLite default and PostgreSQL URL support.
- Product/listing/price-observation tables and manual/CSV ingestion endpoints.
- Initial barcode/match-group/name matching and unit-price helper.
- Initial basket optimiser and eight service tests.
- Dockerfile and basic API/architecture documentation.

### Material gaps and defects to correct in V3
1. **Frontend/backend are disconnected.** The PWA uses only `localStorage`; it never calls the API. There is no account or cross-device sync.
2. **No live retailer integrations.** The connector class is only an interface. V2 correctly reports `live_retailer_connectors: false`.
3. **No reliable data-source permission.** Live Woolworths/Coles collection cannot be assumed. Their published terms contain restrictions on automated retrieval/copying. Do not implement scrapers against those sites without express authorisation.
4. **Product identity is under-modelled.** A product has no explicit variant/pack identity, GTIN validation, approval state or matching audit trail. A barcode match should not silently merge conflicting pack/variant records.
5. **Listings are not safely unique.** Re-importing a CSV creates new listings and observations; there is no stable retailer/store/product uniqueness key or idempotent import.
6. **Price provenance is too weak.** Observations lack currency/source type, source reference, store scope, promotion conditions, validity window, retrieval time, freshness policy and audit metadata.
7. **Basket optimiser needs redesign.** It currently treats each retailer's offers as independent totals, does not select a specific store, can apply a single trip penalty inconsistently, and does not model unavailable-at-store, promotion quantity rules, delivery fees or missing items robustly.
8. **Matching helper uses mismatched object attributes.** Its helper expects `name/size/unit`, while persisted Product fields are `canonical_name/size_value/size_unit`; current API does not use the helper to safely create cross-retailer matches.
9. **CSV import is not transactional as a batch.** It commits each row; errors can leave partial imports, and error details are broad exception strings. Add preview/validation and explicit commit.
10. **Schema creation is startup-side-effect code.** `create_all()` runs at import time. V3 needs Alembic migrations and controlled startup.
11. **Security/operations are missing.** No authentication, authorisation, rate limiting, secret management, structured logs, health/readiness split, backup/restore, monitoring or retention policy.
12. **PWA offline behaviour is only an app-shell cache.** It needs clear offline/read-only states and safe handling of unsynced edits; do not claim cloud data is available offline unless cached.
13. **ZIP hygiene:** V2 archive integrity passes, but it includes Python `__pycache__` bytecode. V3 packaging will exclude caches, local databases, virtual environments, secrets and generated test artefacts.

### Audit verification
- ZIP integrity check: PASS.
- Source inventory inspected: frontend JS/HTML/CSS/PWA files, backend models/schemas/API/services/connectors/tests, README and architecture docs.
- Existing V2 test report recorded in its prior delivery: 8 tests passed; this audit did not treat that historical report as a new V3 test run.

## 3. Locked product scope

### Core experience
1. Dashboard: monitored products, basket estimate, latest verified changes, data freshness and import status.
2. Search: search canonical products and retailer listings; filter by retailer/category/brand and sort by shelf price or unit price.
3. Product detail: pack/variant identity, retailer offers, promotion details, source/freshness and price history.
4. Shopping list and basket: quantities, saved lists, substitutions only when explicitly accepted, unavailable items and basket comparison.
5. Optimiser: Woolworths-only, Coles-only and split-shop scenarios; configurable store trip cost; show item-level assignments and savings calculation.
6. Watchlist: target price and percentage-change alerts, with notification preferences.
7. Intelligence: verified price movement, specials, historical trend and data coverage; no unsupported claims such as a promotion being a historical low unless enough history exists.
8. Settings: profile, preferred store locations, currency (AUD), timezone (`Australia/Perth` default), notification preferences, data export and account controls.

### Launch scope
- Woolworths and Coles only.
- Australia-wide-capable data model; Perth is the first configured region.
- User selects or enters store/postcode context. Do not infer exact location or silently assume online and in-store prices are identical.
- iPhone Safari installable PWA and desktop browsers.
- AUD prices, metric pack units and Australian locale.
- One owner account initially, with a data model that supports multiple private users. No public self-service registration in the first release; account provisioning is controlled by the owner/admin.

### Explicitly deferred
- Aldi/IGA/Costco and other retailers.
- Automatic ordering, checkout or retailer account access.
- Meal planning, nutrition recommendations and recipe features.
- Route optimisation using live maps/fuel prices.
- Social sharing/public price crowdsourcing.
- AI-generated product substitutions or claims.

## 4. Locked technical architecture

```text
iPhone / Desktop PWA
        | HTTPS same-origin /api
        v
FastAPI application
  |-- Authentication and user-scoped API
  |-- Product identity and matching review
  |-- Retailer listing and store catalogue
  |-- Price observations and promotion rules
  |-- Basket optimiser and watchlists
  |-- Import preview/commit and connector jobs
        |
        v
PostgreSQL + Alembic migrations
        |
        +---- Scheduled job runner (approved feeds only)
        +---- Notification adapter (opt-in)

Caddy/reverse proxy: HTTPS, static PWA hosting, /api routing
Docker Compose: repeatable deployment
```

### Technology choices
- Frontend: existing vanilla HTML/CSS/JavaScript PWA, refactored into maintainable modules; retain responsive dark styling.
- API: Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.
- Database: PostgreSQL in production; SQLite supported only for local development/tests.
- Migrations: Alembic; no production `create_all()` on import.
- Deployment: Docker Compose with API, PostgreSQL and Caddy/reverse proxy. Host may be any suitable Australian-region or nearby managed VPS/container host; deployment instructions remain provider-neutral until the user selects a host.
- Background work: a separate scheduled worker using a database-backed job table/locking for the initial release; avoid adding Redis/Celery unless actual workload requires it.
- Notifications: adapter interface; web push/email provider configured only after credentials and user opt-in. No credentials committed to Git.
- API: versioned `/api/v1`; OpenAPI generated by FastAPI.
- Time: UTC stored in database; rendered in `Australia/Perth` by default.

## 5. Data model

Required entities:
- `users`, `sessions`/refresh-token records, `user_preferences`.
- `retailers`, `stores`, `store_regions`.
- `canonical_products`, `product_variants`, `barcodes`.
- `retailer_listings` with retailer product ID, canonical variant, URL, retailer/store scope and active status.
- `price_observations` as append-only records: shelf price, unit price, currency, source, source reference, observed/retrieved time, verified flag, store scope and freshness metadata.
- `promotions` and `promotion_conditions` for multi-buy, member-only and date-bounded offers.
- `product_match_candidates` and `match_decisions` with confidence, evidence, reviewer and timestamp.
- `shopping_lists`, `shopping_list_items`, `basket_runs`, `basket_assignments`.
- `watchlists`, `price_alert_rules`, `alert_events`, `notification_preferences`.
- `data_imports`, `import_rows`, `connector_runs`, `audit_events`.

Use decimal/numeric database types for money, not binary floating-point. Store all money as AUD cents or `NUMERIC(12,2)` with explicit currency. Preserve raw source payload only when the source licence permits it and set a retention policy.

## 6. Data-source policy and launch operation

### Initial operating mode
- Manual CSV import and user-supplied price observations are available at launch.
- Imports are clearly labelled with source and import time; default to unverified until reviewed or validated against a permitted source.
- The product UI displays `Verified`, `User supplied`, `Stale` or `Unavailable` status. Never present sample/demo rows as live prices.
- A demo dataset may be included only in a clearly isolated demo mode and must be labelled fictional.

### Automatic feeds
Each connector must implement the common connector contract and pass a source approval checklist before activation:
1. Identify the legal data provider and exact endpoint/feed.
2. Confirm written permission/licence or terms explicitly allowing this use.
3. Confirm commercial/non-commercial scope, caching, retention, redistribution, attribution and display rules.
4. Confirm coverage: retailer, product identifiers, price type, promotions, store/postcode specificity, stock and update cadence.
5. Confirm rate limits, API key handling and support/SLA.
6. Add source-specific tests and a kill switch.

No official public third-party developer API for either retailer was verified in this planning pass. Do not use reverse-engineered endpoints, automated browser scraping, robots/spiders, account cookies or third-party resellers without a documented right to use their feed. A paid third-party data API is a candidate only after its upstream rights and terms are checked.

## 7. Product matching policy

1. Validate GTIN/EAN format and checksum where applicable.
2. Exact barcode is a strong candidate, not permission to merge contradictory pack/variant metadata automatically.
3. Compare brand, product line, flavour/variant, net quantity, unit, pack count and multipack structure.
4. Normalise mass to kg and volume to L for unit-price comparison; keep count-based products separate.
5. Auto-accept only when all identity constraints agree and confidence thresholds are met; otherwise queue for manual review.
6. Record who/what approved each cross-retailer match and allow reversible corrections.
7. Never match different sizes, flavours, formulations, pack counts or retailer-specific bundles merely because names look similar.

## 8. Price and promotion rules

- Keep shelf price, member price, promotional price and unit price as distinct fields/types.
- Record promotion start/end dates and eligibility/quantity conditions.
- A multi-buy offer must be modelled as a basket rule, not divided into a misleading single-item price unless the shopper buys the required quantity.
- Compare equivalent unit measures only; show the basis (`$/kg`, `$/L`, `$/each`).
- Price history is append-only. Corrections create a superseding/audit record rather than silently rewriting history.
- Freshness windows are source-specific and configurable. Stale data is excluded from the default recommendation or shown with a prominent warning.
- Never call a price “live” unless the source is authorised and the observation is within its verified freshness window.

## 9. Basket optimiser rules

- Input includes product variant, quantity, selected store(s), date/context and user-configured trip/delivery costs.
- Compute retailer-only baskets from offers valid for the chosen store and time context.
- Compute split basket using the cheapest valid offer per item, then add one trip cost per distinct store visited (not per product or retailer listing).
- Treat delivery, membership and multi-buy terms explicitly; do not bury them in a generic trip penalty.
- Report unavailable items separately; never substitute an unrelated product silently.
- Show per-item chosen retailer/store/price, source timestamp, subtotal, fees, trip costs and final total.
- Show savings against a clearly named baseline (e.g. cheapest single-store basket), not an ambiguous “you save” number.
- Provide a “minimise trips” preference and a maximum-store-count constraint.

## 10. Security, privacy and operations

- Passwords hashed with a modern password hash (Argon2id); short-lived access tokens and rotated refresh tokens, or secure same-site session cookies.
- HTTPS only in production; secure, HttpOnly, SameSite cookies if cookie sessions are used.
- Every private record is user-scoped and authorised server-side.
- Admin-only account provisioning; rate limiting on authentication/import endpoints.
- Validate uploads by size, encoding, MIME/content and row count; preview before commit; reject malformed rows with safe messages.
- Secrets supplied through environment/host secret storage; `.env.example` contains placeholders only.
- Structured logs, request IDs, readiness/liveness health checks and connector-run audit records.
- Automated PostgreSQL backups and documented restore test.
- Data export and account deletion workflow; retention policy for imported source data.
- No payment data or retailer passwords stored.

## 11. Final build sequence (one release branch)

1. Reconstruct V2 cleanly and remove generated/cache files.
2. Establish shared domain contracts, API versioning and configuration.
3. Implement Alembic migrations and the full relational schema.
4. Implement authentication, user isolation and audit events.
5. Implement canonical products, variants, barcodes and match-review workflow.
6. Implement retailer/store/listing model and idempotent CSV import preview/commit.
7. Implement immutable price observations, freshness and promotion conditions.
8. Implement approved connector framework and source approval documentation; activate only sources actually authorised and configured.
9. Implement product search, details, comparison and price history APIs.
10. Implement basket/list APIs and deterministic optimiser with store and fee rules.
11. Implement watchlists, alert rules, scheduled jobs and notification adapters.
12. Refactor PWA to API-backed views, authentication, sync states and offline read-only behaviour.
13. Implement settings, exports and admin import workflow.
14. Add unit, API, integration, migration, security and browser/PWA regression tests.
15. Build Docker Compose deployment, HTTPS proxy, backup/restore and environment templates.
16. Run clean-machine install and end-to-end acceptance tests.
17. Package one clean GitHub-ready ZIP, release notes and PowerShell deployment guide.

## 12. Release acceptance criteria

V3 is releasable only when:
- A clean install starts from documented commands with no hidden local state.
- Database migrations upgrade a fresh database and an existing supported database.
- User A cannot read or modify User B's lists, alerts or settings.
- CSV import preview is idempotent and a repeated import does not duplicate listings.
- All prices show source, store scope and timestamp/freshness state.
- Unverified/demo data is never represented as live/verified.
- Matching blocks incompatible variants and exposes review decisions.
- Unit price, promotion and basket calculations pass deterministic edge-case tests.
- Optimiser correctly counts distinct store visits and fees and explains every total.
- PWA search, product details, basket, history and watchlist use the API.
- Offline mode clearly distinguishes cached data from current data.
- Backup and restore are tested.
- No secrets, local DBs, caches or virtual environments are included in release ZIP.
- Any automatic feed has documented permission/licence and passing connector tests. If not, V3 launches in clearly labelled manual-import mode.

## 13. Decisions fixed for this build

| Topic | Locked decision |
|---|---|
| Retailers | Woolworths + Coles |
| Initial region | Perth WA; schema supports Australia-wide stores |
| Currency/locale | AUD, `en-AU`, metric units |
| Timezone | `Australia/Perth` default; UTC in storage |
| Frontend | Installable PWA, iPhone + desktop |
| Backend | FastAPI / Python |
| Production database | PostgreSQL |
| Local development | SQLite allowed |
| Migrations | Alembic |
| Deployment bundle | Docker Compose + HTTPS reverse proxy |
| Accounts | Private user-scoped data; owner/admin provisions initial account |
| Data ingestion | CSV/manual at baseline; licensed/authorised connectors only |
| Price truth | Provenance + verification + freshness on every observation |
| Basket | Store-aware optimiser; transparent per-store trip/delivery costs |
| Delivery | One consolidated V3 ZIP and one deployment procedure |

## 14. External dependencies that cannot be manufactured by code

- A documented permitted/licensed data source for Woolworths and Coles automated pricing, if automatic live pricing is required.
- Hosting account/domain and deployment secrets supplied by the owner at deployment time.
- Notification provider credentials if email or push delivery is enabled.
- A chosen initial store/postcode context if store-specific prices are to be validated in production.

These are explicitly surfaced as configuration/approval gates. They will not be hidden behind fake demo data or claims of a complete live integration.

## 15. Source checks

- Woolworths Online Terms and Conditions: https://www.woolworths.com.au/shop/services/terms-and-conditions — restrictions include automated retrieval/indexing and copying/reuse of site materials.
- Coles Website Terms and Conditions: https://www.coles.com.au/important-information/terms/website-terms-conditions — restricts copying/reproducing/distributing site content and imposes use limitations.
- ACCC Supermarkets Inquiry Final Report: https://www.accc.gov.au/system/files/supermarkets-inquiry_1.pdf — discusses online price comparison and references retailer website terms in its analysis.

This specification is an engineering plan, not legal advice. Obtain written permission or qualified advice where a proposed data use is unclear.
