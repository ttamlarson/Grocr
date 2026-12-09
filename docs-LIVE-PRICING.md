# Live supermarket pricing (Apify)

Grocr's live-search adapter uses the Serenido AU Supermarket Prices actor on Apify. It searches Woolworths, Coles and ALDI in one run and returns price, was-price, special flag, unit price, barcode, availability and product URL where supplied.

## Free-tier setup

1. Create an Apify account: https://console.apify.com/sign-up
2. Open https://apify.com/serenido/au-supermarket-prices and review the actor's terms and the retailers' applicable terms.
3. Apify currently advertises $5/month in free platform usage; the actor advertises $0.30 per 1,000 returned products plus $0.00005 per run. Confirm current rates in the Apify console before use.
4. Create/copy an Apify API token from https://console.apify.com/settings/integrations.
5. In Cloudflare Pages > grocr > Settings > Variables and Secrets, add production secret `APIFY_TOKEN` with that token. Never put the token in frontend code or Git.
6. Apply migration `migrations/cloudflare/0002_live_search_cache.sql` to `grocr-db`.
7. Deploy the branch containing this feature to the existing `grocr` Pages project.

## Behaviour

- Authenticated endpoint: `GET /api/live/search?q=milk`.
- Calls actor `serenido/au-supermarket-prices` with one search term and at most 20 results per store.
- Caches each search for 15 minutes in D1 to reduce paid/free quota consumption.
- Displays source, retrieval timestamp, special pricing and unit pricing.
- Does not claim data is retailer-authorised or officially endorsed.
- ALDI prices are listed in-store prices; the actor README says ALDI does not sell these products online.
- The actor's default store/location is used. Per-store postcode selection is not currently implemented.
- A live response is an external data observation, not an official price guarantee. Check the retailer listing before purchase.

## Usage and safeguards

Apify's published actor price is usage-based. The platform free allowance may cover initial testing, but is not a guarantee of unlimited free operation. Monitor actor usage and set spend limits in Apify. Do not add paid billing or upgrade plans without explicit approval.

The actor's README says to use public data and follow applicable website terms and laws. This integration does not bypass logins, CAPTCHA or access controls. Before commercial public launch, obtain legal review and confirm the actor's redistribution terms cover displaying/caching results in Grocr.
