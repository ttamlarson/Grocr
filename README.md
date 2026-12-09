# Grocr V3

A full-stack Australian grocery price intelligence PWA for Woolworths, Coles and Aldi. V3 provides account-based access, a shared product/listing catalogue, price observations and history, CSV ingestion, personal shopping baskets, watchlists, unit-price calculations and a freshness-aware basket optimiser.

## Important retailer-data limitation

No live Woolworths, Coles or Aldi connector is activated. The connector interfaces are intentionally inactive until an authorised API/feed or permitted data arrangement is available. Do not scrape or bypass retailer authentication, CAPTCHA, anti-bot controls or access restrictions. CSV/manual ingestion is supported. Sample data is explicitly unverified and is not live pricing.

## Quick start — Windows PowerShell

1. Extract the ZIP.
2. Open PowerShell in the extracted `Grocr-V3` folder.
3. For the easiest Windows setup, run `powershell -ExecutionPolicy Bypass -File .\START-LOCAL.ps1`. It installs the Python dependencies, applies the database migration, starts the API and PWA in separate windows, and opens Grocr. Or follow the manual steps below.

### Manual local setup

Start the API:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:JWT_SECRET = "replace-with-a-long-random-secret-before-deployment"
alembic upgrade head
uvicorn app.main:app --reload
```

4. Open a second PowerShell window in the project folder and serve the PWA:

```powershell
cd frontend
py -m http.server 8080
```

5. Open `http://127.0.0.1:8080`. The frontend talks to `http://127.0.0.1:8000` by default. API docs: `http://127.0.0.1:8000/docs`.

Create an account using an email address and a password of at least 10 characters. The local start script uses a local-only signing secret. For any persistent deployment, set a strong random `JWT_SECRET`, configure exact CORS origins, use HTTPS and deploy behind a reverse proxy. Do not reuse the local development secret.

## Hosted deployment

A Cloudflare Pages project is configured at [grocr.pages.dev](https://grocr.pages.dev), connected to this repository's `frontend/` directory. The FastAPI API and PostgreSQL deployment blueprint is in `render.yaml`; see [docs-HOSTED-DEPLOYMENT.md](docs-HOSTED-DEPLOYMENT.md). The API URL is configured as `https://grocr-api.onrender.com`. The Render service still needs to be created from the blueprint and health-checked before hosted sign-in/data use will work. The free PostgreSQL blueprint is for smoke testing only and expires; upgrade to persistent storage before storing real user data.

## Docker deployment

Copy `.env.example` to `.env`, set strong unique `POSTGRES_PASSWORD` and `JWT_SECRET` values, and set `CORS_ORIGINS` to the frontend origin. Then run:

```powershell
docker compose up --build -d
```

Frontend: `http://localhost:8080`; API: `http://localhost:8000`; API docs: `http://localhost:8000/docs`.

Use an alphanumeric random database password to avoid URL-encoding issues in the PostgreSQL connection string. The compose file is a self-hosted starting point, not a managed public production service. Put HTTPS/reverse proxy, backups, monitoring and secrets management in place before exposing it publicly.

## CSV format

Required headers: `name,retailer,price`. Optional headers: `brand,barcode,category,size,unit,match_group,was_price,verified,source,product_url,store_name,postcode,retailer_product_id`.

Retailer values must be exactly `Woolworths`, `Coles` or `Aldi`. Prices are AUD. `verified` accepts true/yes/1. A row with a barcode reuses the first matching product. Without a barcode, a new product is created; use verified `match_group` values only when equivalence has been checked. Import observations are timestamped when uploaded.

## Pricing and optimisation rules

- Unit price normalises g→kg and ml→L; each/ea remains per item.
- Product matching prefers exact barcode, then explicit match group. Name-only matches are never automatic.
- Basket optimisation considers the latest observation per retailer listing and ignores observations older than 48 hours.
- Split-basket travel penalty applies for each additional retailer/store. The current optimiser assumes one selected store per retailer; detailed branch-level route planning is not included.
- The `verified` flag records the importer's assertion. The system does not independently verify retailer source authenticity.

## Retailer connector status

The provider-neutral connector contracts and authenticated `GET /api/connectors/status` endpoint are available. Woolworths, Coles and Aldi remain disabled until an authorised feed is configured. See [docs-RETAILER-INTEGRATIONS.md](docs-RETAILER-INTEGRATIONS.md). CSV/manual import remains available.

## API overview

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET/POST /api/products`, `POST /api/listings`, `POST /api/prices`
- `POST /api/import/csv`, `GET /api/products/{id}/history`
- `GET/POST/DELETE /api/basket`, `POST /api/basket/optimise`
- `GET/POST/DELETE /api/watchlist`
- `GET /api/dashboard`, `GET /health`

All `/api/*` endpoints except register/login require a bearer token.

## Tests

```powershell
cd backend
pip install -r requirements-dev.txt
$env:PYTHONPATH = "."
pytest -q
```

## Known limitations before a true public production launch

- No authorised live retailer feeds are configured.
- No push/email notification delivery service is configured; watchlists and target prices are persisted but notifications are not dispatched.
- Product catalogue and retailer listings are shared across accounts; baskets and watchlists are private to each account.
- Alembic migration `0001_initial_schema` creates the initial schema. Review future migrations before applying them to production.
- No password reset, email verification, rate limiting, admin moderation, managed secrets, automated backups or monitoring are included.
- The current optimiser applies a retailer-level extra-store penalty; it is not a geographic route planner and does not model stock availability, delivery fees, loyalty pricing or substitutions.
