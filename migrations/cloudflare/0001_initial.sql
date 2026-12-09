PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  brand TEXT,
  barcode TEXT,
  category TEXT,
  size REAL,
  unit TEXT,
  match_group TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_products_name ON products(name);
CREATE INDEX IF NOT EXISTS ix_products_barcode ON products(barcode);
CREATE INDEX IF NOT EXISTS ix_products_match_group ON products(match_group);
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  retailer TEXT NOT NULL,
  retailer_product_id TEXT,
  product_url TEXT,
  store_name TEXT,
  postcode TEXT
);
CREATE INDEX IF NOT EXISTS ix_listings_product ON listings(product_id);
CREATE INDEX IF NOT EXISTS ix_listings_retailer ON listings(retailer);
CREATE UNIQUE INDEX IF NOT EXISTS uq_listing_identity ON listings(product_id, retailer, retailer_product_id) WHERE retailer_product_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_listing_store_identity ON listings(product_id, retailer, ifnull(store_name,''), ifnull(postcode,'')) WHERE retailer_product_id IS NULL;
CREATE TABLE IF NOT EXISTS price_observations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  price REAL NOT NULL CHECK(price > 0),
  was_price REAL,
  currency TEXT NOT NULL DEFAULT 'AUD',
  source TEXT NOT NULL DEFAULT 'manual_import',
  verified INTEGER NOT NULL DEFAULT 0,
  observed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  valid_until TEXT
);
CREATE INDEX IF NOT EXISTS ix_price_listing_observed ON price_observations(listing_id, observed_at);
CREATE INDEX IF NOT EXISTS ix_price_observed ON price_observations(observed_at);
CREATE TABLE IF NOT EXISTS shopping_lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Weekly shop',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_shopping_lists_user ON shopping_lists(user_id);
CREATE TABLE IF NOT EXISTS basket_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity BETWEEN 1 AND 999),
  UNIQUE(list_id, product_id)
);
CREATE INDEX IF NOT EXISTS ix_basket_list ON basket_items(list_id);
CREATE TABLE IF NOT EXISTS watchlist_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  target_price REAL,
  UNIQUE(user_id, product_id)
);
CREATE INDEX IF NOT EXISTS ix_watch_user ON watchlist_items(user_id);