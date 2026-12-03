-- =============================================================================
-- JourniPay — Supabase Migration SQL (Safe & Idempotent)
-- Jalankan script ini di Supabase SQL Editor untuk membuat tabel & kolom baru
-- =============================================================================

-- 1. Tabel Tanjakan Keuangan (Rencana Keuangan, Rasio Alokasi, Target Itinerary, Histori Gaji & Aset)
CREATE TABLE IF NOT EXISTS public.financial_plans (
  id BIGSERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  birth_date TEXT DEFAULT '',
  gender TEXT DEFAULT '',
  monthly_salary BIGINT DEFAULT 0,
  side_income BIGINT DEFAULT 0,
  monthly_installment BIGINT DEFAULT 0,
  monthly_offering BIGINT DEFAULT 0,
  target_saving_pct NUMERIC(5,2) DEFAULT 10,
  cap_needs_pct NUMERIC(5,2) DEFAULT 50,
  cap_debt_pct NUMERIC(5,2) DEFAULT 30,
  cap_reward_pct NUMERIC(5,2) DEFAULT 10,
  cap_offering_pct NUMERIC(5,2) DEFAULT 0,
  planned_max_budget BIGINT DEFAULT 0,
  dream_house_price BIGINT DEFAULT 0,
  dream_house_tenor_months INTEGER DEFAULT 180,
  dream_car_price BIGINT DEFAULT 0,
  dream_car_tenor_months INTEGER DEFAULT 60,
  children_count INTEGER DEFAULT 0,
  school_cost_per_child BIGINT DEFAULT 0,
  future_living_monthly BIGINT DEFAULT 0,
  target_age INTEGER DEFAULT 40,
  future_target_year INTEGER DEFAULT 2031,
  wedding_budget BIGINT DEFAULT 0,
  dream_custom_items JSONB DEFAULT '[]'::jsonb,
  tx_overrides JSONB DEFAULT '{}'::jsonb,
  itinerary_targets JSONB DEFAULT '{}'::jsonb,
  salary_journey JSONB DEFAULT '[]'::jsonb,
  assets JSONB DEFAULT '[]'::jsonb,
  asset_history JSONB DEFAULT '[]'::jsonb,
  created_at TEXT DEFAULT '',
  updated_at TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_financial_plans_username ON public.financial_plans(username);
GRANT ALL ON TABLE public.financial_plans TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.financial_plans_id_seq TO service_role;

-- Pastikan kolom tambahan ada jika tabel financial_plans sudah dibuat sebelumnya
ALTER TABLE public.financial_plans ADD COLUMN IF NOT EXISTS gender TEXT DEFAULT '';
ALTER TABLE public.financial_plans ADD COLUMN IF NOT EXISTS side_income BIGINT DEFAULT 0;
ALTER TABLE public.financial_plans ADD COLUMN IF NOT EXISTS dream_house_tenor_months INTEGER DEFAULT 180;
ALTER TABLE public.financial_plans ADD COLUMN IF NOT EXISTS dream_car_tenor_months INTEGER DEFAULT 60;
ALTER TABLE public.financial_plans ADD COLUMN IF NOT EXISTS salary_journey JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.financial_plans ADD COLUMN IF NOT EXISTS future_target_year INTEGER DEFAULT 2031;
ALTER TABLE public.financial_plans ADD COLUMN IF NOT EXISTS wedding_budget BIGINT DEFAULT 0;
ALTER TABLE public.financial_plans ADD COLUMN IF NOT EXISTS dream_custom_items JSONB DEFAULT '[]'::jsonb;

-- 2. Tabel Dompet Digital & Pos Dana per user
CREATE TABLE IF NOT EXISTS public.digital_wallets (
  id BIGSERIAL PRIMARY KEY,
  wallet_id TEXT NOT NULL,
  username TEXT NOT NULL,
  icon TEXT DEFAULT '💳',
  name TEXT NOT NULL,
  allocated BIGINT DEFAULT 0,
  used BIGINT DEFAULT 0,
  note TEXT DEFAULT '',
  owner TEXT DEFAULT '',
  entries JSONB DEFAULT '[]'::jsonb,
  created_at TEXT DEFAULT '',
  updated_at TEXT DEFAULT '',
  UNIQUE (username, wallet_id)
);

CREATE INDEX IF NOT EXISTS idx_digital_wallets_username ON public.digital_wallets(username);
GRANT ALL ON TABLE public.digital_wallets TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.digital_wallets_id_seq TO service_role;

-- 3. Kolom tambahan opsional pada tabel itineraries (multi-currency & tanggal keberangkatan)
ALTER TABLE public.itineraries ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'IDR';
ALTER TABLE public.itineraries ADD COLUMN IF NOT EXISTS start_date TEXT DEFAULT '';
ALTER TABLE public.itineraries ADD COLUMN IF NOT EXISTS end_date TEXT DEFAULT '';

-- 4. Kolom tambahan opsional pada tabel social_journal (Google Maps link)
ALTER TABLE public.social_journal ADD COLUMN IF NOT EXISTS maps_url TEXT DEFAULT '';

-- 5. Tabel Catatan Cicilan & To-Do Pembayaran per user
CREATE TABLE IF NOT EXISTS public.installments (
  id BIGSERIAL PRIMARY KEY,
  installment_id TEXT NOT NULL,
  username TEXT NOT NULL,
  name TEXT NOT NULL,
  lender TEXT DEFAULT '',
  principal BIGINT DEFAULT 0,
  monthly_amount BIGINT DEFAULT 0,
  total_tenor INTEGER DEFAULT 12,
  start_month TEXT DEFAULT '',
  due_day INTEGER DEFAULT 25,
  has_floating BOOLEAN DEFAULT FALSE,
  fixed_months INTEGER DEFAULT 0,
  fixed_rate_pct NUMERIC(5,2) DEFAULT 0,
  floating_rate_pct NUMERIC(5,2) DEFAULT 0,
  floating_monthly_amount BIGINT DEFAULT 0,
  paid_months JSONB DEFAULT '[]'::jsonb,
  note TEXT DEFAULT '',
  created_at TEXT DEFAULT '',
  updated_at TEXT DEFAULT '',
  UNIQUE (username, installment_id)
);

CREATE INDEX IF NOT EXISTS idx_installments_username ON public.installments(username);
GRANT ALL ON TABLE public.installments TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.installments_id_seq TO service_role;

ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS principal BIGINT DEFAULT 0;
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS has_floating BOOLEAN DEFAULT FALSE;
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS fixed_months INTEGER DEFAULT 0;
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS fixed_rate_pct NUMERIC(5,2) DEFAULT 0;
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS floating_rate_pct NUMERIC(5,2) DEFAULT 0;
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS floating_monthly_amount BIGINT DEFAULT 0;
