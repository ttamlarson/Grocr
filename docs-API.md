# API reference

Interactive OpenAPI documentation is served at `/docs`.

| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/health` | Health/version | No |
| POST | `/api/auth/register` | Create account | No |
| POST | `/api/auth/login` | Issue bearer token | No |
| GET | `/api/auth/me` | Current account | Yes |
| GET/POST | `/api/products` | Search/create products | Yes |
| POST | `/api/listings` | Add retailer listing | Yes |
| POST | `/api/prices` | Record price observation | Yes |
| POST | `/api/import/csv` | Import catalogue CSV | Yes |
| GET | `/api/products/{id}/history` | Price history | Yes |
| GET/POST/DELETE | `/api/basket` | Manage basket | Yes |
| POST | `/api/basket/optimise` | Compare retailer/split basket | Yes |
| GET/POST | `/api/watchlist` | Read/add watchlist items | Yes |
| DELETE | `/api/watchlist/{id}` | Remove watchlist item | Yes |
| GET | `/api/dashboard` | Catalogue summary | Yes |

All prices are AUD. The API does not claim to independently verify retailer data. `verified` is a provenance flag supplied by the importer. Basket optimisation uses the latest price observation per listing and ignores observations older than 48 hours.
