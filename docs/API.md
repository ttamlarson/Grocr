# Grocr API reference

Local base URL: `http://127.0.0.1:8000`. Authenticated routes require `Authorization: Bearer <access_token>`.

## Authentication
- `POST /api/auth/register` — create account; email + password (10–128 characters).
- `POST /api/auth/login` — sign in and receive bearer token.
- `GET /api/auth/me` — current account.

## Catalogue and pricing
- `GET /api/products?q=&retailer=` — search shared canonical catalogue; retailer may be `all`, `Woolworths` or `Coles`.
- `POST /api/products` — create canonical product.
- `POST /api/listings` — attach retailer listing to product.
- `POST /api/prices` — append price observation.
- `POST /api/import/csv` — import CSV (maximum 5 MB; UTF-8; multipart field `file`).
- `GET /api/products/{product_id}/history` — append-only price history.
- `GET /api/dashboard` — catalogue and account summary.

CSV requires `name,retailer,price`; optional fields are `brand,barcode,category,size,unit,match_group,was_price,verified,source,product_url,store_name,postcode,retailer_product_id`. Re-imports update the existing matching listing and append a new observation rather than creating a duplicate listing. Exact barcode matching is only a candidate identity signal; verify pack/variant correctness before using match groups.

## Personal shopping
- `GET/POST/DELETE /api/basket` — read, add/update, clear basket.
- `DELETE /api/basket/{item_id}` — remove one item.
- `POST /api/basket/optimise?store_penalty=5` — calculate retailer totals and a split basket. Penalty is an AUD estimate for visiting an additional retailer, not a route calculation.
- `GET/POST /api/watchlist` — read/add or update a watched product.
- `DELETE /api/watchlist/{item_id}` — remove watched product.

## Operations
- `GET /health` — database connectivity check.
- `/docs` — interactive OpenAPI documentation.

All product/listing/price catalogue data is currently shared between registered users. Baskets and watchlists are account-scoped. Do not place private information in catalogue records.
