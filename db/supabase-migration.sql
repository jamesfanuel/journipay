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
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS interest_type TEXT DEFAULT 'annuity';
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS paid_timestamps JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS is_closed BOOLEAN DEFAULT FALSE;
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS closed_at TEXT DEFAULT '';
ALTER TABLE public.installments ADD COLUMN IF NOT EXISTS close_reason TEXT DEFAULT '';

-- ---------------------------------------------------------------------------
-- 5. VERSION HISTORY (Reset ID mulai dari 1, isi ulang mulai dari v1.1)
-- Catatan: API membaca dengan order=id.desc sehingga versi terlama (v1.1)
-- di-insert lebih dulu (id = 1) dan versi terbaru di-insert paling akhir.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.version_history (
  id SERIAL PRIMARY KEY,
  version VARCHAR(32) UNIQUE NOT NULL,
  title VARCHAR(255) NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  released_at VARCHAR(19) NOT NULL DEFAULT to_char(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI:SS')
);

GRANT ALL ON TABLE public.version_history TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.version_history_id_seq TO service_role;

TRUNCATE TABLE public.version_history RESTART IDENTITY;

INSERT INTO public.version_history (version, title, items)
VALUES
  (
    'v1.1',
    'Scan Struk Hybrid AI, Multi-Scan, Reimburse & Split Bill',
    '[
      {"title": "Foto Struk AI & Multi-Scan (Maks. 5 Struk)", "details": ["Ekstraksi otomatis nama toko, tanggal, kategori, item, qty, dan total Rupiah via Gemini Vision AI dengan cadangan OCR Lokal.", "Pilih hingga 5 foto struk sekaligus untuk dipindai beruntun dalam satu alur."]},
      {"title": "Reimbursement Tracker & Split Bill Grup", "details": ["Tandai struk klaim kantor (Belum Diklaim / Sudah Diklaim) dan pantau total dana siap klaim di tab Klaim Dana.", "Buat grup eksklusif, tag teman (@username), dan catat patungan dengan status pelunasan."]},
      {"title": "Sinkronisasi Google Sheets & Keamanan Akun", "details": ["Sinkronisasi transaksi ke Google Sheets pribadi, enkripsi AES-256-GCM, autentikasi OTP email, serta auto-lock idle 15 menit."]}
    ]'::jsonb
  ),
  (
    'v1.2',
    'JourniPay Rebrand, Navigasi Icon Rail & Top Merchants Interaktif',
    '[
      {"title": "Tampilan Baru JourniPay & Hover Icon Rail", "details": ["Navigasi sidebar kiri bergaya icon rail penuh yang melebar otomatis saat hover, lengkap dengan dropdown profil dan badge Member ID.", "Dukungan 6 bahasa (ID, EN, JP, ES, ZH, KO) dan tombol Settings cepat di mobile bottom bar."]},
      {"title": "Top Merchants & Riwayat Struk Sticky", "details": ["Tiga kartu KPI interaktif dengan animasi hover, peringkat Emas/Perak/Perunggu (#1-#3), serta sortir naik/turun dua arah.", "Paginasi Riwayat Struk kini sticky (selalu 5 baris konsisten) dan anggaran bulanan tersimpan terpisah per tahun."]}
    ]'::jsonb
  ),
  (
    'v1.3',
    'Rencana Perjalanan (Itinerary) & Jalur Keuangan Historis',
    '[
      {"title": "Rencana Perjalanan Upcoming / Past & Multi-Mata Uang", "details": ["Filter daftar perjalanan Mendatang & Riwayat (read-only), tambah agenda inline langsung di bawah timeline, serta hubungkan struk ke itinerary langsung dari bagian atas form struk."]},
      {"title": "Jalur Keuangan, Riwayat Gaji & Aset Live", "details": ["Filter Tahun & Bulan terpisah, perhitungan pemasukan historis otomatis dari Riwayat Gaji per tahun, serta kalkulasi aset emas & properti dengan pelindung anti-NaN."]}
    ]'::jsonb
  ),
  (
    'v1.4',
    'Catatan Cicilan (Anuitas & Flat) & Dompet Digital Carry-Over',
    '[
      {"title": "Catatan Cicilan KPR & Leasing Profesional", "details": ["Form 3 langkah dengan kalkulasi bunga Anuitas Bank (Fixed + Floating) maupun Flat Leasing, lengkap dengan rincian Pokok vs Bunga.", "Checklist cicilan anti-lompat dengan deteksi tunggakan akumulasi, kunci perubahan 1 bulan, serta fitur Tutup Cicilan 2 langkah dengan catatan pelunasan."]},
      {"title": "Dompet Digital, Sisa Gaji Otomatis & Carry-Over Bulanan", "details": ["Filter Bulan & Tahun global di bagian atas, modal Buat Dompet, sisa gaji bersih yang otomatis dikurangi cicilan & pengeluaran berjalan.", "Saldo sisa dompet otomatis terbawa sebagai dana awal (carry-over) ketika berganti bulan, lengkap dengan riwayat isi & pemakaian per bulan."]}
    ]'::jsonb
  ),
  (
    'v1.5',
    'PayRekap Tahunan (Story Mode) & Konfirmasi Aksi Aman',
    '[
      {"title": "PayRekap Tahunan Bergaya Instagram Story", "details": ["Muncul otomatis setiap 30-31 Desember (dan bisa dibuka kapan saja dari menu profil) dengan 8 slide interaktif yang bisa jalan sendiri atau diklik kanan/kiri.", "Menampilkan rangkuman total pengeluaran, kategori & merchant favorit, jejak perjalanan beserta durasi & nominal, rekap Dompet Digital, hingga jumlah cicilan yang lunas dan total dana cicilan sepanjang waktu."]},
      {"title": "Modal Konfirmasi Seragam & Mode Dev Dummy", "details": ["Seluruh aksi hapus data di Itinerary, Dompet Digital, Jalur Keuangan, dan Logout kini dilindungi modal konfirmasi modern tanpa popup browser bawaan."]}
    ]'::jsonb
  );
