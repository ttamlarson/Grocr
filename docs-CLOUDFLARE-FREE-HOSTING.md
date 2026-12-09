# Grocr free Cloudflare hosting

Grocr's hosted API runs as a Cloudflare Pages Function and stores application data in Cloudflare D1. This keeps the existing Pages PWA URL and avoids Render billing.

## Resources
- Pages project: `grocr` (`https://grocr.pages.dev`)
- D1 database: `grocr-db`
- Pages Function D1 binding: `DB`
- Pages Function secret: `JWT_SECRET`

## Setup
1. Create the D1 database in the Cloudflare account.
2. Apply `migrations/cloudflare/0001_initial.sql` to the database.
3. Bind the D1 database to both production and preview Pages Functions as `DB`.
4. Add a randomly generated `JWT_SECRET` as a Pages secret for production and preview.
5. Deploy the Git branch to Pages and check `/health`.

## API
The Pages Function implements the existing FastAPI-compatible routes used by the PWA: authentication, products, listings, prices, CSV import, product history, basket, basket optimisation, watchlist, dashboard and connector status.

## Data-source limitation
No Woolworths, Coles or Aldi live feed is configured. The app only accepts permitted CSV/manual imports until a data provider or retailer gives written rights for the intended use. Do not scrape or bypass access controls.

## Security and operations
- Passwords use PBKDF2-HMAC-SHA256 (310,000 iterations) with per-user random salts.
- Sessions are HS256 JWTs with a seven-day expiry.
- Keep `JWT_SECRET` in Pages environment secrets, never in Git.
- Free-tier quotas and limits apply. Monitor usage; this setup is designed to avoid paid infrastructure, not to guarantee unlimited free service.
- Before wider public launch, add rate limiting, email verification, password reset, backups/export procedures and abuse monitoring.
- Existing local FastAPI development remains supported.
