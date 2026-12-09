# Idempotent retailer price ingestion

The service in `backend/app/services/ingestion.py` persists normalised retailer product and price records without duplicating an identical observation on retry.

## Identity and deduplication

- Product identity is resolved by barcode first, then by the retailer's stable product ID.
- A listing is reused by retailer plus retailer product ID.
- An observation is treated as a retry duplicate only when listing, price, was-price, currency, source label, and source observation timestamp all match.
- A changed price or source timestamp is retained as a separate history observation.
- Existing product metadata is enriched only when fields are blank; existing identity data is not overwritten.
- The caller owns the transaction and commit, so a future batch importer can wrap many rows in one transaction.

## Operational boundary

This is a persistence service, not a live retailer integration. Woolworths and Coles remain disabled until an authorised feed is supplied. The current deduplication check makes sequential retries idempotent; production-grade concurrent ingestion should add a database-enforced observation fingerprint/unique constraint in a migration before parallel workers are enabled.
