# JourniPay — Use Case & Automated QA Playbook (`USE_CASE.md`)

Dokumen ini berisi daftar **business process per halaman** di aplikasi **JourniPay** untuk:
1. **Audit manual / QA checklist** — mengecek fitur apa saja yang sudah sesuai atau perlu perbaikan.
2. **Automated testing oleh AI (Browser Agent / Playwright / E2E Runner)** — setiap skenario dilengkapi route, prasyarat, **data dummy terstandar**, langkah aksi, dan *expected result* (UI + persistensi API/reload).

---

## 1. Konfigurasi & Dataset Dummy untuk Automated Test

### 1.1 Environment & Viewport Matrix
- **Base URL**: `http://localhost:3000` (atau URL staging/production yang sedang dites)
- **Viewport Desktop**: `1440x900` (verifikasi layout `.app-shell` lebar `60%` terpusat + floating collapsible left menu `.desktop-nav-panel`, tanpa hamburger menu)
- **Viewport Mobile**: `390x844` (verifikasi layout `100%` full-width, 1 card per baris, hamburger menu aktif, tombol `← Beranda` di topbar sub-page)
- **Aturan Cleanup**: Semua data dummy menggunakan prefix `[QA-DUMMY]` agar mudah dikenali dan wajib dihapus (atau di-reset) di akhir sesi pengujian.

### 1.2 Akun & Data Dummy Terstandar

```json
{
  "auth": {
    "username": "qa_dummy_user",
    "email": "qa.dummy@journipay.test",
    "password": "QaDummyPassword123!"
  },
  "receiptManual": {
    "merchant": "[QA-DUMMY] Kopi Kenangan Test",
    "amount": 65000,
    "date": "2026-12-03",
    "category": "Self Reward",
    "note": "Automated test receipt"
  },
  "receiptClaim": {
    "merchant": "[QA-DUMMY] Blue Bird Dinas",
    "amount": 85000,
    "date": "2026-12-03",
    "category": "Pengeluaran Sehari-hari",
    "isReimburse": true
  },
  "wallet": {
    "name": "[QA-DUMMY] GoPay Harian",
    "allocated": 1000000,
    "spendAmount": 125000,
    "spendMerchant": "[QA-DUMMY] Makan Siang GoPay",
    "spendCategory": "Pengeluaran Sehari-hari"
  },
  "installment": {
    "name": "[QA-DUMMY] Cicilan Laptop",
    "provider": "BCA Paylater",
    "monthlyAmount": 1500000,
    "tenorMonths": 6,
    "startMonth": "2026-12",
    "dueDay": 25
  },
  "financialPlan": {
    "salary": 15000000,
    "sideIncome": 3000000,
    "allocations": {
      "cicilan": 20,
      "daily": 40,
      "self_reward": 10,
      "emergency": 10,
      "offering": 10
    },
    "journalEntry": {
      "type": "credit",
      "label": "[QA-DUMMY] Bonus Proyek",
      "amount": 2500000
    },
    "assets": [
      { "type": "stock", "symbol": "BBCA.JK", "qty": 100 },
      { "type": "crypto", "symbol": "BTC-USD", "qty": 0.01 }
    ],
    "futureTarget": {
      "name": "[QA-DUMMY] Dana Rumah",
      "amount": 500000000,
      "targetYear": 2030
    }
  },
  "itineraryActive": {
    "title": "[QA-DUMMY] Tokyo Trip 2027",
    "currency": "JPY",
    "startDate": "2027-05-10",
    "endDate": "2027-05-15",
    "agenda1": { "name": "Tiket Pesawat PP", "planCost": 80000, "paid": true },
    "agenda2": { "name": "Hotel Shinjuku", "planCost": 60000, "paid": false }
  },
  "itineraryExpired": {
    "title": "[QA-DUMMY] Bali Trip Lalu",
    "currency": "IDR",
    "startDate": "2025-01-10",
    "endDate": "2025-01-12"
  }
}
```

### 1.3 Kategori Global (Single Source of Truth — `lib/categories.js`)
Semua dropdown kategori di **Beranda**, **Jalur Keuangan**, dan **Dompet Digital** harus konsisten menggunakan daftar berikut:
- `Gaji (THP)` *(income)*
- `Cicilan / Paylater` *(cap default 30%)*
- `Pengeluaran Sehari-hari` *(cap default 50%)*
- `Self Reward` *(cap default 10%)*
- `Emergency` *(cap default 10%)*
- `Persembahan` *(tanpa cap maks)*
- `Utility` *(custom)*

---

## 2. Daftar Use Case per Halaman

---

### Page 1: Autentikasi (`/login`)
- **Component**: `components/pages/LoginPageView.js`
- **API**: `/api/auth/register`, `/api/auth/login`, `/api/auth/verify`, `/api/auth/oauth/google`, `/api/auth/oauth/apple`

| Status | ID | Business Process | Langkah Uji (Dummy Data) | Expected Result |
| :---: | :--- | :--- | :--- | :--- |
| [ ] | **UC-AUTH-01** | Branding & Deteksi Bahasa | Buka `/login` dalam browser bersih. | Judul menampilkan **JourniPay**, bahasa otomatis terdeteksi sesuai browser (atau bisa diganti lewat dropdown bahasa), tombol dark/light mode berfungsi. |
| [ ] | **UC-AUTH-02** | Registrasi Akun Baru | Klik tab Daftar → isi `auth.username`, `auth.email`, `auth.password` → klik Daftar. | Akun terbuat (HTTP 200/201) atau menampilkan pesan validasi jelas jika username/email sudah ada. |
| [ ] | **UC-AUTH-03** | Login Kredensial Valid | Isi `auth.username` & `auth.password` → klik Masuk. | Redirect ke `/`, sesi tersimpan (`localStorage`/cookie), dan `GET /api/auth/verify` mengembalikan status valid. |
| [ ] | **UC-AUTH-04** | Login Kredensial Salah | Isi password salah `"Salah123!"` → klik Masuk. | Menampilkan pesan error yang jelas, tetap di `/login`, tidak crash. |
| [ ] | **UC-AUTH-05** | Akses Mode Demo | Klik tombol/link **Coba Demo** (atau akses `/demo`). | Membuka halaman `/demo` berisi data sampel tanpa memerlukan login. |

---

### Page 2: Beranda / Dashboard (`/` & `/demo`)
- **Component**: `components/pages/DashboardPage.js`, `components/AppNavigation.js`, `lib/client/app-client.js`
- **API**: `/api/transactions`, `/api/transactions/[txId]`, `/api/scan`, `/api/transactions/share`, `/api/transactions/accept`, `/api/sheets`

| Status | ID | Business Process | Langkah Uji (Dummy Data) | Expected Result |
| :---: | :--- | :--- | :--- | :--- |
| [ ] | **UC-DASH-01** | Layout Desktop 60% & Menu Kiri | Buka `/` pada viewport `1440x900`. | Header & konten `.app-shell` selebar ~`60%` di tengah layar; tombol hamburger tidak muncul; menu navigasi tampil sebagai floating list kiri yang bisa di-hide/show (collapse/expand). |
| [ ] | **UC-DASH-02** | Layout Mobile Full-Width | Buka `/` pada viewport `390x844`. | Semua card full-width (1 card per baris), tombol hamburger tampil dan membuka drawer navigasi. |
| [ ] | **UC-DASH-03** | Input Pengeluaran Manual | Klik `+ Manual` → isi `receiptManual` (`[QA-DUMMY] Kopi Kenangan Test`, `65000`, `Self Reward`, `2026-12-03`) → Simpan. | Modal tertutup, transaksi baru tampil di paling atas **Riwayat Struk**, total **Pengeluaran Bulanan** bertambah `Rp 65.000`, tetap ada setelah `page.reload()`. |
| [ ] | **UC-DASH-04** | Input Klaim Dana (Reimburse) | Klik `+ Manual` → isi `receiptClaim` & centang Klaim Dana → Simpan. | Transaksi tampil di tab **Pengeluaran** dengan badge `Belum Diklaim` dan muncul di tab **Klaim Dana** (counter badge bertambah). |
| [ ] | **UC-DASH-05** | Filter, Search & Pagination Riwayat Struk | Ketik `[QA-DUMMY]` di search bar; ubah filter kategori ke `Self Reward`; uji pindah halaman pagination (`1`, `2`, `›`). | Hasil terfilter akurat; tombol pagination rapi terpisah (tidak saling tumpang tindih dengan item list atau chart di bawahnya). |
| [ ] | **UC-DASH-06** | Pengeluaran per Kategori (Merged) | Scroll ke bagian bawah card **Riwayat Struk**. | Donut chart & bar kategori tampil langsung di bawah Riwayat Struk **tanpa** heading label `"Pengeluaran per Kategori"`; nominal & persentase sesuai data periode aktif; klik kategori memfilter/menampilkan detail. |
| [ ] | **UC-DASH-07** | Edit & Hapus Transaksi | Klik item `[QA-DUMMY] Kopi Kenangan Test` → ubah nominal menjadi `75000` → Simpan → lalu klik Hapus. | Nominal terupdate di list & total bulanan; setelah dihapus item hilang dan total berkurang kembali (persisten setelah reload). |
| [ ] | **UC-DASH-08** | Batas Anggaran & Quarter Badge | Klik ikon edit pada **Batas Anggaran / Bulan** → ubah ke `10000000` → Simpan. | Progress bar anggaran terupdate sesuai rasio pengeluaran/limit; status alert muncul jika pengeluaran melebihi batas anggaran. |
| [ ] | **UC-DASH-09** | Filter Periode (Bulanan / Quarter / Tahunan) | Ubah dropdown periode di header kartu summary. | Total pengeluaran, jumlah struk, rata-rata, donut chart, dan daftar struk berubah mengikuti periode terpilih. |
| [ ] | **UC-DASH-10** | Modal What's New (`Fitur Baru di JourniPay`) | Klik ikon lonceng / tombol What's New di topbar. | Modal berjudul **"Fitur Baru di JourniPay"** (bukan CatatStruk) dan menampilkan 4 fitur terbaru (Jalur Keuangan, Dompet Digital, Catatan Cicilan, Tabungan Itinerary). |
| [ ] | **UC-DASH-11** | Upload / Scan Struk AI | Klik `↑ Unggah` → unggah gambar struk sampel (PNG/JPG). | `POST /api/scan` memproses gambar dan mengisi form pratinjau (nama toko, tanggal, item, total) untuk dikonfirmasi user sebelum disimpan. |

---

### Page 3: Jalur Keuangan (`/financial-planner`)
- **Component**: `components/pages/FinancialPlannerPageView.js`
- **API**: `/api/financial-plan`, `/api/assets/quote`, `/api/itineraries`

| Status | ID | Business Process | Langkah Uji (Dummy Data) | Expected Result |
| :---: | :--- | :--- | :--- | :--- |
| [ ] | **UC-FP-01** | Input Gaji (THP) & Penghasilan Sampingan | Buka `/financial-planner` → isi Gaji `15000000` dan Penghasilan Sampingan `3000000`. | Total pemasukan bulanan terhitung `Rp 18.000.000`; nominal tiap pos alokasi langsung terhitung ulang secara real-time. |
| [ ] | **UC-FP-02** | Slider & Stepper Alokasi Persentase | Ubah persentase kategori menggunakan slider maupun kontrol `- / input / +`; ubah `Persembahan` ke `15%`. | Semua kategori global sinkron; `Persembahan` tidak memiliki label `Maks` dan dapat diatur bebas; total persentase & sisa tabungan/investasi terhitung akurat. |
| [ ] | **UC-FP-03** | Jurnal Keuangan Bulanan (Debet / Kredit) | Tambah entri `financialPlan.journalEntry` (`Kredit`, `[QA-DUMMY] Bonus Proyek`, `2500000`) → Simpan → Reload. | Entri muncul di daftar jurnal, saldo/ringkasan Debet vs Kredit terupdate, dan data tetap tersimpan setelah reload. |
| [ ] | **UC-FP-04** | Jalur Gaji & Pengeluaran (Histori) | Tambah/edit riwayat gaji dari kerja pertama hingga sekarang. | Timeline/grafik pertumbuhan gaji & pengeluaran menampilkan urutan kronologis yang benar. |
| [ ] | **UC-FP-05** | Portofolio Aset Live (Saham, Emas, Bitcoin) | Tambah aset `BBCA.JK` (`100` lembar) dan Bitcoin `BTC-USD` (`0.01` BTC) → klik refresh harga live. | `GET /api/assets/quote` mengambil harga pasar terkini (termasuk konversi `BTC/IDR` dan harga Emas) dan menghitung total nilai portofolio IDR. |
| [ ] | **UC-FP-06** | Rencana Tabungan Itinerary | Pastikan `itineraryActive` sudah ada (dari Page 6) → buka bagian **Rencana Tabungan Itinerary**. | Trip aktif muncul otomatis; biaya agenda yang sudah dibayar (`Tiket Pesawat PP`) otomatis dikurangi dari target nabung; trip yang sudah lewat (`itineraryExpired`) tidak muncul; tanggal target memakai `CustomDatePicker`. |
| [ ] | **UC-FP-07** | Target Masa Depan (Rumah/Mobil/Wedding/Custom) | Tambah target `financialPlan.futureTarget` (`[QA-DUMMY] Dana Rumah`, `500000000`, target tahun `2030`). | Estimasi kebutuhan tabungan per bulan/tenor terhitung otomatis dan tersimpan via `POST/PUT /api/financial-plan`. |
| [ ] | **UC-FP-08** | Persistensi & Fallback Storage | Klik Simpan / lakukan perubahan lalu `page.reload()`. | Semua data (gaji, sampingan, alokasi, jurnal, aset, target) termuat kembali identik (baik via Supabase `financial_plans` maupun fallback JSON lokal). |

---

### Page 4: Dompet Digital (`/wallets`)
- **Component**: `components/pages/WalletsPageView.js`, `components/WalletCardStack.js`
- **API**: `/api/wallets`, `/api/transactions`

| Status | ID | Business Process | Langkah Uji (Dummy Data) | Expected Result |
| :---: | :--- | :--- | :--- | :--- |
| [ ] | **UC-WAL-01** | Tampilan Kartu Bertumpuk & Preset Mobile | Buka `/wallets` di Desktop & Mobile. | Kartu dompet tampil bertumpuk (`WalletCardStack`) dengan warna **Alokasi** (biru-langit) vs **Terpakai** (oranye-amber), tombol navigasi atas/bawah berfungsi; di mobile grid preset tampil 2×2 rapi. |
| [ ] | **UC-WAL-02** | Tambah Dompet Digital Baru | Klik `+ Tambah Dompet` → isi nama `[QA-DUMMY] GoPay Harian`, alokasi `1000000` → Simpan. | Kartu baru muncul di tumpukan, total alokasi bertambah `Rp 1.000.000`, tersimpan setelah reload. |
| [ ] | **UC-WAL-03** | Catat Pemakaian & Auto-Sync ke Beranda | Pilih kartu `[QA-DUMMY] GoPay Harian` → catat pemakaian `125000`, merchant `[QA-DUMMY] Makan Siang GoPay`, kategori `Pengeluaran Sehari-hari` → Simpan. | Saldo terpakai kartu menjadi `Rp 125.000` (sisa `Rp 875.000`); saat membuka Beranda (`/`), transaksi `[QA-DUMMY] Makan Siang GoPay` sebesar `Rp 125.000` otomatis tercatat di Riwayat Struk. |
| [ ] | **UC-WAL-04** | Edit Alokasi / Top-Up & Hapus Dompet | Ubah alokasi menjadi `1500000` → Simpan → lalu Hapus dompet `[QA-DUMMY] GoPay Harian`. | Saldo tersesuaikan dengan benar; setelah dihapus dompet hilang dari daftar dan tidak muncul lagi setelah reload. |

---

### Page 5: Catatan Cicilan (`/installments`)
- **Component**: `components/pages/InstallmentsPageView.js`
- **API**: `/api/installments`, `/api/installments/scan`, `/api/transactions`

| Status | ID | Business Process | Langkah Uji (Dummy Data) | Expected Result |
| :---: | :--- | :--- | :--- | :--- |
| [ ] | **UC-INS-01** | Tambah Cicilan Baru & CustomDatePicker | Buka `/installments` → klik `+ Tambah Cicilan` → isi `installment` (`[QA-DUMMY] Cicilan Laptop`, `BCA Paylater`, `1500000`, tenor `6`, mulai `Dec 2026` via `CustomDatePicker`, tgl tempo `25`) → Simpan. | Input bulan memakai `CustomDatePicker` (tidak terpotong); estimasi lunas terhitung (`May 2027`); cicilan baru langsung muncul sebagai **tab tersendiri** di daftar tab cicilan. |
| [ ] | **UC-INS-02** | Detail Per-Tab Cicilan | Klik tab `[QA-DUMMY] Cicilan Laptop`. | Menampilkan ringkasan khusus cicilan tersebut: Total Pinjaman (`Rp 9.000.000`), Cicilan/Bulan (`Rp 1.500.000`), Sisa Kewajiban, progress `0/6 lunas (0%)`, dan daftar checklist seluruh 6 bulan tenor. |
| [ ] | **UC-INS-03** | Checklist Bayar Bulanan & Auto-Sync ke Beranda | Centang pembayaran bulan ke-1 (`Des 2026`) pada tab `[QA-DUMMY] Cicilan Laptop`. | Status bulan ke-1 berubah menjadi `Sudah Dibayar`, progress menjadi `1/6 lunas (17%)`, sisa kewajiban berkurang `Rp 1.500.000`; di Beranda (`/`) otomatis tercatat pengeluaran cicilan `Rp 1.500.000` berkategori `Cicilan / Paylater`. |
| [ ] | **UC-INS-04** | Uncheck Pembayaran Bulanan | Hapus centang pembayaran bulan ke-1. | Status kembali `Belum Dibayar`, progress kembali `0/6`, sisa kewajiban kembali penuh. |
| [ ] | **UC-INS-05** | Opsi Bunga Floating & Scan Simulasi Bank | Centang `Ada Bunga Floating` dan isi nominal floating; (opsional) uji upload gambar simulasi bank ke `Scan PDF / Foto Simulasi Bank`. | Field cicilan floating tampil dan masuk hitungan total kewajiban; scan memanggil `POST /api/installments/scan` dan mengisi field form. |
| [ ] | **UC-INS-06** | Hapus Cicilan | Klik tombol Hapus pada `[QA-DUMMY] Cicilan Laptop` → Konfirmasi. | Tab cicilan hilang, total cicilan bulanan & sisa kewajiban global berkurang, persisten setelah reload. |

---

### Page 6: Itinerary Perjalanan (`/itinerary`)
- **Component**: `components/pages/ItineraryPageView.js`
- **API**: `/api/itineraries`

| Status | ID | Business Process | Langkah Uji (Dummy Data) | Expected Result |
| :---: | :--- | :--- | :--- | :--- |
| [ ] | **UC-ITN-01** | Buat Itinerary Aktif (Multi-Currency + DatePicker) | Buka `/itinerary` → buat trip `itineraryActive` (`[QA-DUMMY] Tokyo Trip 2027`, mata uang `JPY`, `Start Date: 2027-05-10`, `End Date: 2027-05-15`). | Trip tampil dalam daftar aktif dengan format tanggal & mata uang `JPY` yang benar. |
| [ ] | **UC-ITN-02** | Tambah Agenda, Status Pre-Paid & Konfirmasi Aktual | Tambahkan `agenda1` (`Tiket Pesawat PP`, `80000 JPY`, tandai **Sudah Dibayar**) dan `agenda2` (`Hotel Shinjuku`, `60000 JPY`, belum dibayar). | Total estimasi `140.000 JPY`, porsi sudah dibayar `80.000 JPY`, sisa kebutuhan `60.000 JPY`; konfirmasi biaya aktual memperbarui total aktual. |
| [ ] | **UC-ITN-03** | Auto-Hide Itinerary yang Sudah Lewat | Buat `itineraryExpired` (`2025-01-10` s/d `2025-01-12`) atau muat halaman saat tanggal sekarang melewati `End Date`. | Trip yang `End Date`-nya sudah lewat otomatis disembunyikan dari daftar aktif (tidak mengganggu daftar trip mendatang & tabungan di `/financial-planner`). |
| [ ] | **UC-ITN-04** | Hapus Itinerary Dummy | Hapus `[QA-DUMMY] Tokyo Trip 2027` & `[QA-DUMMY] Bali Trip Lalu`. | Kedua trip terhapus bersih setelah reload. |

---

### Page 7: Route Ditahan / On-Hold (`/social` & `/social-journal`)
- **Route**: `app/social/page.js`, `app/social-journal/page.js`

| Status | ID | Business Process | Langkah Uji | Expected Result |
| :---: | :--- | :--- | :--- | :--- |
| [ ] | **UC-HOLD-01** | Redirect Otomatis & Tidak Ada di Navigasi | Akses langsung `/social` dan `/social-journal`; cek daftar menu navigasi di Desktop & Mobile. | Kedua URL otomatis redirect ke `/`; menu **Jelajah Kuliner / Social Journal** tidak muncul di navigasi. |

---

### Page 8: Admin Panel (`/admin`)
- **Route**: `app/admin/page.js`
- **API**: `/api/admin/login`, `/api/admin/verify`, `/api/admin/users`, `/api/admin/logs`

| Status | ID | Business Process | Langkah Uji | Expected Result |
| :---: | :--- | :--- | :--- | :--- |
| [ ] | **UC-ADM-01** | Proteksi & Login Admin | Buka `/admin` tanpa sesi admin → coba akses data. | Form login admin tampil; endpoint `/api/admin/users` menolak akses tanpa token admin valid (401/403). |
| [ ] | **UC-ADM-02** | Daftar User, Pencarian & Logout | Login dengan kredensial admin → cari `qa_dummy_user` → klik Logout. | Statistik & tabel user tampil, pencarian memfilter baris dengan benar, dan tombol Logout menghapus sesi admin. |

---

## 3. Skenario Integrasi Lintas Halaman (End-to-End Flow)

| Status | ID | Alur Integrasi | Verifikasi Kunci |
| :---: | :--- | :--- | :--- |
| [ ] | **UC-E2E-01** | **Dompet Digital → Beranda** | Pemakaian di `/wallets` muncul otomatis sebagai transaksi di `/` dengan nominal, merchant, dan kategori global yang sama. |
| [ ] | **UC-E2E-02** | **Catatan Cicilan → Beranda** | Centang lunas bulan aktif di `/installments` muncul otomatis sebagai transaksi berkategori `Cicilan / Paylater` di `/`. |
| [ ] | **UC-E2E-03** | **Itinerary → Jalur Keuangan** | Trip aktif di `/itinerary` otomatis muncul di **Rencana Tabungan Itinerary** (`/financial-planner`) dengan nilai tiket terbayar sudah dikurangi; trip lewat tidak muncul. |
| [ ] | **UC-E2E-04** | **Konsistensi Layout 60% Semua Halaman** | Pada desktop (`1440x900`), seluruh halaman (`/`, `/financial-planner`, `/wallets`, `/installments`, `/itinerary`) memiliki lebar konten `60%` terpusat dan menu kiri collapsible yang konsisten. |

---

## 4. Instruksi Eksekusi untuk AI Automated Test Runner

Saat AI diminta menjalankan pengujian otomatis berdasarkan dokumen ini:
1. **Jalankan berurutan**: `UC-AUTH` → `UC-DASH` → `UC-ITN` → `UC-FP` → `UC-WAL` → `UC-INS` → `UC-HOLD` → `UC-E2E` (dan `UC-ADM` jika kredensial admin tersedia).
2. **Cek konsol & network**: Catat setiap `console.error`, uncaught exception, atau HTTP `5xx` sebagai **FAIL**.
3. **Verifikasi persistensi**: Untuk setiap operasi Create/Update/Delete, lakukan `page.reload()` dan pastikan state UI tetap sesuai.
4. **Cleanup wajib**: Hapus seluruh data berprefix `[QA-DUMMY]` di akhir test run.
5. **Format Laporan Hasil**:

```markdown
| UC-ID | Viewport | Status | Bukti / Catatan Error |
| :--- | :--- | :---: | :--- |
| UC-DASH-03 | Desktop 1440x900 | PASS / FAIL / BLOCKED | Ringkasan hasil atau error |
```
