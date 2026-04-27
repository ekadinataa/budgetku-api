-- ============================================================================
-- BudgetKu — Supabase PostgreSQL Schema Migration
-- Run this in the Supabase SQL Editor to set up the database.
-- ============================================================================

-- ── Wallets ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wallets (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('bank', 'ewallet', 'credit', 'paylater', 'cash')),
  balance    NUMERIC NOT NULL DEFAULT 0,
  color      TEXT NOT NULL,
  note       TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ── Categories ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS categories (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  section    TEXT NOT NULL CHECK (section IN ('needs', 'wants', 'savings', 'income')),
  color      TEXT NOT NULL,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ── Transactions ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS transactions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date          DATE NOT NULL,
  wallet_id     UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
  type          TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer')),
  category_id   UUID REFERENCES categories(id) ON DELETE SET NULL,
  amount        NUMERIC NOT NULL CHECK (amount > 0),
  note          TEXT DEFAULT '',
  tags          TEXT[] DEFAULT '{}',
  to_wallet_id  UUID REFERENCES wallets(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ DEFAULT now(),
  updated_at    TIMESTAMPTZ DEFAULT now()
);

-- ── Budgets ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS budgets (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  month_key    TEXT NOT NULL,
  total_income NUMERIC NOT NULL DEFAULT 0,
  sections     JSONB NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ DEFAULT now(),
  updated_at   TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, month_key)
);

-- ── User Preferences ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_preferences (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  dark_mode   BOOLEAN DEFAULT false,
  cycle_start INTEGER NOT NULL DEFAULT 1 CHECK (cycle_start >= 1 AND cycle_start <= 28),
  page        TEXT DEFAULT 'dashboard',
  created_at  TIMESTAMPTZ DEFAULT now(),
  updated_at  TIMESTAMPTZ DEFAULT now()
);


-- ============================================================================
-- Indexes
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_wallets_user_id ON wallets(user_id);
CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions(user_id, date);
CREATE INDEX IF NOT EXISTS idx_budgets_user_id ON budgets(user_id);
CREATE INDEX IF NOT EXISTS idx_user_preferences_user_id ON user_preferences(user_id);


-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;

-- ── Wallets RLS ──────────────────────────────────────────────────────────────
CREATE POLICY wallets_select ON wallets FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY wallets_insert ON wallets FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY wallets_update ON wallets FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY wallets_delete ON wallets FOR DELETE USING (auth.uid() = user_id);

-- ── Categories RLS ───────────────────────────────────────────────────────────
CREATE POLICY categories_select ON categories FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY categories_insert ON categories FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY categories_update ON categories FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY categories_delete ON categories FOR DELETE USING (auth.uid() = user_id);

-- ── Transactions RLS ─────────────────────────────────────────────────────────
CREATE POLICY transactions_select ON transactions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY transactions_insert ON transactions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY transactions_update ON transactions FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY transactions_delete ON transactions FOR DELETE USING (auth.uid() = user_id);

-- ── Budgets RLS ──────────────────────────────────────────────────────────────
CREATE POLICY budgets_select ON budgets FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY budgets_insert ON budgets FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY budgets_update ON budgets FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY budgets_delete ON budgets FOR DELETE USING (auth.uid() = user_id);

-- ── User Preferences RLS ─────────────────────────────────────────────────────
CREATE POLICY user_preferences_select ON user_preferences FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY user_preferences_insert ON user_preferences FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY user_preferences_update ON user_preferences FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY user_preferences_delete ON user_preferences FOR DELETE USING (auth.uid() = user_id);


-- ============================================================================
-- Service role bypass (for backend API using service_role key)
-- The service_role key bypasses RLS by default in Supabase,
-- so no additional policies are needed for the backend.
-- ============================================================================
