# Architecture

- `frontend/`: responsive installable static PWA. It communicates with the API; no catalogue or account data is persisted as a separate browser database. The service worker caches static assets only and never caches API responses.
- `backend/app/main.py`: FastAPI routes, auth dependencies, catalogue ingestion, basket and watchlist operations.
- `backend/app/models.py`: SQLAlchemy persistence models.
- `backend/app/services/`: matching, unit-price normalisation and basket optimisation.
- `backend/app/connectors/`: explicit Woolworths/Coles connector contracts. They remain inactive until an authorised feed is configured.
- `backend/alembic/`: versioned schema migration.
- `docker-compose.yml`: PostgreSQL, API and Nginx frontend for self-hosting.

Catalogue products, retailer listings and price observations are shared catalogue data. User accounts, baskets and watchlists are user-scoped. API endpoints require bearer authentication except health and register/login.
