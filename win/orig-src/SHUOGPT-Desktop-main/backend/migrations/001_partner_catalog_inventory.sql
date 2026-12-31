-- SHUOGPT partner product catalog + inventory + order ledger.
-- Target database: PostgreSQL-compatible VPS database.
--
-- Principle:
--   1. Frontend cards are read from partner_products, never hard-coded.
--   2. Inventory changes are append-only in inventory_events.
--   3. Orders use idempotency keys / provider event ids to prevent double sell
--      and double credit.
--   4. Settlement and unpublish keep history; never erase order/event trails.

CREATE TABLE IF NOT EXISTS partner_merchants (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  contact_note TEXT,
  settlement_mode TEXT NOT NULL DEFAULT 'platform'
    CHECK (settlement_mode IN ('platform', 'partner_direct', 'manual')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS partner_products (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES partner_merchants(id),
  category TEXT NOT NULL DEFAULT '合作订阅',
  name TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  cover_url TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  price_note TEXT NOT NULL DEFAULT '',
  stock_total INTEGER NOT NULL DEFAULT 0 CHECK (stock_total >= 0),
  stock_available INTEGER NOT NULL DEFAULT 0 CHECK (stock_available >= 0),
  stock_locked INTEGER NOT NULL DEFAULT 0 CHECK (stock_locked >= 0),
  channel TEXT NOT NULL DEFAULT 'contact_support'
    CHECK (channel IN ('own_checkout', 'partner_checkout', 'telegram_bot', 'contact_support')),
  external_url TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'unpublished', 'sold_out')),
  sort_order INTEGER NOT NULL DEFAULT 1000,
  featured BOOLEAN NOT NULL DEFAULT false,
  badge TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (stock_available + stock_locked <= stock_total)
);

CREATE INDEX IF NOT EXISTS idx_partner_products_public
  ON partner_products (status, sort_order, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_partner_products_merchant
  ON partner_products (merchant_id, status, sort_order);

CREATE TABLE IF NOT EXISTS inventory_events (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES partner_products(id),
  event_type TEXT NOT NULL
    CHECK (event_type IN (
      'create', 'increase', 'decrease', 'restore', 'lock', 'unlock',
      'publish', 'unpublish', 'price_change', 'channel_change', 'reorder',
      'order_reserved', 'order_paid', 'order_cancelled', 'settlement'
    )),
  delta_total INTEGER NOT NULL DEFAULT 0,
  delta_available INTEGER NOT NULL DEFAULT 0,
  delta_locked INTEGER NOT NULL DEFAULT 0,
  before_snapshot JSONB NOT NULL,
  after_snapshot JSONB NOT NULL,
  actor_type TEXT NOT NULL DEFAULT 'admin'
    CHECK (actor_type IN ('admin', 'system', 'partner_api', 'telegram_bot')),
  actor_id TEXT NOT NULL DEFAULT 'system',
  reason TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_inventory_events_product_time
  ON inventory_events (product_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_events_actor_time
  ON inventory_events (actor_type, actor_id, created_at DESC);

CREATE TABLE IF NOT EXISTS partner_orders (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES partner_products(id),
  merchant_id TEXT NOT NULL REFERENCES partner_merchants(id),
  buyer_user_id TEXT,
  channel TEXT NOT NULL
    CHECK (channel IN ('own_checkout', 'partner_checkout', 'telegram_bot', 'contact_support')),
  status TEXT NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment', 'paid', 'fulfilled', 'cancelled', 'refunded', 'settled')),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  provider TEXT NOT NULL DEFAULT 'shuogpt',
  provider_order_id TEXT,
  provider_event_id TEXT,
  idempotency_key TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, idempotency_key),
  UNIQUE (provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_partner_orders_product_time
  ON partner_orders (product_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_partner_orders_merchant_status
  ON partner_orders (merchant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS partner_settlements (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES partner_merchants(id),
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  gross_cents INTEGER NOT NULL DEFAULT 0 CHECK (gross_cents >= 0),
  platform_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (platform_fee_cents >= 0),
  payable_cents INTEGER NOT NULL DEFAULT 0 CHECK (payable_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'approved', 'paid', 'cancelled')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Transaction pattern for stock changes:
--   BEGIN;
--   SELECT * FROM partner_products WHERE id = :product_id FOR UPDATE;
--   validate stock constraints in application code;
--   UPDATE partner_products SET stock_* = ..., updated_at = now() WHERE id = :product_id;
--   INSERT INTO inventory_events (... before_snapshot, after_snapshot, idempotency_key ...);
--   COMMIT;
--
-- Telegram / partner robots must call signed partner APIs. They must not receive
-- direct database credentials.
