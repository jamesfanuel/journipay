/**
 * CatatStruk — Aplikasi Pencatat Keuangan Ringan
 * Foto Struk -> AI Gemini Extraction -> Google Sheets Pribadi
 */

import { enhanceAllSelects, syncSelectUI } from './select-ui.js';
import { I18N, getSavedLang, applyDomTranslations } from '../i18n.js';
import { CurrencyHelper } from '../currency.js';
import { GLOBAL_FORM_CATEGORIES } from '../categories.js';
import {
  resolvePlanCurrency,
  formatItineraryMoney,
  computeConfirmedAgendaActual,
  getCurrencyMeta,
  isItineraryExpired,
} from '../itinerary-currency.js';
import {
  DEMO_USER,
  DEMO_GROUPS,
  DEMO_GROUPS_META,
  DEMO_FRIENDS,
  DEMO_INCOMING_REQUESTS,
  DEMO_OUTGOING_REQUESTS,
  DEMO_TRANSACTIONS,
  DEMO_ITINERARIES,
  isDemoSession,
  startVisitorImpressionTracker,
} from '../demo-data.js';

const STORAGE_KEYS = {
  TXS: 'catatstruk_transactions_v1',
  SETTINGS: 'catatstruk_settings_v1',
  THEME: 'catatstruk_theme_v1',
  SHEET_SESSION: 'catatstruk_sheet_session_v1',
  AUTH: 'catatstruk_auth_v1',
  WHATS_NEW_READ: 'catatstruk_whats_new_read_v1_1',
  ITINERARIES: 'catatstruk_itineraries_v1',
  MERCHANTS: 'catatstruk_merchants_v1',
};

const MAX_BATCH_SCAN = 5;

const SHEET_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 jam

const CATEGORIES = {
  'Pengeluaran Sehari-hari': { color: '#0f766e', icon: '🛒' },
  'Cicilan / Paylater': { color: '#f97316', icon: '💳' },
  'Self Reward': { color: '#8b5cf6', icon: '🎁' },
  'Emergency': { color: '#ef4444', icon: '🚨' },
  'Persembahan': { color: '#14b8a6', icon: '🤲' },
  'Gaji (THP)': { color: '#10b981', icon: '💰' },
  'Food n Beverages': { color: '#0f766e', icon: '🍔' },
  'Utility': { color: '#0284c7', icon: '⚡' },
  'Daily Needs': { color: '#f59e0b', icon: '🛒' },
};

const EXTRA_CAT_COLORS = ['#ec4899', '#14b8a6', '#f97316', '#6366f1', '#10b981'];

function getCategoryMeta(catName) {
  if (CATEGORIES[catName]) return CATEGORIES[catName];
  if (catName) {
    let hash = 0;
    for (let i = 0; i < catName.length; i += 1) {
      hash = (hash * 31 + catName.charCodeAt(i)) >>> 0;
    }
    return { color: EXTRA_CAT_COLORS[hash % EXTRA_CAT_COLORS.length], icon: '🏷️' };
  }
  return CATEGORIES['Food n Beverages'];
}

function getUserUtilityStorageKey() {
  const uname = state.auth?.user?.username || 'guest';
  return `catatstruk_utility_cats_${uname}`;
}

function getFinPlanMaxBudget() {
  try {
    const uname = isDemoSession() ? DEMO_USER.username : (state.auth?.user?.username || 'guest');
    const raw = localStorage.getItem(`catatstruk_finplan_v1_${uname}`);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.plannedMaxBudget === 'number' && parsed.plannedMaxBudget > 0) {
      return Math.round(parsed.plannedMaxBudget);
    }
    const salary = Math.max(0, Number(parsed?.monthlySalary) || 0) + Math.max(0, Number(parsed?.sideIncome) || 0);
    if (salary > 0) {
      const needs = Number.isFinite(Number(parsed?.capNeedsPct)) ? Number(parsed.capNeedsPct) : 50;
      const debt = Number.isFinite(Number(parsed?.capDebtPct)) ? Number(parsed.capDebtPct) : 30;
      const reward = Number.isFinite(Number(parsed?.capRewardPct)) ? Number(parsed.capRewardPct) : 10;
      return Math.round(salary * ((needs + debt + reward) / 100));
    }
  } catch { }
  return 0;
}

function getSelectedBudgetYear() {
  const raw = String(state.selectedMonth || state.selectedPeriod || getCurrentMonth());
  const m = raw.match(/(\d{4})/);
  return m ? m[1] : String(new Date().getFullYear());
}

function getMonthlyBudgetForYear(targetYear) {
  const yr = String(targetYear || getSelectedBudgetYear()).slice(0, 4);
  const currentYr = String(new Date().getFullYear());

  // 1. Cek budget tersimpan khusus untuk tahun ini
  const map = state.settings?.monthlyBudgetsByYear && typeof state.settings.monthlyBudgetsByYear === 'object'
    ? state.settings.monthlyBudgetsByYear
    : {};
  if (Number(map[yr]) > 0) {
    return Math.round(Number(map[yr]));
  }

  // 2. Untuk tahun berjalan, utamakan budget dari Jalur Keuangan
  if (yr === currentYr) {
    const finPlanBudget = getFinPlanMaxBudget();
    if (finPlanBudget > 0) return finPlanBudget;
  }

  // 3. Untuk tahun lampau, coba ambil dari histori gaji (salaryJourney) di Jalur Keuangan
  try {
    const uname = isDemoSession() ? DEMO_USER.username : (state.auth?.user?.username || 'guest');
    const raw = localStorage.getItem(`catatstruk_finplan_v1_${uname}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      const journey = Array.isArray(parsed?.salaryJourney) ? parsed.salaryJourney : [];
      const yrNum = parseInt(yr, 10);
      const exactOrPrev = journey
        .filter((j) => Number(j?.year) > 0 && Number(j?.year) <= yrNum && Number(j?.salary) > 0)
        .sort((a, b) => Number(b.year) - Number(a.year))[0];
      if (exactOrPrev && Number(exactOrPrev.salary) > 0) {
        return Math.round(Number(exactOrPrev.salary));
      }
    }
  } catch { }

  // 4. Fallback cerdas: hitung dari rata-rata transaksi bulanan di tahun tersebut
  const yearTxs = (state.transactions || []).filter(
    (t) => t.status !== 'outstanding' && String(t.date || '').startsWith(`${yr}-`)
  );
  if (yearTxs.length > 0) {
    const monthTotals = new Map();
    for (const tx of yearTxs) {
      const ym = String(tx.date || '').slice(0, 7);
      monthTotals.set(ym, (monthTotals.get(ym) || 0) + (Number(tx.total) || 0));
    }
    const activeMonths = Math.max(1, monthTotals.size);
    const totalYearSpent = Array.from(monthTotals.values()).reduce((s, v) => s + v, 0);
    const avgMonthly = totalYearSpent / activeMonths;
    if (avgMonthly > 0) {
      const rounded = Math.max(100000, Math.round(avgMonthly / 100000) * 100000);
      // Simpan otomatis ke map per tahun agar konsisten
      if (!state.settings.monthlyBudgetsByYear || typeof state.settings.monthlyBudgetsByYear !== 'object') {
        state.settings.monthlyBudgetsByYear = {};
      }
      state.settings.monthlyBudgetsByYear[yr] = rounded;
      return rounded;
    }
  }

  return Number(state.settings.monthlyBudget) || 3000000;
}

function setMonthlyBudgetForYear(targetYear, amount) {
  const yr = String(targetYear || getSelectedBudgetYear()).slice(0, 4);
  const cleanAmt = Math.max(0, Math.round(Number(amount) || 0));
  if (cleanAmt <= 0) return;
  if (!state.settings.monthlyBudgetsByYear || typeof state.settings.monthlyBudgetsByYear !== 'object') {
    state.settings.monthlyBudgetsByYear = {};
  }
  state.settings.monthlyBudgetsByYear[yr] = cleanAmt;
  if (yr === String(new Date().getFullYear())) {
    state.settings.monthlyBudget = cleanAmt;
  }
  saveSettings();
}

function loadUserUtilityCategories() {
  try {
    const raw = localStorage.getItem(getUserUtilityStorageKey());
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((s) => typeof s === 'string' && s.trim()) : [];
  } catch {
    return [];
  }
}

function saveUserUtilityCategory(name) {
  const clean = String(name || '').trim();
  if (!clean || CATEGORIES[clean]) return;
  const list = loadUserUtilityCategories();
  if (!list.some((x) => x.toLowerCase() === clean.toLowerCase())) {
    list.push(clean);
    try {
      localStorage.setItem(getUserUtilityStorageKey(), JSON.stringify(list.slice(0, 50)));
    } catch { }
  }
  syncUserUtilityUI();
}

function syncUserUtilityUI() {
  const customList = loadUserUtilityCategories();
  const datalist = $('user-utility-datalist');
  if (datalist) {
    datalist.innerHTML = customList.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('');
  }
  const filterSel = $('category-filter');
  if (filterSel) {
    const prev = filterSel.value || 'all';
    filterSel.querySelectorAll('option[data-user-utility="1"]').forEach((opt) => opt.remove());
    customList.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = `⚡ ${c}`;
      opt.dataset.userUtility = '1';
      filterSel.appendChild(opt);
    });
    if (Array.from(filterSel.options).some((o) => o.value === prev)) {
      filterSel.value = prev;
    }
    syncSelectUI(filterSel);
  }
}

const GAS_CODE = `function doGet(e) {
  try {
    var sheetUrl = e && e.parameter && e.parameter.sheetUrl ? String(e.parameter.sheetUrl) : '';
    var ss = sheetUrl ? SpreadsheetApp.openByUrl(sheetUrl) : SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('CatatStruk') || ss.getSheets()[0];
    if (!sheet || sheet.getLastRow() <= 1) {
      return jsonOut({ ok: true, rows: [] });
    }
    var values = sheet.getDataRange().getValues();
    var rows = [];
    var currentMeta = null;
    for (var i = 1; i < values.length; i++) {
      var r = values[i];
      var itemCell = String(r[4] || '').trim();
      if (!r[0] && itemCell.toUpperCase() === 'TOTAL') continue;
      if (!r[0] && !itemCell && !r[2]) continue;
      if (r[0]) {
        currentMeta = {
          id: String(r[0]),
          date: r[1] instanceof Date ? Utilities.formatDate(r[1], ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd') : String(r[1] || '').slice(0, 10),
          merchant: String(r[2] || 'Struk'),
          category: String(r[3] || 'Lainnya'),
          paymentMethod: String(r[6] || 'QRIS'),
          notes: String(r[7] || '')
        };
      }
      if (!currentMeta) continue;
      rows.push({
        id: currentMeta.id,
        date: currentMeta.date,
        merchant: currentMeta.merchant,
        category: currentMeta.category,
        itemsText: itemCell,
        total: Math.max(0, Number(r[5]) || 0),
        paymentMethod: currentMeta.paymentMethod,
        notes: currentMeta.notes
      });
    }
    return jsonOut({ ok: true, rows: rows });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    if (data.action === 'ping') {
      return jsonOut({ ok: true, message: 'Connected to CatatStruk!' });
    }

    var ss = data.sheetUrl ? SpreadsheetApp.openByUrl(String(data.sheetUrl)) : SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('CatatStruk') || ss.getSheets()[0] || ss.insertSheet('CatatStruk');

    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        'ID', 'Tanggal', 'Toko', 'Kategori',
        'Item', 'Total (Rp)', 'Metode Bayar', 'Catatan', 'Synced At'
      ]);
      sheet.getRange(1, 1, 1, 9).setFontWeight('bold');
    } else {
      var lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        var lastItemVal = String(sheet.getRange(lastRow, 5).getValue() || '').trim().toUpperCase();
        var lastIdVal = String(sheet.getRange(lastRow, 1).getValue() || '').trim();
        if (!lastIdVal && lastItemVal === 'TOTAL') sheet.deleteRow(lastRow);
      }
    }

    var rows = Array.isArray(data.rows) ? data.rows : [data];
    var groups = [];
    var groupMap = {};
    rows.forEach(function(r) {
      var key = String(r.id || ('row_' + groups.length));
      if (!groupMap[key]) {
        groupMap[key] = [];
        groups.push(groupMap[key]);
      }
      groupMap[key].push(r);
    });

    var mergeCols = [1, 2, 3, 4, 7, 8, 9];
    groups.forEach(function(grp) {
      var startRow = sheet.getLastRow() + 1;
      grp.forEach(function(r, idx) {
        var syncedText = r.syncedAt
          ? "'" + String(r.syncedAt)
          : "'" + Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm:ss');
        sheet.appendRow([
          idx === 0 ? (r.id || '') : '',
          idx === 0 ? (r.date || '') : '',
          idx === 0 ? (r.merchant || '') : '',
          idx === 0 ? (r.category || '') : '',
          r.itemsText || '',
          Math.max(0, Number(r.total) || 0),
          idx === 0 ? (r.paymentMethod || '') : '',
          idx === 0 ? (r.notes || '') : '',
          idx === 0 ? syncedText : ''
        ]);
      });
      if (grp.length > 1) {
        mergeCols.forEach(function(col) {
          sheet.getRange(startRow, col, grp.length, 1).merge().setVerticalAlignment('middle');
        });
      }
    });

    var lastDataRow = sheet.getLastRow();
    if (lastDataRow >= 2) {
      var totalRow = lastDataRow + 1;
      sheet.appendRow(['', '', '', '', 'TOTAL', '=SUM(F2:F' + lastDataRow + ')', '', '', '']);
      sheet.getRange(totalRow, 1, 1, 9).setFontWeight('bold').setBackground('#e6f4f1');
      sheet.getRange(2, 6, totalRow - 1, 1).setNumberFormat('"Rp "#,##0');
    }

    return jsonOut({ ok: true, count: rows.length });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}`;

const DEMO_RECEIPTS = [
  {
    merchant: 'Kopi Kenangan',
    category: 'Self Reward',
    paymentMethod: 'QRIS',
    total: 42000,
    items: [
      { name: 'Kopi Kenangan Mantan (L)', qty: 1, price: 24000 },
      { name: 'Roti Coklat Klasik', qty: 1, price: 18000 },
    ],
    notes: 'Ngopi sore',
  },
  {
    merchant: 'Indomaret Point',
    category: 'Daily Needs',
    paymentMethod: 'Debit',
    total: 76500,
    items: [
      { name: 'Air Mineral 1.5L', qty: 2, price: 12000 },
      { name: 'Sabun Cuci Cair 800ml', qty: 1, price: 29500 },
      { name: 'Roti Tawar Gandum', qty: 1, price: 19000 },
      { name: 'Teh Botol 450ml', qty: 2, price: 16000 },
    ],
    notes: 'Belanja harian',
  },
  {
    merchant: 'GoRide / Gojek',
    category: 'Daily Needs',
    paymentMethod: 'E-Wallet',
    total: 28000,
    items: [{ name: 'Perjalanan Stasiun - Kantor', qty: 1, price: 28000 }],
    notes: 'Transport pagi',
  },
  {
    merchant: 'Apotek K-24',
    category: 'Emergency',
    paymentMethod: 'QRIS',
    total: 54000,
    items: [
      { name: 'Vitamin C 500mg', qty: 1, price: 32000 },
      { name: 'Plester Luka Box', qty: 1, price: 22000 },
    ],
    notes: 'Stok P3K',
  },
];

// App State
let state = {
  transactions: [],
  settings: {
    geminiKey: '',
    geminiModel: 'gemini-flash-lite-latest',
    sheetUrl: '',
    autoSync: true,
    monthlyBudget: 3000000,
    monthlyBudgetsByYear: {},
  },
  selectedPeriod: getCurrentMonth(),
  selectedMonth: getCurrentMonth(),
  selectedPeriods: [getCurrentMonth()],
  categoryFilter: 'all',
  searchQuery: '',
  txPage: 1,
  pendingThumb: '',
  activeTab: 'expense',
  knownUsers: [],
  friends: [],
  groups: [],
  groupsMeta: [],
  maxFriends: 50,
  scanQueue: [],
  scanBatchTotal: 0,
  scanBatchDone: 0,
};

// DOM Helpers
const $ = (id) => document.getElementById(id);

function getCurrentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getTodayDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getLocalSyncedAt() {
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  return `${date} ${time}`;
}

function formatRupiah(num) {
  return CurrencyHelper.formatRp(Math.max(0, Number(num) || 0));
}

function formatNumberID(num) {
  const safe = Math.max(0, Math.round(Number(num) || 0));
  return safe > 0 ? CurrencyHelper.formatInput(safe) : '';
}

function parseRupiahInput(val) {
  return CurrencyHelper.parse(val);
}

function bindCurrencyInput(inputEl, onChange) {
  inputEl.addEventListener('input', () => {
    const numeric = CurrencyHelper.parse(inputEl.value);
    inputEl.value = numeric > 0 ? CurrencyHelper.formatInput(numeric) : '';
    if (onChange) onChange(numeric);
  });
}

function formatDateID(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate).trim())) return '-';
  const [y, m, d] = String(isoDate).trim().split('-').map(Number);
  if (!y || !m || !d) return '-';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${d} ${months[(m || 1) - 1]} ${y}`;
}

function formatMonthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  return `${months[(m || 1) - 1]} ${y}`;
}

const TOAST_EN_MAP = {
  'Struk berhasil dibaca AI!': 'Receipt extracted by AI!',
  'Struk dibaca dengan OCR Lokal! Silakan cek kembali.': 'Receipt read with Local OCR! Please double-check.',
  'Lengkapi detail struk secara manual.': 'Please fill in the receipt details manually.',
  'Gagal memproses gambar struk.': 'Failed to process receipt image.',
  'Harap isi & verifikasi email akun Anda dengan OTP terlebih dahulu.': 'Please enter and verify your account email with OTP first.',
  'Hubungkan Google Sheet dulu di menu Pengaturan.': 'Please connect your Google Sheet in Settings first.',
  'Semua struk sudah tersinkron ke Google Sheet!': 'All receipts are already synced to Google Sheet!',
  'Berhasil diaccept ke Expense & Google Sheet!': 'Accepted to Expenses & Google Sheet!',
  'Berhasil diaccept ke Expense (sinkron Sheet tertunda).': 'Accepted to Expenses (Sheet sync pending).',
  'Berhasil diaccept & dipindahkan ke Expense!': 'Accepted & moved to Expenses!',
  'Gagal menerima transaksi outstanding.': 'Failed to accept outstanding transaction.',
  'Tagihan outstanding ditolak.': 'Outstanding bill declined.',
  'Ditandai Sudah Diklaim & otomatis dikeluarkan dari Expenses.': 'Marked as Claimed & automatically removed from Expenses.',
  'Ditandai Belum Diklaim & kembali ke daftar Expenses.': 'Marked as Unclaimed & returned to Expenses.',
  'Masukkan link Google Sheet yang valid terlebih dahulu.': 'Please enter a valid Google Sheet link first.',
  'Google Sheet terhubung! Siap foto struk.': 'Google Sheet connected! Ready to scan receipts.',
  'Google Sheet masih kosong.': 'Google Sheet is still empty.',
  'Anda telah logout.': 'You have signed out.',
  'Tidak ada data untuk diexport di bulan ini.': 'No data to export for this period.',
  'File CSV berhasil diunduh!': 'CSV file downloaded!',
  'Struk berhasil dicatat!': 'Receipt saved successfully!',
  'Struk demo tercatat di aplikasi!': 'Demo receipt saved in the app!',
  'Tersimpan di Google Sheet & Database!': 'Saved to Google Sheet & Database!',
  'Tersimpan di database (sinkron Sheet tertunda).': 'Saved to database (Sheet sync pending).',
  '💡 Hubungkan Google Sheet di Settings untuk aktifkan Sync.': '💡 Connect Google Sheet in Settings to enable Sync.',
};

const TOAST_JA_MAP = {
  'Struk berhasil dibaca AI!': 'AIがレシートを読み取りました！',
  'Struk dibaca dengan OCR Lokal! Silakan cek kembali.': 'ローカルOCRで読み取りました。内容をご確認ください。',
  'Lengkapi detail struk secara manual.': 'レシートの詳細を手動で入力してください。',
  'Gagal memproses gambar struk.': 'レシート画像の処理に失敗しました。',
  'Harap isi & verifikasi email akun Anda dengan OTP terlebih dahulu.': '先にメールアドレスをOTPで認証してください。',
  'Hubungkan Google Sheet dulu di menu Pengaturan.': '先に設定からGoogleシートを連携してください。',
  'Semua struk sudah tersinkron ke Google Sheet!': 'すべてのレシートはGoogleシートと同期済みです！',
  'Berhasil diaccept ke Expense & Google Sheet!': '支出に追加し、Googleシートへ同期しました！',
  'Berhasil diaccept ke Expense (sinkron Sheet tertunda).': '支出に追加しました（シート同期は保留中）。',
  'Berhasil diaccept & dipindahkan ke Expense!': '承認して支出へ移動しました！',
  'Gagal menerima transaksi outstanding.': '割り勘請求の承認に失敗しました。',
  'Tagihan outstanding ditolak.': '割り勘請求を辞退しました。',
  'Ditandai Sudah Diklaim & otomatis dikeluarkan dari Expenses.': '請求済みに変更し、支出一覧から除外しました。',
  'Ditandai Belum Diklaim & kembali ke daftar Expenses.': '未請求に戻し、支出一覧へ戻しました。',
  'Masukkan link Google Sheet yang valid terlebih dahulu.': '有効なGoogleシートのリンクを入力してください。',
  'Google Sheet terhubung! Siap foto struk.': 'Googleシートを連携しました！レシート撮影の準備完了です。',
  'Google Sheet masih kosong.': 'Googleシートはまだ空です。',
  'Anda telah logout.': 'ログアウトしました。',
  'Tidak ada data untuk diexport di bulan ini.': 'この期間にエクスポートするデータがありません。',
  'File CSV berhasil diunduh!': 'CSVファイルをダウンロードしました！',
  'Struk berhasil dicatat!': 'レシートを保存しました！',
  'Struk demo tercatat di aplikasi!': 'デモレシートをアプリに保存しました！',
  'Tersimpan di Google Sheet & Database!': 'Googleシートとデータベースに保存しました！',
  'Tersimpan di database (sinkron Sheet tertunda).': 'データベースに保存しました（シート同期は保留中）。',
  '💡 Hubungkan Google Sheet di Settings untuk aktifkan Sync.': '💡 設定でGoogleシートを連携すると同期が有効になります。',
};

const TOAST_ES_MAP = {
  'Struk berhasil dibaca AI!': '¡Recibo extraído por IA!',
  'Struk dibaca dengan OCR Lokal! Silakan cek kembali.': '¡Recibo leído con OCR local! Por favor verifica.',
  'Lengkapi detail struk secara manual.': 'Completa los detalles del recibo manualmente.',
  'Gagal memproses gambar struk.': 'Error al procesar la imagen del recibo.',
  'Harap isi & verifikasi email akun Anda dengan OTP terlebih dahulu.': 'Primero ingresa y verifica tu correo con OTP.',
  'Hubungkan Google Sheet dulu di menu Pengaturan.': 'Primero conecta tu Google Sheet en Ajustes.',
  'Semua struk sudah tersinkron ke Google Sheet!': '¡Todos los recibos están sincronizados con Google Sheet!',
  'Berhasil diaccept ke Expense & Google Sheet!': '¡Aceptado en Gastos y Google Sheet!',
  'Berhasil diaccept ke Expense (sinkron Sheet tertunda).': 'Aceptado en Gastos (sincronización pendiente).',
  'Berhasil diaccept & dipindahkan ke Expense!': '¡Aceptado y movido a Gastos!',
  'Gagal menerima transaksi outstanding.': 'Error al aceptar la cuenta pendiente.',
  'Tagihan outstanding ditolak.': 'Cuenta pendiente rechazada.',
  'Ditandai Sudah Diklaim & otomatis dikeluarkan dari Expenses.': 'Marcado como Reclamado y quitado de Gastos.',
  'Ditandai Belum Diklaim & kembali ke daftar Expenses.': 'Marcado como Pendiente y devuelto a Gastos.',
  'Masukkan link Google Sheet yang valid terlebih dahulu.': 'Ingresa primero un enlace válido de Google Sheet.',
  'Google Sheet terhubung! Siap foto struk.': '¡Google Sheet conectado! Listo para escanear recibos.',
  'Google Sheet masih kosong.': 'El Google Sheet aún está vacío.',
  'Anda telah logout.': 'Has cerrado sesión.',
  'Tidak ada data untuk diexport di bulan ini.': 'No hay datos para exportar en este período.',
  'File CSV berhasil diunduh!': '¡Archivo CSV descargado!',
  'Struk berhasil dicatat!': '¡Recibo guardado con éxito!',
  'Struk demo tercatat di aplikasi!': '¡Recibo de prueba guardado en la app!',
  'Tersimpan di Google Sheet & Database!': '¡Guardado en Google Sheet y Base de Datos!',
  'Tersimpan di database (sinkron Sheet tertunda).': 'Guardado en base de datos (Sheet pendiente).',
  '💡 Hubungkan Google Sheet di Settings untuk aktifkan Sync.': '💡 Conecta Google Sheet en Ajustes para activar Sync.',
};

function showToast(msg, type = 'info', enMsg = '') {
  const container = $('toast-container');
  if (!container) return;
  const lang = getSavedLang();
  const finalMsg = lang === 'es'
    ? (TOAST_ES_MAP[msg] || enMsg || msg)
    : lang === 'ja'
      ? (TOAST_JA_MAP[msg] || enMsg || msg)
      : lang === 'en'
        ? (enMsg || TOAST_EN_MAP[msg] || msg)
        : msg;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = finalMsg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

let isLoggingOut = false;

function showLoginLoading(text = 'Memverifikasi akun…') {
  const overlay = $('login-loading-overlay');
  const textEl = $('login-loading-text');
  if (!overlay) return;
  if (textEl) textEl.textContent = text;
  overlay.classList.remove('hidden');
  document.body.classList.add('scroll-locked');
}

function hideLoginLoading() {
  if (isLoggingOut) return;
  const overlay = $('login-loading-overlay');
  if (!overlay) return;
  overlay.classList.add('login-loading-fadeout');
  setTimeout(() => {
    overlay.classList.add('hidden');
    overlay.classList.remove('login-loading-fadeout');
    document.body.classList.remove('scroll-locked');
  }, 350);
}

let latestVersionTag = '';
let cachedVersionSections = null;

function getWhatsNewReadKey() {
  return `${STORAGE_KEYS.WHATS_NEW_READ}_${latestVersionTag}`;
}

function hasReadWhatsNew() {
  try {
    const dbSeen = String(state.auth?.user?.seen_version || '').trim();
    if (dbSeen) {
      return dbSeen === latestVersionTag;
    }
    return localStorage.getItem(getWhatsNewReadKey()) === '1';
  } catch {
    return false;
  }
}

async function markWhatsNewSeen() {
  try {
    localStorage.setItem(getWhatsNewReadKey(), '1');
  } catch { }
  if (state.auth?.user) {
    state.auth.user.seen_version = latestVersionTag;
    saveAuthSession(state.auth);
  }
  updateWhatsNewBadge();
  if (state.auth?.token) {
    fetch('/api/auth/seen-version', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ version: latestVersionTag }),
    }).catch(() => { });
  }
}

function updateWhatsNewBadge() {
  const badge = $('whats-new-badge');
  if (!badge) return;
  badge.classList.toggle('hidden', hasReadWhatsNew());
}

function renderWhatsNewContent() {
  const scrollBox = $('whats-new-scroll-body');
  const titleEl = $('whats-new-title');
  const subEl = $('whats-new-subtitle');
  const okBtn = $('btn-whats-new-ok');
  if (!scrollBox) return;

  const lang = getSavedLang();
  const wnMap = {
    en: {
      title: 'New Features in JourniPay',
      sub: 'Financial Path, Digital Wallets, Installments Tracker & Live Assets.',
      ok: "Got it, let's explore",
      r1t: 'Financial Path & Future Targets',
      r1d: 'Track first-to-current salary + side income, Debit/Credit monthly journal, live Stocks/Gold/Bitcoin assets, and required salary for house, car, wedding & custom goals.',
      r2t: 'Digital Wallets & Auto Expense Sync',
      r2d: 'Stacked wallet cards with bounce & sheen effects, distinct Allocated vs Used colors, and automatic syncing of wallet spending to Dashboard expenses.',
      r3t: 'Per-Tab Installments & Payment To-Do',
      r3d: 'Separate tab per installment with total loan, Fixed/Floating rate tracking, bank simulation scan, and monthly payment checklists that auto-sync to Dashboard.',
      r4t: 'Smart Itinerary Savings & Global Categories',
      r4d: 'Departure-date savings planner with pre-paid ticket deductions, auto-hiding of past trips, and one unified global category list across every page.',
    },
    id: {
      title: 'Fitur Baru di JourniPay',
      sub: 'Jalur Keuangan, Dompet Digital, Catatan Cicilan & Aset Realtime.',
      ok: 'Sip, Mulai Jelajahi',
      r1t: 'Jalur Keuangan & Target Masa Depan',
      r1d: 'Catat histori gaji pertama hingga sekarang + pemasukan sampingan, jurnal Debet/Kredit bulanan, aset Saham/Emas/Bitcoin live, serta kalkulator rumah, mobil, wedding & barang impian.',
      r2t: 'Dompet Digital & Sinkron Otomatis',
      r2d: 'Kartu dompet bertumpuk dengan animasi bounce & cahaya, pembeda warna Alokasi vs Terpakai, dan pemakaian saldo otomatis tercatat ke Pengeluaran Beranda.',
      r3t: 'Catatan Cicilan per Tab & To-Do Bayar',
      r3d: 'Tab terpisah per nama cicilan lengkap dengan total pinjaman, bunga Fixed/Floating, scan simulasi bank, serta checklist bayar bulanan yang otomatis masuk ke Beranda.',
      r4t: 'Tabungan Itinerary & Kategori Global',
      r4d: 'Target nabung sebelum tanggal berangkat (tiket terbayar otomatis dikurangi), trip yang sudah lewat otomatis disembunyikan, dan 1 kategori global untuk semua halaman.',
    },
    ja: {
      title: 'JourniPay の新機能',
      sub: 'マネーパス、デジタル財布、分割払い管理＆リアルタイム資産。',
      ok: 'さっそく使ってみる',
      r1t: 'マネーパス＆将来目標シミュレーター',
      r1d: '初任給から現在までの推移と副収入、借方/貸方履歴、株・金・ビットコインのリアルタイム価格、住宅・車・結婚資金の必要年収を計算。',
      r2t: 'デジタル財布＆支出自動連携',
      r2d: 'バウンス＆光沢エフェクト付きカード、予算と使用額の色分け、ダッシュボード支出への自動記録に対応。',
      r3t: 'タブ別分割払い＆支払いチェックリスト',
      r3d: 'ローンごとにタブを分離し、固定/変動金利、完済予定日、毎月の支払いチェックからダッシュボードへの自動連携を提供。',
      r4t: 'スマート旅程積立＆共通カテゴリ',
      r4d: '出発日までの毎月積立計算、過去の旅程の自動非表示、全ページ共通のグローバルカテゴリを導入。',
    },
    es: {
      title: 'Nuevas Funciones en JourniPay',
      sub: 'Ruta Financiera, Billeteras Digitales, Control de Cuotas y Activos en Vivo.',
      ok: 'Entendido, vamos a explorar',
      r1t: 'Ruta Financiera y Metas Futuras',
      r1d: 'Registra tu evolución salarial + ingresos extra, diario Débito/Crédito, acciones/oro/Bitcoin en vivo y calcula el salario para casa, auto o boda.',
      r2t: 'Billeteras Digitales y Sincronización',
      r2d: 'Tarjetas apiladas con animación bounce y brillo, colores distintos para Asignado vs Usado y registro automático en gastos del Inicio.',
      r3t: 'Cuotas por Pestaña y Lista de Pagos',
      r3d: 'Una pestaña por cada cuota con total del préstamo, tasa fija/variable y checklist mensual sincronizado con tus gastos.',
      r4t: 'Ahorro para Viajes y Categorías Globales',
      r4d: 'Cálculo de ahorro antes de la fecha de salida, ocultación automática de viajes pasados y una lista global única de categorías.',
    },
    ko: {
      title: 'JourniPay 새 기능',
      sub: '재무 경로, 디지털 지갑, 할부 관리 및 실시간 자산.',
      ok: '확인하고 시작하기',
      r1t: '재무 경로 및 미래 목표 계산기',
      r1d: '첫 월급부터 현재까지의 성장 + 부수입, 차변/대변 장부, 주식/금/비트코인 실시간 시세 및 주택·자동차·결혼 목표 급여 계산.',
      r2t: '디지털 지갑 및 지출 자동 연동',
      r2d: '바운스 & 광택 효과 카드, 배정/사용 금액 색상 구분, 대시보드 지출 자동 기록 지원.',
      r3t: '할부별 탭 및 납부 체크리스트',
      r3d: '할부 항목별 탭, 총 대출액·고정/변동금리 관리 및 체크 시 대시보드 지출 자동 반영.',
      r4t: '여행 저축 계획 및 통합 카테고리',
      r4d: '출발일 전 월 저축액 계산, 지난 일정 자동 숨김 및 모든 페이지 공통 카테고리 적용.',
    },
    zh: {
      title: 'JourniPay 全新功能',
      sub: '财务路径、数字钱包、分期账单与实时资产。',
      ok: '知道了，开始探索',
      r1t: '财务路径与未来目标测算',
      r1d: '记录主业与副业收入成长、借贷月度流水、股票/黄金/比特币实时行情，并测算买房、买车、婚礼所需月薪。',
      r2t: '数字钱包与支出自动同步',
      r2d: '叠层卡片弹性光效、预算与已用金额双色区分，消费自动同步至首页支出。',
      r3t: '分期标签页与还款待办清单',
      r3d: '按分期名称自动分标签管理总借款与固定/浮动利率，勾选已还自动记入首页支出。',
      r4t: '行程储蓄计划与全局分类',
      r4d: '按出发日期计算月储蓄（自动扣减已付机票）、过期行程自动隐藏，全站统一全局分类。',
    },
  };
  const wnCopy = wnMap[lang] || wnMap.en;

  if (titleEl) titleEl.textContent = wnCopy.title;
  if (subEl) subEl.textContent = wnCopy.sub;
  if (okBtn) okBtn.textContent = wnCopy.ok;

  const svgs = [
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
  ];

  const rows = [
    { svg: svgs[0], title: wnCopy.r1t, text: wnCopy.r1d },
    { svg: svgs[1], title: wnCopy.r2t, text: wnCopy.r2d },
    { svg: svgs[2], title: wnCopy.r3t, text: wnCopy.r3d },
    { svg: svgs[3], title: wnCopy.r4t, text: wnCopy.r4d },
  ];

  scrollBox.innerHTML = rows
    .map(
      (r) => `
      <div class="whats-new-wa-row">
        <span class="whats-new-wa-icon" aria-hidden="true">${r.svg}</span>
        <div>
          <strong class="whats-new-cs-item-title">${escapeHtml(r.title)}</strong>
          <p class="whats-new-wa-text">${escapeHtml(r.text)}</p>
        </div>
      </div>
    `
    )
    .join('');
}

async function loadWhatsNewFromVersionMd() {
  renderWhatsNewContent();
  return [];
}

function checkWhatsNewScrollBottom() {
  const okBtn = $('btn-whats-new-ok');
  if (okBtn) okBtn.disabled = false;
}

async function syncLatestVersionTag(forceRefresh = false) {
  if (!forceRefresh && Array.isArray(cachedVersionSections) && cachedVersionSections.length > 0 && latestVersionTag) {
    return cachedVersionSections;
  }
  try {
    const res = await fetch('/api/version', { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.ok) {
      if (data.latestVersion) latestVersionTag = String(data.latestVersion);
      if (Array.isArray(data.versions)) cachedVersionSections = data.versions;
    }
  } catch { }
  return cachedVersionSections || [];
}

async function openWhatsNewModal() {
  await syncLatestVersionTag(true);
  renderWhatsNewContent();
  const okBtn = $('btn-whats-new-ok');
  const closeBtn = $('btn-close-whats-new');
  if (closeBtn) closeBtn.classList.remove('hidden');
  if (okBtn) okBtn.disabled = false;
  openModal('modal-whats-new');
}

async function maybeShowWhatsNew() {
  await syncLatestVersionTag();
  renderWhatsNewContent();
  updateWhatsNewBadge();
  if (!hasReadWhatsNew()) {
    openWhatsNewModal();
  }
}

// Persistence (Link Google Sheet disimpan di database user, bukan localStorage)
function loadSheetSession() {
  return String(state.auth?.user?.sheet_url || '').trim();
}

function saveSheetSession(url) {
  const clean = String(url || '').trim();
  state.settings.sheetUrl = clean;
  if (state.auth?.user) {
    state.auth.user.sheet_url = clean;
    saveAuthSession(state.auth);
  }
}

function getAuthHeaders(extra = {}) {
  const headers = { 'Content-Type': 'application/json', ...extra };
  if (state.auth?.token) {
    headers.Authorization = `Bearer ${state.auth.token}`;
  }
  return headers;
}

async function saveSheetUrlToDb(url) {
  const clean = String(url || '').trim();
  const res = await fetch('/api/auth/save-sheet', {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ sheetUrl: clean }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Gagal menyimpan link Google Sheet ke database.');
  }
  saveAuthSession({ user: data.user, token: state.auth.token });
  state.settings.sheetUrl = data.user.sheet_url || '';
}

function loadState() {
  try {
    localStorage.removeItem(STORAGE_KEYS.SHEET_SESSION);
    state.transactions = [];
    const rawSettings = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (rawSettings) state.settings = { ...state.settings, ...JSON.parse(rawSettings) };
    if (['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-flash-lite', 'gemini-3.5-flash-lite'].includes(state.settings.geminiModel)) {
      state.settings.geminiModel = 'gemini-flash-lite-latest';
    }
    const theme = localStorage.getItem(STORAGE_KEYS.THEME) || 'light';
    applyTheme(theme);
  } catch (e) {
    console.error('Failed to load state:', e);
  }
}

const TX_THUMBS_KEY = 'catatstruk_tx_thumbs_v1';

function readTxThumbsCache() {
  try {
    const raw = localStorage.getItem(TX_THUMBS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveTransactions() {
  // Simpan cache thumbnail foto struk secara lokal agar tetap tampil setelah refresh
  try {
    const prev = readTxThumbsCache();
    (state.transactions || []).forEach((t) => {
      if (t?.id && t?.thumb) prev[t.id] = t.thumb;
    });
    const entries = Object.entries(prev).slice(-60);
    localStorage.setItem(TX_THUMBS_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch { }
}

function saveSettings() {
  const { sheetUrl, ...rest } = state.settings;
  localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(rest));
  saveSheetSession(sheetUrl);
}

// Theme
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(STORAGE_KEYS.THEME, theme);
  const isDark = theme === 'dark';
  document.querySelector('.icon-sun')?.classList.toggle('hidden', isDark);
  document.querySelector('.icon-moon')?.classList.toggle('hidden', !isDark);
}

// Image Compression (keeps localStorage tiny & Gemini upload fast)
function compressImage(fileOrDataUrl, maxWidth = 1024, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxWidth / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = reject;

    if (typeof fileOrDataUrl === 'string') {
      img.src = fileOrDataUrl;
    } else {
      const reader = new FileReader();
      reader.onload = (e) => { img.src = e.target.result; };
      reader.onerror = reject;
      reader.readAsDataURL(fileOrDataUrl);
    }
  });
}

// Generate realistic demo receipt image on canvas
function createDemoReceiptImage(demo) {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#fafaf9';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#1c1917';
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(demo.merchant.toUpperCase(), 210, 60);

  ctx.font = '14px monospace';
  ctx.fillStyle = '#57534e';
  ctx.fillText('STRUK PEMBAYARAN RESMI', 210, 88);
  ctx.fillText(getTodayDate() + '  ' + demo.paymentMethod, 210, 112);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1c1917';
  ctx.fillText('----------------------------------------', 26, 145);

  let y = 180;
  demo.items.forEach((item) => {
    ctx.font = '15px monospace';
    ctx.fillText(`${item.name.slice(0, 24)} x${item.qty}`, 28, y);
    ctx.textAlign = 'right';
    ctx.fillText(formatRupiah(item.price), 392, y);
    ctx.textAlign = 'left';
    y += 34;
  });

  ctx.fillText('----------------------------------------', 26, y + 10);
  ctx.font = 'bold 20px monospace';
  ctx.fillText('TOTAL', 28, y + 52);
  ctx.textAlign = 'right';
  ctx.fillText(formatRupiah(demo.total), 392, y + 52);

  ctx.textAlign = 'center';
  ctx.font = '13px monospace';
  ctx.fillStyle = '#78716c';
  ctx.fillText('Terima kasih telah berbelanja!', 210, 490);

  return canvas.toDataURL('image/jpeg', 0.85);
}

// Gemini AI Receipt Extraction
async function extractReceiptWithGemini(dataUrl) {
  const apiKey = state.settings.geminiKey.trim();
  const model = state.settings.geminiModel || 'gemini-flash-lite-latest';
  const base64Data = dataUrl.split(',')[1];

  const prompt = `Kamu adalah asisten pencatat keuangan Indonesia yang ahli membaca struk cetak maupun nota tulisan tangan. Baca gambar struk/nota pembayaran ini dan ekstrak datanya ke JSON valid dengan struktur persis berikut:
{
  "merchant": "nama toko/bengkel/merchant (lihat kop/stempel jika ada)",
  "date": "YYYY-MM-DD (konversi format DD-MM-YY atau DD/MM/YY jika ada; gunakan ${getTodayDate()} jika tidak terbaca)",
  "category": "salah satu dari: Daily Needs, Emergency, Self Reward",
  "total": 0,
  "tax": 0,
  "service": 0,
  "taxPct": 0,
  "servicePct": 0,
  "paymentMethod": "salah satu dari: QRIS, Tunai, Debit, Kredit, E-Wallet, Transfer",
  "items": [
    { "name": "nama item", "qty": 1, "price": 0 }
  ],
  "notes": "ringkasan singkat 2-4 kata"
}
Aturan penting:
- Jika harga tertulis memakai 'K' atau 'rb' (misal 350K, 80K, 980K), konversi menjadi angka penuh Rupiah (350000, 80000, 980000).
- Pastikan total dan price berupa angka bulat Rupiah >= 0 tanpa titik/koma.`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: 'image/jpeg', data: base64Data } },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 140)}`);
  }

  const json = await res.json();
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new Error('Respon Gemini kosong.');

  const parsed = JSON.parse(rawText);
  return {
    merchant: parsed.merchant || 'Struk Belanja',
    date: /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : getTodayDate(),
    category: CATEGORIES[parsed.category] ? parsed.category : 'Daily Needs',
    total: Math.max(0, Math.round(Number(parsed.total) || 0)),
    tax: Math.max(0, Math.round(Number(parsed.tax) || 0)),
    service: Math.max(0, Math.round(Number(parsed.service) || 0)),
    taxPct: Math.max(0, Number(parsed.taxPct) || 0),
    servicePct: Math.max(0, Number(parsed.servicePct) || 0),
    paymentMethod: parsed.paymentMethod || 'QRIS',
    items: Array.isArray(parsed.items)
      ? parsed.items.map((i) => ({
        name: String(i.name || ''),
        qty: Math.max(1, Math.round(Number(i.qty) || 1)),
        price: Math.max(0, Math.round(Number(i.price) || 0)),
      }))
      : [],
    notes: parsed.notes || '',
  };
}

function syncScrollLock() {
  const overlayOpen = Boolean($('scan-overlay') && !$('scan-overlay').classList.contains('hidden'));
  const modalOpen = Boolean(document.querySelector('.modal:not(.hidden), .tour-overlay, .screen-lock-overlay, .app-sidebar.open'));
  const locked = overlayOpen || modalOpen;
  document.documentElement.classList.toggle('scroll-locked', locked);
  document.body.classList.toggle('scroll-locked', locked);
}

let slowLoaderTimer = null;

function showLoader({ mode = 'scan', thumb = '', title = '', desc = '' }) {
  const overlay = $('scan-overlay');
  const scannerBox = $('scanner-box');
  const syncBox = $('sync-anim-box');
  const slowNotice = $('loader-slow-notice');
  if (mode === 'sync') {
    scannerBox.classList.add('hidden');
    syncBox.classList.remove('hidden');
  } else {
    syncBox.classList.add('hidden');
    scannerBox.classList.remove('hidden');
    if (thumb) $('scan-preview-img').src = thumb;
  }
  $('scan-status-title').textContent = title;
  $('scan-status-desc').textContent = desc;
  if (slowNotice) slowNotice.classList.add('hidden');
  if (slowLoaderTimer) clearTimeout(slowLoaderTimer);
  slowLoaderTimer = setTimeout(() => {
    if (!overlay.classList.contains('hidden') && slowNotice) {
      slowNotice.classList.remove('hidden');
    }
  }, 30000);

  overlay.classList.remove('hidden');
  syncScrollLock();
}

function hideLoader() {
  if (slowLoaderTimer) {
    clearTimeout(slowLoaderTimer);
    slowLoaderTimer = null;
  }
  const slowNotice = $('loader-slow-notice');
  if (slowNotice) slowNotice.classList.add('hidden');
  $('scan-overlay').classList.add('hidden');
  syncScrollLock();
}

function parseLocalReceiptText(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const merchant = lines[0] ? lines[0].slice(0, 48) : 'Struk Belanja';

  // Cari tanggal (DD/MM/YYYY, DD-MM-YYYY, atau YYYY-MM-DD)
  let date = getTodayDate();
  for (const line of lines) {
    const iso = line.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (iso) {
      date = `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
      break;
    }
    const dmy = line.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
    if (dmy) {
      const y = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
      date = `${y}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
      break;
    }
  }

  // Deteksi metode bayar & kategori
  const fullUpper = lines.join(' ').toUpperCase();
  let paymentMethod = 'QRIS';
  if (fullUpper.includes('TUNAI') || fullUpper.includes('CASH')) paymentMethod = 'Tunai';
  else if (fullUpper.includes('DEBIT')) paymentMethod = 'Debit';
  else if (fullUpper.includes('KREDIT') || fullUpper.includes('CREDIT')) paymentMethod = 'Kredit';
  else if (fullUpper.includes('GOPAY') || fullUpper.includes('OVO') || fullUpper.includes('DANA') || fullUpper.includes('SHOPEEPAY')) paymentMethod = 'E-Wallet';

  let category = 'Daily Needs';
  if (/APOTEK|FARMA|KLINIK|OBAT|BENGKEL|DARURAT|RS\b|DOKTER/.test(fullUpper)) category = 'Emergency';
  else if (/KOPI|CAFE|STARBUCKS|BIOSKOP|CINEMA|GAME|SPA|HOTEL|RESORT|CAKE|GELATO/.test(fullUpper)) category = 'Self Reward';

  // Ekstrak item & total dari angka di akhir baris
  const parseAmount = (str) => {
    const clean = str.replace(/\s+/g, '');
    const kMatch = clean.match(/^(\d+)(?:[.,](\d+))?[kK]$/);
    if (kMatch) return Math.round(Number(`${kMatch[1]}.${kMatch[2] || 0}`) * 1000);
    const digits = clean.replace(/[^\d]/g, '');
    return digits ? Math.max(0, parseInt(digits, 10) || 0) : 0;
  };

  let total = 0;
  const items = [];
  for (const line of lines.slice(1)) {
    const upper = line.toUpperCase();
    const amtMatch = line.match(/(?:RP\.?\s*)?(\d[\d.,]*[kK]?)\s*$/);
    if (!amtMatch) continue;
    const val = parseAmount(amtMatch[1]);
    if (val <= 0) continue;

    if (/(GRAND\s*TOTAL|TOTAL\s*BAYAR|TOTAL\s*BELANJA|\bTOTAL\b|JUMLAH\s*RP)/.test(upper)) {
      if (val > total) total = val;
      continue;
    }
    if (/(TUNAI|KEMBALI|CHANGE|SUBTOTAL|PPN|PAJAK|DISKON)/.test(upper)) continue;

    const itemName = line.slice(0, amtMatch.index).replace(/[-:]+$/, '').trim();
    if (itemName.length >= 2) {
      items.push({ name: itemName.slice(0, 48), qty: 1, price: val });
    }
  }

  if (total === 0 && items.length > 0) {
    total = items.reduce((s, i) => s + i.price, 0);
  }

  return {
    merchant,
    date,
    category,
    total,
    paymentMethod,
    items,
    notes: 'Hasil OCR Lokal (Tanpa API)',
  };
}

let tesseractLoaderPromise = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tesseractLoaderPromise) {
    tesseractLoaderPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = () => resolve(window.Tesseract);
      s.onerror = () => reject(new Error('Gagal memuat mesin OCR lokal.'));
      document.head.appendChild(s);
    });
  }
  return tesseractLoaderPromise;
}

async function extractReceiptLocally(dataUrl) {
  const Tesseract = await loadTesseract();
  const result = await Tesseract.recognize(dataUrl, 'ind+eng');
  const text = result?.data?.text || '';
  return parseLocalReceiptText(text);
}

let batchScanItems = [];

async function extractWithAiOrServer(compressedForAI) {
  let extracted = null;
  let source = '';
  if (state.settings.geminiKey.trim()) {
    try {
      extracted = await extractReceiptWithGemini(compressedForAI);
      if (extracted) source = 'ai';
    } catch {
      extracted = null;
    }
  }
  if (!extracted && state.auth?.token) {
    const base64Data = compressedForAI.split(',')[1] || compressedForAI;
    const serverRes = await fetch('/api/scan', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        imageBase64: base64Data,
        model: state.settings.geminiModel || 'gemini-flash-lite-latest',
        today: getTodayDate(),
      }),
    }).catch(() => null);
    const serverJson = serverRes ? await serverRes.json().catch(() => null) : null;
    if (serverRes && serverRes.ok && serverJson?.ok && serverJson.data) {
      extracted = serverJson.data;
      source = 'ai';
    } else if (serverJson?.error) {
      console.warn('[scan] Server AI error:', serverJson.error);
    }
  }
  return { extracted, source };
}

async function extractSingleFileData(file) {
  const compressedForAI = await compressImage(file, 1024, 0.8);
  const thumb = await compressImage(compressedForAI, 340, 0.62);
  let { extracted } = await extractWithAiOrServer(compressedForAI);
  if (!extracted) {
    try {
      extracted = await extractReceiptLocally(compressedForAI);
    } catch {
      extracted = {
        merchant: '',
        date: getTodayDate(),
        category: 'Daily Needs',
        total: 0,
        paymentMethod: 'QRIS',
        items: [],
        notes: '',
      };
    }
  }
  return { ...extracted, thumb };
}

let batchCarouselIndex = 0;

function updateBatchCarouselSlide(listEl) {
  if (!listEl) return;
  const total = batchScanItems.length;
  if (total === 0) return;
  batchCarouselIndex = Math.max(0, Math.min(batchCarouselIndex, total - 1));
  listEl.querySelectorAll('.batch-scan-card').forEach((card) => {
    const idx = parseInt(card.dataset.batchIdx, 10);
    card.classList.toggle('hidden', idx !== batchCarouselIndex);
  });
  const counterEl = listEl.querySelector('#batch-carousel-counter');
  if (counterEl) counterEl.textContent = `Struk ${batchCarouselIndex + 1} / ${total}`;
  listEl.querySelectorAll('.batch-carousel-dot').forEach((dot) => {
    const idx = parseInt(dot.dataset.batchIdx, 10);
    dot.classList.toggle('active', idx === batchCarouselIndex);
  });
  const prevBtn = listEl.querySelector('#btn-batch-prev');
  const nextBtn = listEl.querySelector('#btn-batch-next');
  if (prevBtn) prevBtn.disabled = batchCarouselIndex <= 0;
  if (nextBtn) nextBtn.disabled = batchCarouselIndex >= total - 1;
}

function renderBatchScanModal() {
  const listEl = $('batch-scan-list');
  const saveBtn = $('btn-batch-save-all');
  if (!listEl) return;
  syncMerchantDatalist();
  loadItineraries();

  if (batchCarouselIndex >= batchScanItems.length) {
    batchCarouselIndex = Math.max(0, batchScanItems.length - 1);
  }

  if (saveBtn) {
    saveBtn.textContent = `Simpan Semua (${batchScanItems.length} Struk)`;
  }

  const carouselNavHtml = batchScanItems.length > 1
    ? `<div class="batch-carousel-bar">
        <button type="button" id="btn-batch-prev" class="icon-btn batch-carousel-arrow" aria-label="Struk Sebelumnya">&lsaquo;</button>
        <div class="batch-carousel-center">
          <strong id="batch-carousel-counter">Struk ${batchCarouselIndex + 1} / ${batchScanItems.length}</strong>
          <div class="batch-carousel-dots">
            ${batchScanItems.map((_, i) => `<button type="button" class="batch-carousel-dot${i === batchCarouselIndex ? ' active' : ''}" data-batch-idx="${i}" aria-label="Pilih Struk ${i + 1}">${i + 1}</button>`).join('')}
          </div>
        </div>
        <button type="button" id="btn-batch-next" class="icon-btn batch-carousel-arrow" aria-label="Struk Berikutnya">&rsaquo;</button>
      </div>`
    : '';

  const catOptions = GLOBAL_FORM_CATEGORIES.map((c) => c.value);
  listEl.innerHTML = carouselNavHtml + batchScanItems
    .map((item, idx) => {
      const similar = findSimilarMerchants(item.merchant);
      const chipsHtml = similar.length > 0
        ? `<div class="batch-merchant-chips">${similar.map((m) => `<button type="button" class="merchant-chip" data-batch-idx="${idx}" data-merchant="${escapeHtml(m.name)}">Pakai "${escapeHtml(m.name)}" (${m.visits}x)</button>`).join('')}</div>`
        : '';
      const catOptsHtml = catOptions
        .map((c) => `<option value="${escapeHtml(c)}"${c === item.category ? ' selected' : ''}>${escapeHtml(c)}</option>`)
        .join('');
      const activeItinPlans = itineraryPlans.filter((p) => !isItineraryExpired(p));
      const itinOptsHtml = [
        '<option value="">— Tanpa Itinerary —</option>',
        ...activeItinPlans.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.title || 'Tanpa Judul')}</option>`),
      ].join('');
      const itemRows = Array.isArray(item.items) && item.items.length > 0
        ? item.items
        : [{ name: '', qty: 1, price: Number(item.total) || 0 }];
      const itemsHtml = itemRows
        .map((it, itIdx) => `
          <div class="batch-subitem-row" data-batch-idx="${idx}" data-sub-idx="${itIdx}">
            <input type="text" class="batch-subitem-name" value="${escapeHtml(it.name || '')}" placeholder="Nama item" />
            <input type="number" min="1" class="batch-subitem-qty" value="${Math.max(1, Number(it.qty) || 1)}" title="Qty" />
            <input type="text" inputMode="numeric" class="batch-subitem-price" value="${Number(it.price) > 0 ? formatNumberID(it.price) : ''}" placeholder="0" />
            <button type="button" class="btn-del-itin-item btn-del-batch-subitem" data-batch-idx="${idx}" data-sub-idx="${itIdx}" title="Hapus item">&times;</button>
          </div>
        `)
        .join('');

      return `
        <div class="batch-scan-card" data-batch-idx="${idx}">
          <div class="batch-card-head">
            <div class="batch-card-title">
              ${item.thumb ? `<img src="${item.thumb}" alt="Struk ${idx + 1}" class="batch-thumb" />` : ''}
              <strong>Struk #${idx + 1}</strong>
            </div>
            <button type="button" class="btn-del-itin-item btn-remove-batch-item" data-batch-idx="${idx}" title="Hapus dari batch">&times;</button>
          </div>
          <div class="batch-card-grid">
            <div class="field full">
              <label>Konfirmasi Nama Merchant *</label>
              <input type="text" class="batch-merchant-input" data-batch-idx="${idx}" list="merchant-history-list" value="${escapeHtml(item.merchant || '')}" required placeholder="Nama toko / merchant" />
              ${chipsHtml}
            </div>
            <div class="field">
              <label>Tanggal</label>
              <input type="date" class="batch-date-input" data-batch-idx="${idx}" value="${escapeHtml(item.date || getTodayDate())}" required />
            </div>
            <div class="field">
              <label>Kategori</label>
              <select class="batch-cat-input" data-batch-idx="${idx}">${catOptsHtml}</select>
            </div>
            <div class="field full batch-items-box">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <label style="margin:0;">Rincian Item (${itemRows.length})</label>
                <button type="button" class="link-btn btn-add-batch-subitem" data-batch-idx="${idx}" style="font-size:0.78rem;">+ Tambah Item</button>
              </div>
              <div class="batch-subitems-list" data-batch-idx="${idx}">${itemsHtml}</div>
            </div>
            <div class="field">
              <label>Total (Rp)</label>
              <input type="text" class="batch-total-input" data-batch-idx="${idx}" inputMode="numeric" value="${item.total > 0 ? formatNumberID(item.total) : ''}" placeholder="0" required />
            </div>
            <div class="field">
              <label>Itinerary (Opsional)</label>
              <select class="batch-itin-input" data-batch-idx="${idx}">${itinOptsHtml}</select>
            </div>
            <div class="field full">
              <label class="batch-reimburse-check">
                <input type="checkbox" class="batch-reimburse-input" data-batch-idx="${idx}" />
                <span>💼 Ajukan Reimbursement Kantor</span>
              </label>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('.batch-total-input').forEach((inp) => bindCurrencyInput(inp));
  listEl.querySelectorAll('.merchant-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const idx = parseInt(chip.dataset.batchIdx, 10);
      const targetInput = listEl.querySelector(`.batch-merchant-input[data-batch-idx="${idx}"]`);
      if (targetInput) targetInput.value = chip.dataset.merchant || '';
    });
  });
  listEl.querySelectorAll('.btn-remove-batch-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.batchIdx, 10);
      batchScanItems.splice(idx, 1);
      if (batchScanItems.length === 0) {
        closeModal('modal-batch-scan');
      } else {
        if (batchCarouselIndex >= batchScanItems.length) {
          batchCarouselIndex = batchScanItems.length - 1;
        }
        renderBatchScanModal();
      }
    });
  });

  listEl.querySelector('#btn-batch-prev')?.addEventListener('click', () => {
    if (batchCarouselIndex > 0) {
      batchCarouselIndex -= 1;
      updateBatchCarouselSlide(listEl);
    }
  });
  listEl.querySelector('#btn-batch-next')?.addEventListener('click', () => {
    if (batchCarouselIndex < batchScanItems.length - 1) {
      batchCarouselIndex += 1;
      updateBatchCarouselSlide(listEl);
    }
  });
  listEl.querySelectorAll('.batch-carousel-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      batchCarouselIndex = parseInt(dot.dataset.batchIdx, 10) || 0;
      updateBatchCarouselSlide(listEl);
    });
  });

  const syncBatchSubitems = (idx) => {
    const rows = Array.from(listEl.querySelectorAll(`.batch-subitem-row[data-batch-idx="${idx}"]`));
    const collected = rows.map((r) => ({
      name: (r.querySelector('.batch-subitem-name')?.value || '').trim(),
      qty: Math.max(1, parseInt(r.querySelector('.batch-subitem-qty')?.value, 10) || 1),
      price: parseRupiahInput(r.querySelector('.batch-subitem-price')?.value),
      owner: '',
    }));
    if (batchScanItems[idx]) {
      batchScanItems[idx].items = collected;
      const sum = collected.reduce((s, x) => s + x.price, 0)
        + (Number(batchScanItems[idx].tax) || 0)
        + (Number(batchScanItems[idx].service) || 0);
      const totalInp = listEl.querySelector(`.batch-total-input[data-batch-idx="${idx}"]`);
      if (totalInp && sum > 0) {
        batchScanItems[idx].total = sum;
        totalInp.value = formatNumberID(sum);
      }
    }
  };

  listEl.querySelectorAll('.batch-subitem-price').forEach((inp) => {
    bindCurrencyInput(inp, () => {
      const idx = parseInt(inp.closest('.batch-subitem-row')?.dataset.batchIdx, 10);
      if (!Number.isNaN(idx)) syncBatchSubitems(idx);
    });
  });
  listEl.querySelectorAll('.batch-subitem-name, .batch-subitem-qty').forEach((inp) => {
    inp.addEventListener('input', () => {
      const idx = parseInt(inp.closest('.batch-subitem-row')?.dataset.batchIdx, 10);
      if (!Number.isNaN(idx)) syncBatchSubitems(idx);
    });
  });
  listEl.querySelectorAll('.btn-add-batch-subitem').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.batchIdx, 10);
      if (!batchScanItems[idx]) return;
      if (!Array.isArray(batchScanItems[idx].items)) batchScanItems[idx].items = [];
      batchScanItems[idx].items.push({ name: '', qty: 1, price: 0, owner: '' });
      renderBatchScanModal();
    });
  });
  listEl.querySelectorAll('.btn-del-batch-subitem').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.batchIdx, 10);
      const subIdx = parseInt(btn.dataset.subIdx, 10);
      if (!batchScanItems[idx] || !Array.isArray(batchScanItems[idx].items)) return;
      batchScanItems[idx].items.splice(subIdx, 1);
      const sum = batchScanItems[idx].items.reduce((s, x) => s + (Number(x.price) || 0), 0);
      if (sum > 0) batchScanItems[idx].total = sum;
      renderBatchScanModal();
    });
  });

  updateBatchCarouselSlide(listEl);
}

async function processBatchReceiptImages(files) {
  const results = [];
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const thumbPreview = await compressImage(file, 340, 0.55).catch(() => '');
    showLoader({
      mode: 'scan',
      thumb: thumbPreview,
      title: `Membaca Struk ${i + 1} dari ${files.length}...`,
      desc: 'Mengekstrak semua struk sekaligus agar siap dikonfirmasi.',
    });
    const data = await extractSingleFileData(file);
    results.push(data);
  }
  hideLoader();
  batchScanItems = results;
  renderBatchScanModal();
  openModal('modal-batch-scan');
  showToast(`${results.length} struk selesai dibaca! Konfirmasi merchant lalu klik Simpan Semua.`, 'success');
}

let tempScanFiles = [];
let tempScanSource = 'gallery';

function renderTempScanModal() {
  const grid = $('temp-scan-grid');
  const startBtn = $('btn-temp-start-scan');
  const addMoreBtn = $('btn-temp-add-more');
  if (!grid) return;

  if (addMoreBtn) {
    addMoreBtn.disabled = tempScanFiles.length >= MAX_BATCH_SCAN;
    addMoreBtn.textContent = tempScanSource === 'camera'
      ? `📸 + Foto Lagi (${tempScanFiles.length}/${MAX_BATCH_SCAN})`
      : `+ Add More (${tempScanFiles.length}/${MAX_BATCH_SCAN})`;
  }

  grid.innerHTML = tempScanFiles
    .map(
      (item, idx) => `
      <div class="temp-scan-card">
        <img src="${item.preview}" alt="${escapeHtml(item.name)}" />
        <button type="button" class="temp-scan-remove" data-temp-idx="${idx}" aria-label="Hapus">&times;</button>
        <small>${escapeHtml(item.name)}</small>
      </div>
    `
    )
    .join('');

  grid.querySelectorAll('.temp-scan-remove').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.tempIdx, 10);
      tempScanFiles.splice(idx, 1);
      if (tempScanFiles.length === 0) {
        closeModal('modal-temp-scan');
      } else {
        renderTempScanModal();
      }
    });
  });

  if (startBtn) startBtn.textContent = `🚀 Scan (${tempScanFiles.length} Struk)`;
  if (addMoreBtn) addMoreBtn.disabled = tempScanFiles.length >= MAX_BATCH_SCAN;
}

async function startTempBatchScanLoop() {
  if (tempScanFiles.length === 0) return;
  const filesToScan = tempScanFiles.map((item) => item.file);
  tempScanFiles = [];
  closeModal('modal-temp-scan');
  await processBatchReceiptImages(filesToScan);
}

async function handleReceiptImages(fileList, { forceStaging = false } = {}) {
  let files = Array.from(fileList || []).filter((f) => f && f.type && f.type.startsWith('image/'));
  if (files.length === 0) return;

  const isStagingOpen = !$('modal-temp-scan')?.classList.contains('hidden');
  if (!forceStaging && files.length === 1 && !isStagingOpen && tempScanFiles.length === 0) {
    await handleReceiptImage(files[0]);
    return;
  }

  const availableSlots = Math.max(0, MAX_BATCH_SCAN - tempScanFiles.length);
  if (files.length > availableSlots) {
    showToast(`Maksimal ${MAX_BATCH_SCAN} struk temporary. Hanya ${availableSlots} file yang ditambahkan.`, 'info');
    files = files.slice(0, availableSlots);
  }
  if (files.length === 0) return;

  for (const file of files) {
    const preview = await compressImage(file, 340, 0.55).catch(() => '');
    tempScanFiles.push({
      id: `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      file,
      name: file.name || 'receipt.jpg',
      preview,
    });
  }

  renderTempScanModal();
  openModal('modal-temp-scan');
}

async function processNextScanQueue() {
  if (!Array.isArray(state.scanQueue) || state.scanQueue.length === 0) {
    state.scanBatchTotal = 0;
    state.scanBatchDone = 0;
    return;
  }
  const nextFile = state.scanQueue.shift();
  state.scanBatchDone += 1;
  const label = state.scanBatchTotal > 1
    ? ` (${state.scanBatchDone} / ${state.scanBatchTotal})`
    : '';
  await handleReceiptImage(nextFile, label);
}

// Handle Image Upload / Camera
async function handleReceiptImage(file, batchLabel = '') {
  if (!file) return;
  try {
    const compressedForAI = await compressImage(file, 1024, 0.8);
    const thumb = await compressImage(compressedForAI, 340, 0.62);
    state.pendingThumb = thumb;

    showLoader({
      mode: 'scan',
      thumb,
      title: `Membaca Struk${batchLabel}...`,
      desc: 'Mengekstrak nama toko, item belanja, dan total.',
    });

    const { extracted: aiExtracted, source } = await extractWithAiOrServer(compressedForAI);
    let extracted = aiExtracted;
    if (extracted && source === 'ai') {
      showToast('Struk berhasil dibaca AI!', 'success');
    }

    // Fallback ke OCR Lokal di Browser (100% Tanpa API Key / saat API limit)
    if (!extracted) {
      $('scan-status-title').textContent = 'Membaca Struk dengan OCR Lokal...';
      $('scan-status-desc').textContent = 'Berjalan langsung di browser tanpa API Key.';
      try {
        extracted = await extractReceiptLocally(compressedForAI);
        showToast('Struk dibaca dengan OCR Lokal! Silakan cek kembali.', 'info');
      } catch {
        extracted = {
          merchant: '',
          date: getTodayDate(),
          category: 'Daily Needs',
          total: '',
          paymentMethod: 'QRIS',
          items: [],
          notes: '',
        };
        showToast('Lengkapi detail struk secara manual.', 'info');
      }
    }

    hideLoader();
    openReceiptModal({ ...extracted, thumb });
  } catch (err) {
    hideLoader();
    console.error(err);
    showToast(err.message || 'Gagal memproses gambar struk.', 'error');
  }
}

// Demo Scan Flow
async function runDemoScan() {
  const demo = DEMO_RECEIPTS[Math.floor(Math.random() * DEMO_RECEIPTS.length)];
  const demoDataUrl = createDemoReceiptImage(demo);
  const thumb = await compressImage(demoDataUrl, 340, 0.65);

  showLoader({
    mode: 'scan',
    thumb,
    title: 'Simulasi Scan Struk AI...',
    desc: `Membaca struk ${demo.merchant}...`,
  });

  await new Promise((r) => setTimeout(r, 1100));
  hideLoader();

  openReceiptModal({
    ...demo,
    date: getTodayDate(),
    thumb,
  });
  showToast(`Struk contoh "${demo.merchant}" berhasil diekstrak!`, 'success');
}

// Modal Controls
function openModal(id) {
  const modalEl = $(id);
  if (!modalEl) return;
  modalEl.classList.remove('hidden');
  syncScrollLock();
  const resetScroll = () => {
    modalEl.scrollTop = 0;
    modalEl.querySelectorAll('.modal-sheet, .modal-body, form, .whats-new-wa-list, .merchant-stats-list').forEach((el) => {
      el.scrollTop = 0;
    });
  };
  resetScroll();
  requestAnimationFrame(resetScroll);
}

function handleModalClosed(id) {
  if (id === 'modal-receipt' && state.scanQueue.length > 0) {
    setTimeout(() => {
      if ($('modal-receipt').classList.contains('hidden') && state.scanQueue.length > 0) {
        processNextScanQueue();
      }
    }, 220);
  }
}

function closeModal(id) {
  $(id).classList.add('hidden');
  syncScrollLock();
  handleModalClosed(id);
}

function itemsToText(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items.map((i) => `${i.name} x${Math.max(1, Number(i.qty) || 1)} - ${Math.max(0, Number(i.price) || 0)}`).join('\n');
}

function createItemRowElement(item = { name: '', qty: 1, price: 0, owner: '' }) {
  const row = document.createElement('div');
  row.className = 'item-row';

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'item-name';
  nameInput.placeholder = 'Nama item';
  nameInput.value = item.name || '';
  nameInput.addEventListener('input', () => updateItemsSubtotal());

  const qtyInput = document.createElement('input');
  qtyInput.type = 'text';
  qtyInput.inputMode = 'numeric';
  qtyInput.className = 'item-qty';
  qtyInput.placeholder = '1';
  qtyInput.title = 'Jumlah';
  qtyInput.value = String(Math.max(1, Math.round(Number(item.qty) || 1)));
  qtyInput.addEventListener('input', () => {
    const clean = qtyInput.value.replace(/[^\d]/g, '');
    qtyInput.value = clean;
    updateItemsSubtotal();
  });
  qtyInput.addEventListener('blur', () => {
    const num = Math.max(1, parseInt(qtyInput.value, 10) || 1);
    qtyInput.value = String(num);
    updateItemsSubtotal();
  });

  const priceWrap = document.createElement('div');
  priceWrap.className = 'currency-input';
  const prefix = document.createElement('span');
  prefix.className = 'currency-prefix';
  prefix.textContent = 'Rp';
  const priceInput = document.createElement('input');
  priceInput.type = 'text';
  priceInput.inputMode = 'numeric';
  priceInput.className = 'item-price';
  priceInput.placeholder = '0';
  priceInput.value = formatNumberID(item.price || 0);
  bindCurrencyInput(priceInput, () => updateItemsSubtotal());
  priceWrap.append(prefix, priceInput);

  const ownerPicker = document.createElement('div');
  ownerPicker.className = 'owner-picker';

  const ownerWrap = document.createElement('div');
  ownerWrap.className = 'owner-picker-input-wrap';

  const ownerInput = document.createElement('input');
  ownerInput.type = 'text';
  ownerInput.className = 'item-owner';
  ownerInput.placeholder = 'Pemilik (misal: Saya, budi)';
  ownerInput.title = 'Pilih dari friendlist atau ketik nama (pisah koma)';
  ownerInput.value = item.owner || item.ownerUsername || item.ownerName || '';

  const dropBtn = document.createElement('button');
  dropBtn.type = 'button';
  dropBtn.className = 'owner-dropdown-btn';
  dropBtn.title = 'Pilih dari Friendlist';
  dropBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`;

  ownerWrap.append(ownerInput, dropBtn);

  const ownerMenu = document.createElement('div');
  ownerMenu.className = 'owner-dropdown-menu hidden';

  const renderOwnerDropdown = () => {
    const me = state.auth?.user?.username || 'Saya';
    const currentTokens = String(ownerInput.value || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const lowerSet = new Set(currentTokens.map((t) => t.toLowerCase()));
    const query = (currentTokens[currentTokens.length - 1] || '').toLowerCase();

    const friends = state.friends || [];
    const options = [
      { key: me, label: `Saya (${me})`, sub: 'Pengeluaran pribadi', isSelf: true },
      ...friends.map((f) => ({ key: f.username, label: `@${f.username}`, sub: f.email || 'Teman terdaftar', isSelf: false })),
    ];

    ownerMenu.innerHTML = '';
    options.forEach((opt) => {
      const isSelected = opt.isSelf
        ? (lowerSet.size === 0 || lowerSet.has('saya') || lowerSet.has(me.toLowerCase()))
        : lowerSet.has(opt.key.toLowerCase());
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `owner-option${isSelected ? ' selected' : ''}`;
      btn.innerHTML = `
        <span class="owner-option-left">
          <span class="owner-avatar">${escapeHtml((opt.key || 'S').slice(0, 2).toUpperCase())}</span>
          <span class="owner-option-meta">
            <strong>${escapeHtml(opt.label)}</strong>
            <small>${escapeHtml(opt.sub)}</small>
          </span>
        </span>
        <span class="owner-option-check">✓</span>
      `;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        let next = String(ownerInput.value || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const targetVal = opt.isSelf ? 'Saya' : opt.key;
        const existsIdx = next.findIndex((t) => t.toLowerCase() === targetVal.toLowerCase() || (opt.isSelf && t.toLowerCase() === me.toLowerCase()));
        if (existsIdx !== -1) {
          next.splice(existsIdx, 1);
        } else {
          next.push(targetVal);
        }
        ownerInput.value = next.join(', ');
        renderOwnerDropdown();
        renderSplitSummary();
      });
      ownerMenu.appendChild(btn);
    });

    if (friends.length === 0) {
      const hint = document.createElement('div');
      hint.className = 'muted';
      hint.style.cssText = 'font-size:0.75rem;padding:6px 10px;';
      hint.textContent = 'Belum ada teman. Ketik nama manual atau tambah di menu 👥 Teman.';
      ownerMenu.appendChild(hint);
    } else if (query && !options.some((o) => o.key.toLowerCase() === query || o.key.toLowerCase().includes(query))) {
      const manualHint = document.createElement('div');
      manualHint.className = 'muted';
      manualHint.style.cssText = 'font-size:0.74rem;padding:6px 10px;';
      manualHint.textContent = `Nama manual "${currentTokens[currentTokens.length - 1]}" akan disimpan di catatan split.`;
      ownerMenu.appendChild(manualHint);
    }
  };

  const openOwnerMenu = () => {
    document.querySelectorAll('.owner-dropdown-menu').forEach((m) => {
      if (m !== ownerMenu) m.classList.add('hidden');
    });
    renderOwnerDropdown();
    ownerMenu.classList.remove('hidden');
  };

  ownerInput.addEventListener('focus', openOwnerMenu);
  ownerInput.addEventListener('input', () => {
    renderOwnerDropdown();
    renderSplitSummary();
  });
  dropBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (ownerMenu.classList.contains('hidden')) openOwnerMenu();
    else ownerMenu.classList.add('hidden');
  });
  document.addEventListener('click', (e) => {
    if (!ownerPicker.contains(e.target)) ownerMenu.classList.add('hidden');
  });

  ownerPicker.append(ownerWrap, ownerMenu);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn-remove-row';
  removeBtn.title = 'Hapus item';
  removeBtn.setAttribute('aria-label', 'Hapus item');
  removeBtn.textContent = '×';
  removeBtn.addEventListener('click', () => {
    row.remove();
    updateItemsSubtotal();
  });

  row.append(nameInput, qtyInput, priceWrap, ownerPicker, removeBtn);
  return row;
}

function renderItemRows(items) {
  const container = $('items-container');
  container.innerHTML = '';
  const list = Array.isArray(items) && items.length > 0 ? items : [{ name: '', qty: 1, price: 0, owner: '' }];
  list.forEach((item) => container.appendChild(createItemRowElement(item)));
  updateItemsSubtotal(false);
}

function addItemRow() {
  const container = $('items-container');
  const row = createItemRowElement({ name: '', qty: 1, price: 0, owner: '' });
  container.appendChild(row);
  row.querySelector('.item-name')?.focus();
  updateItemsSubtotal(false);
}

function parseOwnerTokens(rawOwner, currentUsername, knownUsers = []) {
  const selfName = currentUsername || 'Saya';
  const rawTokens = String(rawOwner || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawTokens.length === 0) {
    return [{
      key: selfName,
      displayName: selfName,
      ownerUsername: currentUsername || '',
      ownerName: '',
      isRegistered: true,
      isSelf: true,
    }];
  }

  const seen = new Set();
  const result = [];
  for (const token of rawTokens) {
    const lower = token.toLowerCase();
    const isSelf = lower === 'saya' || (currentUsername && lower === currentUsername.toLowerCase());
    if (isSelf) {
      if (!seen.has(selfName)) {
        seen.add(selfName);
        result.push({
          key: selfName,
          displayName: selfName,
          ownerUsername: currentUsername || '',
          ownerName: '',
          isRegistered: true,
          isSelf: true,
        });
      }
      continue;
    }

    const matchedRegistered = (knownUsers || []).find((u) => u.toLowerCase() === lower);
    if (matchedRegistered) {
      if (!seen.has(matchedRegistered)) {
        seen.add(matchedRegistered);
        result.push({
          key: matchedRegistered,
          displayName: matchedRegistered,
          ownerUsername: matchedRegistered,
          ownerName: '',
          isRegistered: true,
          isSelf: false,
        });
      }
    } else {
      const manualKey = `manual:${lower}`;
      if (!seen.has(manualKey)) {
        seen.add(manualKey);
        result.push({
          key: manualKey,
          displayName: token,
          ownerUsername: '',
          ownerName: token,
          isRegistered: false,
          isSelf: false,
        });
      }
    }
  }
  return result;
}

function getFriendUsernames() {
  return (state.friends || []).map((f) => f.username).filter(Boolean);
}

function collectItemRows() {
  const currentUsername = state.auth?.user?.username || '';
  const friendNames = getFriendUsernames();
  const rows = Array.from(document.querySelectorAll('#items-container .item-row'));
  return rows
    .map((row) => {
      const name = row.querySelector('.item-name')?.value.trim() || '';
      const qty = Math.max(1, parseInt(row.querySelector('.item-qty')?.value, 10) || 1);
      const price = parseRupiahInput(row.querySelector('.item-price')?.value);
      const owner = row.querySelector('.item-owner')?.value.trim() || '';
      const parsedOwners = parseOwnerTokens(owner, currentUsername, friendNames);
      const ownerUsername = parsedOwners.filter((o) => o.isRegistered).map((o) => o.ownerUsername).filter(Boolean).join(', ');
      const ownerName = parsedOwners.filter((o) => !o.isRegistered).map((o) => o.ownerName).filter(Boolean).join(', ');
      return { name, qty, price, owner, ownerUsername, ownerName };
    })
    .filter((item) => item.name !== '' || item.price > 0);
}

function calculateSplitBreakdown({ items, tax, service, formTotal, currentUsername, knownUsers = [] }) {
  const itemsSubtotal = items.reduce((sum, item) => sum + item.price, 0);
  const taxVal = Math.max(0, Math.round(Number(tax) || 0));
  const serviceVal = Math.max(0, Math.round(Number(service) || 0));
  const selfName = currentUsername || 'Saya';

  if (items.length === 0 || itemsSubtotal === 0) {
    const total = Math.max(0, Math.round(Number(formTotal) || 0)) || (taxVal + serviceVal);
    return {
      itemsSubtotal,
      tax: taxVal,
      service: serviceVal,
      total,
      hasSharedOthers: false,
      groups: [
        {
          key: selfName,
          owner: selfName,
          ownerUsername: currentUsername || '',
          ownerName: '',
          isRegistered: true,
          isSelf: true,
          items,
          subtotal: Math.max(0, total - taxVal - serviceVal),
          tax: taxVal,
          service: serviceVal,
          total,
        },
      ],
    };
  }

  // Step 1: Hitung proporsi pajak & service per item terlebih dahulu
  const itemShares = items.map((it) => {
    const ratio = it.price / itemsSubtotal;
    return {
      item: it,
      subtotal: it.price,
      tax: Math.round(taxVal * ratio),
      service: Math.round(serviceVal * ratio),
    };
  });
  const sumTax = itemShares.reduce((s, x) => s + x.tax, 0);
  const sumSvc = itemShares.reduce((s, x) => s + x.service, 0);
  if (itemShares.length > 0) {
    itemShares[0].tax = Math.max(0, itemShares[0].tax + (taxVal - sumTax));
    itemShares[0].service = Math.max(0, itemShares[0].service + (serviceVal - sumSvc));
  }

  // Step 2: Bagi setiap item (item + tax + service) ke orang-orang yang di-tag pada item tersebut
  const groupMap = new Map();
  for (const share of itemShares) {
    const owners = parseOwnerTokens(share.item.owner, currentUsername, knownUsers);
    const k = owners.length;

    const baseSub = Math.floor(share.subtotal / k);
    const remSub = share.subtotal % k;
    const baseTax = Math.floor(share.tax / k);
    const remTax = share.tax % k;
    const baseSvc = Math.floor(share.service / k);
    const remSvc = share.service % k;

    owners.forEach((o, idx) => {
      if (!groupMap.has(o.key)) {
        groupMap.set(o.key, {
          key: o.key,
          owner: o.displayName,
          ownerUsername: o.ownerUsername,
          ownerName: o.ownerName,
          isRegistered: o.isRegistered,
          isSelf: o.isSelf,
          items: [],
          subtotal: 0,
          tax: 0,
          service: 0,
          total: 0,
        });
      }
      const g = groupMap.get(o.key);
      const partSub = baseSub + (idx < remSub ? 1 : 0);
      const partTax = baseTax + (idx < remTax ? 1 : 0);
      const partSvc = baseSvc + (idx < remSvc ? 1 : 0);
      const partLabel = k > 1 ? `${share.item.name || 'Item'} (1/${k} bagian)` : (share.item.name || 'Item');
      g.items.push({
        name: partLabel,
        qty: share.item.qty,
        price: partSub,
        owner: o.displayName,
        ownerUsername: o.ownerUsername,
        ownerName: o.ownerName,
      });
      g.subtotal += partSub;
      g.tax += partTax;
      g.service += partSvc;
      g.total += partSub + partTax + partSvc;
    });
  }

  const groups = Array.from(groupMap.values());
  const hasSharedOthers = groups.some((g) => !g.isSelf);
  return {
    itemsSubtotal,
    tax: taxVal,
    service: serviceVal,
    total: itemsSubtotal + taxVal + serviceVal,
    hasSharedOthers,
    groups,
  };
}

function moveManualOwnerToRegistered(manualName, targetUsername) {
  if (!manualName || !targetUsername) return;
  const rows = Array.from(document.querySelectorAll('#items-container .item-row'));
  rows.forEach((row) => {
    const input = row.querySelector('.item-owner');
    if (!input) return;
    const tokens = String(input.value || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const updated = tokens.map((t) => (t.toLowerCase() === manualName.toLowerCase() ? targetUsername : t));
    input.value = [...new Set(updated)].join(', ');
  });
  renderSplitSummary();
  showToast(`"${manualName}" dipindahkan ke user @${targetUsername}. Klik Simpan & Sync untuk mengirim ke Outstanding.`, 'success');
}

function parsePercentInput(val) {
  const clean = String(val || '').replace(',', '.').replace(/[^\d.]/g, '');
  const num = parseFloat(clean);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(100, num);
}

function computeChargesFromPercents(subtotal, servicePct, taxPct) {
  const base = Math.max(0, Number(subtotal) || 0);
  const svcPct = parsePercentInput(servicePct);
  const txPct = parsePercentInput(taxPct);
  const service = Math.round(base * (svcPct / 100));
  const tax = Math.round((base + service) * (txPct / 100));
  return { service, tax, servicePct: svcPct, taxPct: txPct };
}

function computeChargesFromGrossTotal(grossTotal, servicePct, taxPct) {
  const gross = Math.max(0, Math.round(Number(grossTotal) || 0));
  const svcPct = parsePercentInput(servicePct);
  const txPct = parsePercentInput(taxPct);
  if (gross === 0 || (svcPct === 0 && txPct === 0)) {
    return { net: gross, service: 0, tax: 0, servicePct: svcPct, taxPct: txPct };
  }
  const multiplier = (1 + svcPct / 100) * (1 + txPct / 100);
  const net = Math.round(gross / multiplier);
  let service = 0;
  let tax = 0;
  if (txPct > 0) {
    service = Math.round(net * (svcPct / 100));
    tax = Math.max(0, gross - net - service);
  } else {
    service = Math.max(0, gross - net);
  }
  return { net, service, tax, servicePct: svcPct, taxPct: txPct };
}

function renderSplitSummary() {
  const box = $('split-summary-box');
  const content = $('split-summary-content');
  if (!box || !content) return;

  const items = collectItemRows();
  const itemsSubtotal = items.reduce((sum, item) => sum + item.price, 0);
  const formTotal = parseRupiahInput($('form-total')?.value);
  const svcVal = $('form-service-pct')?.value;
  const txVal = $('form-tax-pct')?.value;

  let service, tax, servicePct, taxPct, netAmount;
  if (itemsSubtotal > 0) {
    ({ service, tax, servicePct, taxPct } = computeChargesFromPercents(itemsSubtotal, svcVal, txVal));
    netAmount = itemsSubtotal;
  } else {
    ({ net: netAmount, service, tax, servicePct, taxPct } = computeChargesFromGrossTotal(formTotal, svcVal, txVal));
  }

  const currentUsername = state.auth?.user?.username || '';
  const friendNames = getFriendUsernames();
  const breakdown = calculateSplitBreakdown({
    items,
    tax,
    service,
    formTotal,
    currentUsername,
    knownUsers: friendNames,
  });

  if (service === 0 && tax === 0 && !breakdown.hasSharedOthers) {
    box.classList.add('hidden');
    content.innerHTML = '';
    return;
  }

  box.classList.remove('hidden');
  const userOptions = friendNames
    .filter((u) => u !== currentUsername)
    .map((u) => `<option value="${escapeHtml(u)}">@${escapeHtml(u)}</option>`)
    .join('');

  const feeInfo = (service > 0 || tax > 0)
    ? `<div class="muted" style="font-size:0.75rem;margin-bottom:4px;">Net Amount: <strong>${formatRupiah(netAmount)}</strong> &bull; Service ${servicePct}% (${formatRupiah(service)}) + Pajak ${taxPct}% (${formatRupiah(tax)})</div>`
    : '';

  content.innerHTML = feeInfo + breakdown.groups
    .map((g) => {
      const label = g.isSelf
        ? `Saya (${escapeHtml(g.owner)})`
        : (g.isRegistered ? `@${escapeHtml(g.owner)}` : `${escapeHtml(g.owner)} (Manual)`);
      const dest = g.isSelf
        ? 'Expense + Sheet'
        : (g.isRegistered ? 'Kirim ke Outstanding' : 'Belum Terdaftar (Catatan Split)');
      const moveControl = !g.isSelf && !g.isRegistered && userOptions
        ? `<div class="split-move-row">
             <select class="split-move-select" data-manual-name="${escapeHtml(g.ownerName || g.owner)}">
               <option value="">Pindahkan ke user...</option>
               ${userOptions}
             </select>
           </div>`
        : '';
      return `
        <div class="split-person-row">
          <div class="split-person-meta">
            <strong>${label}</strong>
            <small>Item ${formatRupiah(g.subtotal)} + Pajak ${formatRupiah(g.tax)} + Service ${formatRupiah(g.service)} &bull; ${dest}</small>
            ${moveControl}
          </div>
          <span class="split-person-total">${formatRupiah(g.total)}</span>
        </div>
      `;
    })
    .join('');

  content.querySelectorAll('.split-move-select').forEach((sel) => {
    sel.addEventListener('change', (e) => {
      if (e.target.value) {
        moveManualOwnerToRegistered(sel.dataset.manualName, e.target.value);
      }
    });
  });
}

function syncProgressiveChargeFields(items) {
  const scField = $('field-service-pct');
  const taxField = $('field-tax-pct');
  const svcRaw = String($('form-service-pct')?.value || '').trim();
  const taxRaw = String($('form-tax-pct')?.value || '').trim();
  const hasFilledItem = Array.isArray(items) && items.some((it) => (it.name || '').trim() !== '' && (Number(it.price) || 0) > 0);
  const showSc = hasFilledItem || svcRaw !== '';
  const showTax = (showSc && svcRaw !== '') || taxRaw !== '';
  if (scField) scField.classList.toggle('hidden', !showSc);
  if (taxField) taxField.classList.toggle('hidden', !showTax);
}

function updateItemsSubtotal(autoFillTotal = true) {
  const items = collectItemRows();
  syncProgressiveChargeFields(items);
  const subtotal = items.reduce((sum, item) => sum + item.price, 0);
  const { service, tax } = computeChargesFromPercents(
    subtotal,
    $('form-service-pct')?.value,
    $('form-tax-pct')?.value
  );
  const badge = $('items-subtotal');
  if (subtotal > 0) {
    badge.textContent = `Subtotal: ${formatRupiah(subtotal)}`;
    badge.classList.remove('hidden');
    if (autoFillTotal) {
      $('form-total').value = formatNumberID(subtotal + service + tax);
    }
  } else {
    badge.classList.add('hidden');
    if (autoFillTotal) {
      $('form-total').value = '';
    }
  }
  renderSplitSummary();
  return subtotal;
}

async function loadKnownUsers() {
  if (!state.auth?.token) return;
  try {
    const res = await fetch('/api/auth/users', {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok && Array.isArray(data.users)) {
      state.knownUsers = data.users;
      syncUserTagDatalist();
    }
  } catch {
    // ignore autocomplete load errors
  }
}

function syncUserTagDatalist() {
  const datalist = $('user-tag-list');
  if (!datalist) return;
  const me = state.auth?.user?.username || '';
  const friendNames = getFriendUsernames().filter((u) => u !== me);
  datalist.innerHTML = friendNames.map((u) => `<option value="${escapeHtml(u)}"></option>`).join('');
}

async function respondFriendRequestClient(requestId, action) {
  if (isDemoSession()) {
    const reqIdx = (state.incomingRequests || []).findIndex((r) => String(r.requestId) === String(requestId));
    if (reqIdx !== -1) {
      const req = state.incomingRequests[reqIdx];
      state.incomingRequests.splice(reqIdx, 1);
      if (action === 'accept' && req?.fromUsername) {
        const exists = (state.friends || []).some((f) => String(f.username).toLowerCase() === String(req.fromUsername).toLowerCase());
        if (!exists) {
          state.friends.push({
            username: req.fromUsername,
            email: req.fromEmail || '',
            groupName: req.groupName || 'Umum',
            createdAt: '2026-12-02 12:00:00',
          });
        }
      }
      window.dispatchEvent(new CustomEvent('catatstruk-friend-requests', { detail: state.incomingRequests.length }));
      renderFriendsList();
      syncUserTagDatalist();
      populateSplitGroupSelect();
      showToast(action === 'accept' ? '✓ Permintaan pertemanan diterima (Demo)!' : 'Permintaan pertemanan ditolak (Demo).', action === 'accept' ? 'success' : 'info');
    }
    return;
  }
  try {
    const res = await fetch('/api/friends', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        action: action === 'accept' ? 'accept_request' : 'reject_request',
        requestId,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Gagal memproses permintaan.', 'error');
      return;
    }
    showToast(action === 'accept' ? '✓ Permintaan pertemanan diterima!' : 'Permintaan pertemanan ditolak.', action === 'accept' ? 'success' : 'info');
    await loadFriends();
    renderFriendsList();
  } catch {
    showToast('Gagal memproses permintaan pertemanan.', 'error');
  }
}

function parseFriendGroups(raw) {
  const parts = String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? Array.from(new Set(parts)) : ['Umum'];
}

function computeFriendSocialLevel(friendUsername) {
  const uname = String(friendUsername || '').trim().toLowerCase();
  if (!uname) return { count: 0, level: 1, label: 'Lv.1 Baru', tierClass: 'lv1' };
  let count = 0;
  (state.transactions || []).forEach((tx) => {
    let matched = false;
    if (String(tx.sharedBy || '').trim().toLowerCase() === uname) matched = true;
    if (!matched && Array.isArray(tx.splitDetails)) {
      if (tx.splitDetails.some((s) => String(s.username || '').trim().toLowerCase() === uname)) matched = true;
    }
    if (!matched && Array.isArray(tx.items)) {
      if (tx.items.some((it) => {
        const ou = String(it.ownerUsername || '').trim().toLowerCase();
        const ow = String(it.owner || '').trim().toLowerCase();
        return ou === uname || ow.split(/[\s,]+/).includes(uname) || ow.split(/[\s,]+/).includes(`@${uname}`);
      })) {
        matched = true;
      }
    }
    if (!matched && String(tx.notes || '').toLowerCase().includes(`@${uname}`)) matched = true;
    if (matched) count += 1;
  });

  if (count >= 11) return { count, level: 5, label: 'Lv.5 Inner Circle', tierClass: 'lv5' };
  if (count >= 6) return { count, level: 4, label: 'Lv.4 Bestie', tierClass: 'lv4' };
  if (count >= 3) return { count, level: 3, label: 'Lv.3 Akrab', tierClass: 'lv3' };
  if (count >= 1) return { count, level: 2, label: 'Lv.2 Kenalan', tierClass: 'lv2' };
  return { count: 0, level: 1, label: 'Lv.1 Baru', tierClass: 'lv1' };
}

function renderFriendsList() {
  const reqSec = $('friend-requests-section');
  const reqList = $('friend-requests-list');
  if (reqSec && reqList) {
    const inc = Array.isArray(state.incomingRequests) ? state.incomingRequests : [];
    reqSec.classList.toggle('hidden', inc.length === 0);
    reqList.innerHTML = inc
      .map(
        (r) => `
        <li style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:10px;background:var(--surface);border:1px solid var(--border);">
          <div style="min-width:0;">
            <strong style="display:block;font-size:0.84rem;">@${escapeHtml(r.fromUsername)}</strong>
            <small class="muted">${escapeHtml(r.fromEmail || '')} • ${escapeHtml(r.groupName || 'Umum')}</small>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            <button type="button" class="btn btn-primary btn-accept-freq" data-req-id="${escapeHtml(r.requestId)}" style="padding:5px 10px;font-size:0.76rem;">✓ Accept</button>
            <button type="button" class="btn btn-danger-outline btn-reject-freq" data-req-id="${escapeHtml(r.requestId)}" style="padding:5px 10px;font-size:0.76rem;">✕</button>
          </div>
        </li>`
      )
      .join('');
    reqList.querySelectorAll('.btn-accept-freq').forEach((b) => {
      b.addEventListener('click', () => respondFriendRequestClient(b.dataset.reqId, 'accept'));
    });
    reqList.querySelectorAll('.btn-reject-freq').forEach((b) => {
      b.addEventListener('click', () => respondFriendRequestClient(b.dataset.reqId, 'reject'));
    });
  }

  const listEl = $('friends-list');
  const flatListEl = $('friends-flat-list');
  const sortSel = $('friends-sort-select');
  const emptyEl = $('friends-empty');
  const quotaEl = $('friends-quota-badge');
  const inviteSel = $('invite-group-select');
  const friends = state.friends || [];
  const groups = Array.isArray(state.groups) && state.groups.length > 0 ? state.groups : ['Umum'];
  const maxFriends = state.maxFriends || 50;

  if (quotaEl) {
    quotaEl.textContent = `${friends.length} / ${maxFriends} Anggota`;
  }

  if (inviteSel) {
    const prev = inviteSel.value;
    const opts = groups.includes('Umum') ? groups : ['Umum', ...groups];
    inviteSel.innerHTML = opts.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');
    if (prev && opts.includes(prev)) inviteSel.value = prev;
  }

  // Render dedicated Friend List with sorting (awal berteman / terbaru / social level / nama) & multi-group assign
  if (flatListEl) {
    if (friends.length === 0) {
      flatListEl.innerHTML = '<li class="muted" style="font-size:0.8rem;padding:8px 0;">Belum ada teman terdaftar.</li>';
    } else {
      const sortMode = sortSel?.value || 'oldest';
      const namedGroups = groups.filter((g) => g !== 'Umum');
      const withMeta = friends.map((f) => ({
        ...f,
        groupsArr: parseFriendGroups(f.groupName),
        social: computeFriendSocialLevel(f.username),
        createdMs: Date.parse(String(f.createdAt || '').replace(' ', 'T') + '+07:00') || 0,
      }));
      withMeta.sort((a, b) => {
        if (sortMode === 'oldest') return a.createdMs - b.createdMs || a.username.localeCompare(b.username);
        if (sortMode === 'newest') return b.createdMs - a.createdMs || a.username.localeCompare(b.username);
        if (sortMode === 'social') return b.social.count - a.social.count || a.username.localeCompare(b.username);
        return a.username.localeCompare(b.username);
      });

      flatListEl.innerHTML = withMeta
        .map((f) => {
          const lockedGroups = f.groupsArr.filter((gName) => {
            if (gName === 'Umum') return false;
            const meta = (state.groupsMeta || []).find((m) => m.name === gName);
            return Boolean(meta?.isLocked);
          });
          const hasLockedGroup = lockedGroups.length > 0;
          const sinceStr = f.createdAt ? String(f.createdAt).slice(0, 10) : '-';
          const groupCheckboxes = namedGroups.length > 0
            ? `<div class="friend-assign-wrap hidden" data-assign-wrap="${escapeHtml(f.username)}">
                <div class="friend-assign-checks">
                  ${namedGroups.map((gName) => {
                    const checked = f.groupsArr.includes(gName);
                    const gMeta = (state.groupsMeta || []).find((m) => m.name === gName);
                    const gLocked = Boolean(gMeta?.isLocked);
                    return `<label class="friend-assign-chip"><input type="checkbox" value="${escapeHtml(gName)}" ${checked ? 'checked' : ''} ${gLocked && checked ? 'disabled' : ''} /><span>${escapeHtml(gName)}${gLocked && checked ? ' 🔒' : ''}</span></label>`;
                  }).join('')}
                </div>
                <button type="button" class="btn btn-primary btn-save-assign-groups" data-username="${escapeHtml(f.username)}" style="padding:4px 10px;font-size:0.74rem;margin-top:6px;">Simpan Grup</button>
              </div>`
            : '';

          return `
            <li class="friend-flat-card">
              <div class="friend-row">
                <div class="friend-meta">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <strong>@${escapeHtml(f.username)}</strong>
                    <span class="social-level-badge ${f.social.tierClass}" title="Interaksi split bill &amp; transaksi">${escapeHtml(f.social.label)} • ${f.social.count}×</span>
                  </div>
                  <small>${escapeHtml(f.email || '-')} • Sejak ${escapeHtml(sinceStr)}</small>
                  <div class="friend-group-pills">
                    ${f.groupsArr.map((g) => `<span class="friend-group-pill">${escapeHtml(g)}</span>`).join('')}
                  </div>
                </div>
                <div style="display:flex;gap:6px;flex-shrink:0;align-items:center;">
                  ${namedGroups.length > 0 ? `<button type="button" class="btn btn-secondary btn-toggle-assign-groups" data-username="${escapeHtml(f.username)}" style="padding:5px 9px;font-size:0.74rem;">+ Grup</button>` : ''}
                  ${hasLockedGroup ? '' : `<button type="button" class="btn btn-danger-outline btn-remove-friend" data-username="${escapeHtml(f.username)}" style="padding:5px 10px;font-size:0.74rem;">Hapus</button>`}
                </div>
              </div>
              ${groupCheckboxes}
            </li>
          `;
        })
        .join('');

      flatListEl.querySelectorAll('.btn-toggle-assign-groups').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wrap = flatListEl.querySelector(`[data-assign-wrap="${CSS.escape(btn.dataset.username)}"]`);
          wrap?.classList.toggle('hidden');
        });
      });

      flatListEl.querySelectorAll('.btn-save-assign-groups').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const uname = btn.dataset.username;
          const wrap = flatListEl.querySelector(`[data-assign-wrap="${CSS.escape(uname)}"]`);
          const selected = Array.from(wrap?.querySelectorAll('input[type="checkbox"]:checked') || []).map((cb) => cb.value);
          btn.disabled = true;
          try {
            const res = await fetch('/api/friends', {
              method: 'POST',
              headers: getAuthHeaders(),
              body: JSON.stringify({ action: 'assign_groups', friendUsername: uname, groupNames: selected }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.ok) {
              showToast(data.error || 'Gagal memperbarui grup teman.', 'error');
              return;
            }
            showToast(`Grup @${uname} diperbarui: ${data.groupName}`, 'success');
            await loadFriends();
          } finally {
            btn.disabled = false;
          }
        });
      });
    }
  }

  if (!listEl || !emptyEl) return;
  if (friends.length === 0 && (!state.groups || state.groups.length === 0)) {
    listEl.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }
  emptyEl.classList.add('hidden');

  const grouped = new Map();
  groups.forEach((g) => grouped.set(g, []));
  friends.forEach((f) => {
    parseFriendGroups(f.groupName).forEach((gName) => {
      if (!grouped.has(gName)) grouped.set(gName, []);
      grouped.get(gName).push(f);
    });
  });

  listEl.innerHTML = Array.from(grouped.entries())
    .map(([gName, members]) => {
      const isDefaultUmum = gName === 'Umum';
      const meta = (state.groupsMeta || []).find((g) => g.name === gName);
      const isLocked = isDefaultUmum ? false : Boolean(meta?.isLocked);
      const lockBadge = isDefaultUmum
        ? '<span class="group-lock-badge">🔓 Bebas Edit</span>'
        : isLocked
          ? '<span class="group-lock-badge locked">🔒 Terkunci (&gt;24j)</span>'
          : `<span class="group-lock-badge">⏱️ Sisa ${meta?.hoursRemaining ?? 24}j edit</span>`;
      const membersHtml = members.length === 0
        ? '<p class="muted" style="font-size:0.78rem;margin:4px 0 0;">Belum ada anggota di grup ini.</p>'
        : members
            .map((f) => `
              <div class="friend-row" style="margin-top:6px;">
                <div class="friend-meta">
                  <strong>@${escapeHtml(f.username)}</strong>
                  <small>${escapeHtml(f.email || '-')}</small>
                </div>
                ${isLocked ? '' : `<button type="button" class="btn btn-danger-outline btn-remove-friend" data-username="${escapeHtml(f.username)}" style="padding:5px 10px;font-size:0.76rem;">Hapus</button>`}
              </div>
            `)
            .join('');

      return `
        <li class="friend-group-block">
          <div class="friend-group-head">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong>👥 ${escapeHtml(gName)} (${members.length})</strong>
              ${lockBadge}
            </div>
            ${isDefaultUmum || isLocked ? '' : `<button type="button" class="btn btn-danger-outline btn-delete-group" data-group="${escapeHtml(gName)}" style="padding:3px 9px;font-size:0.72rem;">Hapus Grup</button>`}
          </div>
          ${membersHtml}
        </li>
      `;
    })
    .join('');
}

function populateSplitGroupSelect() {
  const wrap = $('split-group-quick-wrap');
  const sel = $('form-split-group');
  if (!wrap || !sel) return;
  const groupsWithMembers = (state.groups || []).filter((g) =>
    (state.friends || []).some((f) => parseFriendGroups(f.groupName).includes(g))
  );
  if (groupsWithMembers.length === 0) {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  sel.innerHTML = [
    '<option value="">— Pilih Grup untuk Split Tagihan —</option>',
    ...groupsWithMembers.map((g) => {
      const cnt = (state.friends || []).filter((f) => parseFriendGroups(f.groupName).includes(g)).length;
      return `<option value="${escapeHtml(g)}">${escapeHtml(g)} (${cnt} teman)</option>`;
    }),
  ].join('');
}

async function loadFriends() {
  if (isDemoSession()) {
    renderFriendsList();
    syncUserTagDatalist();
    populateSplitGroupSelect();
    return;
  }
  if (!state.auth?.token) return;
  try {
    const res = await fetch('/api/friends', {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok && Array.isArray(data.friends)) {
      state.friends = data.friends;
      state.groups = Array.isArray(data.groups) ? data.groups : [];
      state.groupsMeta = Array.isArray(data.groupsMeta) ? data.groupsMeta : [];
      state.incomingRequests = Array.isArray(data.incomingRequests) ? data.incomingRequests : [];
      state.outgoingRequests = Array.isArray(data.outgoingRequests) ? data.outgoingRequests : [];
      state.maxFriends = data.maxFriends || 50;
      window.dispatchEvent(new CustomEvent('catatstruk-friend-requests', { detail: state.incomingRequests.length }));
      if (state.incomingRequests.length > 0 && !sessionStorage.getItem('catatstruk_freq_toasted')) {
        sessionStorage.setItem('catatstruk_freq_toasted', '1');
        showToast(`📩 Ada ${state.incomingRequests.length} permintaan pertemanan baru! Cek menu Groups & Friends.`, 'info');
      }
      try {
        localStorage.setItem('catatstruk_groups_v1', JSON.stringify({
          groups: state.groups,
          friends: state.friends,
        }));
      } catch { }
      renderFriendsList();
      syncUserTagDatalist();
      populateSplitGroupSelect();
    }
  } catch {
    // ignore
  }
}

let dpViewYear = new Date().getFullYear();
let dpViewMonth = new Date().getMonth();
let dpSelectedDate = '';

function updateFormDateLabel() {
  const input = $('form-date');
  const label = $('form-date-label');
  if (!input || !label) return;
  const val = input.value || getTodayDate();
  input.value = val;
  label.textContent = formatDateID(val) || val;
}

function renderCustomDateGrid() {
  const grid = $('dp-grid');
  const monthLabel = $('date-picker-month-label');
  if (!grid || !monthLabel) return;

  const MONTHS_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  monthLabel.textContent = `${MONTHS_ID[dpViewMonth]} ${dpViewYear}`;

  const firstDay = new Date(dpViewYear, dpViewMonth, 1).getDay(); // 0=Sun..6=Sat
  const offset = (firstDay + 6) % 7; // 0=Mon..6=Sun
  const daysInMonth = new Date(dpViewYear, dpViewMonth + 1, 0).getDate();
  const selectedVal = dpSelectedDate || $('form-date')?.value || '';
  const todayVal = getTodayDate();

  let html = '';
  for (let i = 0; i < offset; i += 1) {
    html += '<button type="button" class="dp-day empty" disabled tabindex="-1"></button>';
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const iso = `${dpViewYear}-${String(dpViewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const isSel = iso === selectedVal;
    const isToday = iso === todayVal;
    html += `<button type="button" class="dp-day${isToday ? ' today' : ''}${isSel ? ' selected' : ''}" data-date="${iso}">${d}</button>`;
  }
  grid.innerHTML = html;

  grid.querySelectorAll('.dp-day[data-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dpSelectedDate = btn.dataset.date;
      renderCustomDateGrid();
    });
  });
}

function openCustomDatePicker() {
  const val = $('form-date')?.value || getTodayDate();
  dpSelectedDate = val;
  const [y, m] = val.split('-').map(Number);
  if (y && m) {
    dpViewYear = y;
    dpViewMonth = m - 1;
  } else {
    const now = new Date();
    dpViewYear = now.getFullYear();
    dpViewMonth = now.getMonth();
  }
  renderCustomDateGrid();

  const prevBtn = $('dp-prev-month');
  const nextBtn = $('dp-next-month');
  const todayBtn = $('dp-today-btn');
  const applyBtn = $('dp-apply-btn');
  if (prevBtn && !prevBtn.dataset.dpBound) {
    prevBtn.dataset.dpBound = '1';
    prevBtn.addEventListener('click', () => {
      dpViewMonth -= 1;
      if (dpViewMonth < 0) { dpViewMonth = 11; dpViewYear -= 1; }
      renderCustomDateGrid();
    });
  }
  if (nextBtn && !nextBtn.dataset.dpBound) {
    nextBtn.dataset.dpBound = '1';
    nextBtn.addEventListener('click', () => {
      dpViewMonth += 1;
      if (dpViewMonth > 11) { dpViewMonth = 0; dpViewYear += 1; }
      renderCustomDateGrid();
    });
  }
  if (todayBtn && !todayBtn.dataset.dpBound) {
    todayBtn.dataset.dpBound = '1';
    todayBtn.addEventListener('click', () => {
      const today = getTodayDate();
      dpSelectedDate = today;
      const [ty, tm] = today.split('-').map(Number);
      dpViewYear = ty;
      dpViewMonth = tm - 1;
      renderCustomDateGrid();
    });
  }
  if (applyBtn && !applyBtn.dataset.dpBound) {
    applyBtn.dataset.dpBound = '1';
    applyBtn.addEventListener('click', () => {
      if ($('form-date') && dpSelectedDate) {
        $('form-date').value = dpSelectedDate;
      }
      updateFormDateLabel();
      closeModal('modal-date-picker');
    });
  }

  openModal('modal-date-picker');
}

function buildGoogleMapsUrl(location) {
  const raw = String(location || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(raw)}`;
}

function updateLocationLinkPreview() {
  const val = $('form-location')?.value.trim() || '';
  const link = $('btn-open-location');
  if (!link) return;
  if (val) {
    link.href = buildGoogleMapsUrl(val);
    link.classList.remove('hidden');
  } else {
    link.href = '#';
    link.classList.add('hidden');
  }
}

function syncPaymentMethodForCategory(catValue) {
  const isSalary = catValue === 'Gaji (THP)';
  const payWrap = $('form-payment-wrap');
  const paySel = $('form-payment');
  if (payWrap) payWrap.classList.toggle('is-disabled', isSalary);
  if (paySel) {
    if (isSalary) paySel.value = 'Transfer';
    paySel.disabled = isSalary;
    syncSelectUI(paySel);
  }
}

function openReceiptModal(data = null) {
  const isEdit = Boolean(data && data.id);
  const alertEl = $('receipt-form-alert');
  if (alertEl) {
    alertEl.textContent = '';
    alertEl.classList.add('hidden');
  }
  document.querySelectorAll('#receipt-form .input-invalid').forEach((el) => el.classList.remove('input-invalid'));
  const tDict = I18N[getSavedLang()] || I18N.id;
  $('modal-receipt-title').textContent = isEdit
    ? (tDict.receiptModalEdit || 'Edit Detail Struk')
    : (tDict.receiptModalConfirm || 'Konfirmasi Data Struk');
  $('form-id').value = data?.id || '';
  $('form-merchant').value = data?.merchant || '';
  $('form-date').value = data?.date || getTodayDate();
  updateFormDateLabel();
  const rawCat = String(data?.category || '').trim();
  const coreCats = [
    'Pengeluaran Sehari-hari',
    'Cicilan / Paylater',
    'Self Reward',
    'Emergency',
    'Persembahan',
    'Gaji (THP)',
    'Food n Beverages',
    'Utility',
    'Daily Needs',
  ];
  const isCustomUtil = Boolean(rawCat && !coreCats.includes(rawCat));
  $('form-category').value = isCustomUtil ? 'Utility' : (CATEGORIES[rawCat] ? rawCat : 'Pengeluaran Sehari-hari');
  const utilWrap = $('form-utility-custom-wrap');
  const utilInput = $('form-utility-custom');
  const isUtilSelected = $('form-category').value === 'Utility';
  if (utilWrap) {
    utilWrap.classList.remove('hidden');
    utilWrap.classList.toggle('is-disabled', !isUtilSelected);
  }
  if (utilInput) {
    utilInput.disabled = !isUtilSelected;
    utilInput.value = isCustomUtil ? rawCat : '';
  }
  syncUserUtilityUI();
  let itemsArr = Array.isArray(data?.items) ? data.items.map((it) => ({ ...it })) : [];
  const rawDataTotal = Math.max(0, Math.round(Number(data?.total) || 0));
  if (!isEdit && rawDataTotal > 0 && itemsArr.some((it) => (Number(it.qty) || 1) > 1)) {
    const rawTax = Math.max(0, Math.round(Number(data?.tax) || 0));
    const rawSvc = Math.max(0, Math.round(Number(data?.service) || 0));
    const expectedSub = Math.max(0, rawDataTotal - rawTax - rawSvc);
    const sumAsLine = itemsArr.reduce((s, i) => s + Math.max(0, Number(i.price) || 0), 0);
    const sumAsUnit = itemsArr.reduce((s, i) => s + Math.max(1, Number(i.qty) || 1) * Math.max(0, Number(i.price) || 0), 0);
    if (Math.abs(sumAsUnit - expectedSub) < Math.abs(sumAsLine - expectedSub)) {
      itemsArr = itemsArr.map((i) => {
        const q = Math.max(1, Math.round(Number(i.qty) || 1));
        const p = Math.max(0, Math.round(Number(i.price) || 0));
        return { ...i, qty: q, price: q > 1 ? q * p : p };
      });
    }
  }
  const itemsSub = itemsArr.reduce((s, i) => s + Math.max(0, Number(i.price) || 0), 0);
  let svcPct = data?.servicePct > 0 ? data.servicePct : '';
  let txPct = data?.taxPct > 0 ? data.taxPct : '';
  if (svcPct === '' && data?.service > 0 && itemsSub > 0) {
    svcPct = Math.round((data.service / itemsSub) * 1000) / 10;
  }
  if (txPct === '' && data?.tax > 0 && (itemsSub + (data?.service || 0)) > 0) {
    txPct = Math.round((data.tax / (itemsSub + (data?.service || 0))) * 1000) / 10;
  }
  if ($('form-service-pct')) $('form-service-pct').value = svcPct ? String(svcPct) : '';
  if ($('form-tax-pct')) $('form-tax-pct').value = txPct ? String(txPct) : '';
  $('form-total').value = data?.total ? formatNumberID(data.total) : '';
  $('form-payment').value = data?.paymentMethod || 'QRIS';
  syncPaymentMethodForCategory($('form-category').value);
  syncSelectUI($('form-category'));
  syncSelectUI($('form-payment'));
  renderItemRows(data?.items || []);
  if ($('form-location')) {
    $('form-location').value = data?.location || '';
    updateLocationLinkPreview();
  }
  $('form-notes').value = data?.notes || '';

  const isReimburse = Boolean(data?.reimburse);
  const reimburseEl = $('form-reimburse');
  const reimburseStatusEl = $('form-reimburse-status');
  const reimburseWrap = $('reimburse-status-wrap');
  if ($('form-reimburse')) $('form-reimburse').checked = isReimburse;
  if ($('form-share-social')) $('form-share-social').checked = false;
  if (reimburseStatusEl) reimburseStatusEl.value = data?.reimburseStatus === 'claimed' ? 'claimed' : 'pending';
  if (reimburseWrap) reimburseWrap.classList.toggle('hidden', !isReimburse);

  populateItinerarySelect(data?.itineraryId || '', data?.itineraryItemId || '');

  const thumb = data?.thumb || '';
  state.pendingThumb = thumb;
  if (thumb) {
    $('form-thumb').src = thumb;
    $('form-thumb-wrap').classList.remove('hidden');
  } else {
    $('form-thumb-wrap').classList.add('hidden');
  }

  $('btn-delete-tx').classList.toggle('hidden', !isEdit);
  if (state.friends.length === 0) loadFriends();
  populateSplitGroupSelect();
  syncMerchantDatalist();
  updateMerchantVisitHint($('form-merchant')?.value || '');
  renderSplitSummary();
  openModal('modal-receipt');
}

// Google Sheets Sync & Validation
const GOOGLE_SHEET_RE = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9-_]+(?:\/.*)?$/;
const APPS_SCRIPT_RE = /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9-_]+\/exec(?:\?.*)?$/;

function isGoogleSpreadsheetUrl(url) {
  return GOOGLE_SHEET_RE.test(String(url || '').trim());
}

function isValidSheetUrl(url) {
  const clean = String(url || '').trim();
  return isGoogleSpreadsheetUrl(clean) || APPS_SCRIPT_RE.test(clean);
}

function openAccountModal({ requireEmail = false } = {}) {
  const u = state.auth?.user;
  if (!u) return;
  const info = getPremiumInfo(u);
  $('account-username').textContent = u.username || '-';
  const bdInput = $('account-birthdate-input');
  if (bdInput) {
    try {
      const finKey = `catatstruk_finplan_v1_${u.username || 'guest'}`;
      const finRaw = localStorage.getItem(finKey);
      const fin = finRaw ? JSON.parse(finRaw) : {};
      bdInput.value = fin?.birthDate || '';
      bdInput.onchange = () => {
        try {
          const curRaw = localStorage.getItem(finKey);
          const cur = curRaw ? JSON.parse(curRaw) : {};
          cur.birthDate = bdInput.value || '';
          localStorage.setItem(finKey, JSON.stringify(cur));
          window.dispatchEvent(new CustomEvent('catatstruk-birthdate-updated', { detail: cur.birthDate }));
        } catch { }
      };
    } catch { }
  }
  const numEl = $('account-user-number');
  if (numEl) {
    if (u.id) {
      numEl.textContent = `MEMBER #${u.id}`;
      numEl.classList.remove('hidden');
    } else {
      numEl.classList.add('hidden');
    }
  }
  const joinedEl = $('account-joined-at');
  if (joinedEl) {
    const datePart = String(u.created_at || '').slice(0, 10);
    if (datePart) {
      joinedEl.textContent = `Joined ${formatDateID(datePart)}`;
      joinedEl.classList.remove('hidden');
    } else {
      joinedEl.classList.add('hidden');
    }
  }
  const rawEmail = String(u.email || '').trim();
  const maskedUiEmail = rawEmail && rawEmail.includes('@') && !rawEmail.includes('****')
    ? (() => {
      const [loc, dom] = rawEmail.split('@');
      return `${loc.length <= 2 ? `${loc[0]}****` : `${loc.slice(0, 2)}****${loc.length > 4 ? loc.slice(-1) : ''}`}@${dom}`;
    })()
    : rawEmail;
  $('account-email').textContent = maskedUiEmail || 'Email not set';
  const avatarInitial = $('account-avatar');
  const avatarImg = $('account-avatar-img');
  if (avatarInitial) avatarInitial.textContent = (u.username || 'U').slice(0, 1).toUpperCase();
  const savedAvatar = u.username ? localStorage.getItem(`catatstruk_avatar_${u.username}`) : '';
  if (avatarImg && avatarInitial) {
    if (savedAvatar) {
      avatarImg.src = savedAvatar;
      avatarImg.classList.remove('hidden');
      avatarInitial.classList.add('hidden');
    } else {
      avatarImg.classList.add('hidden');
      avatarInitial.classList.remove('hidden');
    }
  }

  const tierEl = $('account-tier');
  const expiryEl = $('account-expiry-note');
  tierEl.classList.remove('warn', 'regular');
  if (info.isLifetime) {
    tierEl.textContent = 'Lifetime Premium';
    if (expiryEl) expiryEl.textContent = '';
  } else if (info.isPremium) {
    tierEl.textContent = info.isExpiringSoon
      ? `Premium • ${info.daysRemaining} days left`
      : 'Premium • Active';
    if (info.isExpiringSoon) tierEl.classList.add('warn');
    if (expiryEl) expiryEl.textContent = `Expires on ${formatDateID(info.until)}`;
  } else {
    tierEl.textContent = 'Free User (Demo Mode)';
    tierEl.classList.add('regular');
    if (expiryEl) {
      expiryEl.textContent = info.isExpired
        ? `Premium expired on ${formatDateID(info.until)}`
        : 'Not subscribed to Premium';
    }
  }

  const missingEmail = !rawEmail;
  const mustVerify = requireEmail || missingEmail;
  $('btn-close-account-modal')?.classList.toggle('hidden', mustVerify);
  $('account-email-required-note')?.classList.toggle('hidden', !missingEmail);
  $('account-email-input').value = '';
  $('account-otp-input').value = '';
  $('account-otp-wrap')?.classList.add('hidden');
  $('account-email-error')?.classList.add('hidden');

  $('account-sheet-wrap')?.classList.toggle('hidden', !isPremiumUser() || missingEmail);
  $('btn-save-account-sheet')?.classList.toggle('hidden', !isPremiumUser() || missingEmail);
  if ($('account-sheet-url')) $('account-sheet-url').value = state.settings.sheetUrl || '';
  $('account-sheet-error')?.classList.add('hidden');
  openModal('modal-account');
}

function requireAuthReady() {
  if (!state.auth?.user) {
    logoutUser();
    return false;
  }
  if (!String(state.auth.user.email || '').trim()) {
    openAccountModal({ requireEmail: true });
    showToast('Harap isi & verifikasi email akun Anda dengan OTP terlebih dahulu.', 'info');
    return false;
  }
  return true;
}

function requireSheetConfigured() {
  if (!state.auth?.user) {
    logoutUser();
    return false;
  }
  if (!String(state.auth.user.email || '').trim()) {
    openAccountModal({ requireEmail: true });
    showToast('Harap isi & verifikasi email akun Anda dengan OTP terlebih dahulu.', 'info');
    return false;
  }
  if (!isPremiumUser()) {
    showToast('Fitur Foto Struk & Sync Google Sheet khusus akun Premium. Akun Anda saat ini User Reguler (Mode Demo).', 'info');
    return false;
  }
  const activeUrl = state.settings.sheetUrl || loadSheetSession() || state.auth?.user?.sheet_url || '';
  if (isValidSheetUrl(activeUrl)) {
    state.settings.sheetUrl = activeUrl;
    saveSheetSession(activeUrl);
    return true;
  }
  renderStatusPills();
  $('req-sheet-url').value = '';
  openModal('modal-require-sheet');
  showToast('Please connect your Google Sheet link first.', 'info');
  return false;
}

async function postToGoogleSheet(payload) {
  const url = state.settings.sheetUrl.trim();
  if (!isValidSheetUrl(url)) {
    throw new Error('Link Google Sheet tidak valid.');
  }

  // Jika user memasukkan link Google Sheet langsung (docs.google.com), kirim via Vercel API /api/sheets
  if (isGoogleSpreadsheetUrl(url)) {
    const res = await fetch('/api/sheets', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ ...payload, sheetUrl: url }),
    });
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  const body = JSON.stringify(payload);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({ ok: true }));
      if (data.ok === false) throw new Error(data.error || 'Apps Script error');
      return data;
    }
    throw new Error(`HTTP ${res.status}`);
  } catch (err) {
    if (err.name === 'TypeError') {
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body,
      });
      return { ok: true, opaque: true };
    }
    throw err;
  }
}

function expandTransactionToSheetRows(tx) {
  const syncedAt = getLocalSyncedAt();
  const items = Array.isArray(tx.items)
    ? tx.items.filter((i) => (i.name || '').trim() !== '' || (Number(i.price) || 0) > 0)
    : [];

  if (items.length === 0) {
    return [
      {
        id: tx.id,
        date: tx.date,
        merchant: tx.merchant,
        category: tx.category,
        itemsText: tx.notes || tx.merchant,
        total: Math.max(0, Number(tx.total) || 0),
        paymentMethod: tx.paymentMethod,
        notes: tx.notes || '',
        syncedAt,
      },
    ];
  }

  const itemsSum = items.reduce((s, i) => s + Math.max(0, Number(i.price) || 0), 0);
  const txTotal = Math.max(0, Number(tx.total) || 0);
  const splitNote = Array.isArray(tx.splitDetails) && tx.splitDetails.length > 1
    ? `Split: ${tx.splitDetails.map((s) => `${s.isRegistered && !s.isSelf ? `@${s.owner}` : s.owner}: ${formatRupiah(s.total)}`).join(' | ')}`
    : '';
  const combinedNotes = [tx.notes || '', splitNote].filter(Boolean).join(' • ');

  const rows = items.map((item, idx) => {
    const qty = Math.max(1, Number(item.qty) || 1);
    const price = Math.max(0, Number(item.price) || 0);
    const rowTotal = itemsSum > 0 ? price : (idx === 0 ? txTotal : 0);
    const ownerTag = item.owner ? ` [${item.owner}]` : '';
    return {
      id: tx.id,
      date: tx.date,
      merchant: tx.merchant,
      category: tx.category,
      itemsText: `${item.name || 'Item'} (x${qty})${ownerTag}`,
      total: rowTotal,
      paymentMethod: tx.paymentMethod,
      notes: combinedNotes,
      syncedAt,
    };
  });

  if (itemsSum > 0 && txTotal > itemsSum) {
    rows.push({
      id: tx.id,
      date: tx.date,
      merchant: tx.merchant,
      category: tx.category,
      itemsText: 'Pajak & Service',
      total: txTotal - itemsSum,
      paymentMethod: tx.paymentMethod,
      notes: combinedNotes,
      syncedAt,
    });
  }

  return rows;
}

async function syncSingleTransaction(tx) {
  if (!state.settings.sheetUrl.trim()) return false;
  try {
    await postToGoogleSheet({
      action: 'append',
      rows: expandTransactionToSheetRows(tx),
    });
    tx.synced = true;
    saveTransactions();
    return true;
  } catch (err) {
    console.error('Sync failed:', err);
    return false;
  }
}

async function syncAllPending() {
  if (!state.settings.sheetUrl.trim()) {
    showToast('Hubungkan Google Sheet dulu di menu Pengaturan.', 'info');
    openSettingsModal();
    return;
  }
  const pending = state.transactions.filter((t) => !t.synced && t.status !== 'outstanding');
  if (pending.length === 0) {
    showToast('Semua struk sudah tersinkron ke Google Sheet!', 'success');
    return;
  }

  showLoader({
    mode: 'sync',
    title: 'Mengexport ke Google Sheet...',
    desc: `Mengirim ${pending.length} struk ke Google Sheet Anda.`,
  });
  try {
    await postToGoogleSheet({
      action: 'append',
      rows: pending.flatMap((tx) => expandTransactionToSheetRows(tx)),
    });
    pending.forEach((tx) => { tx.synced = true; });
    saveTransactions();
    renderAll();
    showToast(`${pending.length} struk berhasil diexport ke Google Sheet!`, 'success');
  } catch (err) {
    showToast(`Gagal export: ${err.message}`, 'error');
  } finally {
    hideLoader();
  }
}

function parseItemsTextToArray(itemsText) {
  if (!itemsText) return [];
  return String(itemsText)
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(.*?)(?:\s+x(\d+))?\s*-\s*(\d+)$/i);
      if (m) {
        return { name: m[1].trim(), qty: Math.max(1, Number(m[2]) || 1), price: Math.max(0, Number(m[3]) || 0) };
      }
      return { name: part, qty: 1, price: 0 };
    });
}

async function loadTransactionsFromDb() {
  if (!state.auth?.token) return [];
  const res = await fetch('/api/transactions', {
    method: 'GET',
    headers: getAuthHeaders(),
  });
  if (res.status === 401) {
    saveAuthSession({ user: null, token: '' });
    window.location.replace('/login');
    return [];
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    showToast(data.error || 'Gagal memuat data transaksi dari database.', 'error');
    return [];
  }
  const thumbs = readTxThumbsCache();
  return Array.isArray(data.transactions)
    ? data.transactions.map((t) => ({ ...t, thumb: t.thumb || thumbs[t.id] || '' }))
    : [];
}

async function syncTransactionsToDb(txList) {
  if (!state.auth?.token || !Array.isArray(txList) || txList.length === 0) {
    return { inserted: 0, transactions: state.transactions };
  }
  const res = await fetch('/api/transactions', {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      transactions: txList.map((t) => ({ ...t, thumb: '' })),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) return { inserted: 0, transactions: state.transactions };
  return data;
}

async function upsertTransactionToDb(tx) {
  if (!state.auth?.token || !tx?.id) return;
  await fetch('/api/transactions', {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify({ transaction: { ...tx, thumb: '' } }),
  }).catch(() => { });
}

async function deleteTransactionFromDb(txId) {
  if (!state.auth?.token || !txId) return;
  await fetch(`/api/transactions/${encodeURIComponent(txId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  }).catch(() => { });
}

async function shareSplitToDb(shares) {
  if (!state.auth?.token || !Array.isArray(shares) || shares.length === 0) {
    return { ok: true, sharedCount: 0, missingUsers: [] };
  }
  const res = await fetch('/api/transactions/share', {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ shares }),
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'Gagal mengirim split bill' }));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || 'Gagal mengirim split bill');
  }
  return data;
}

async function acceptOutstandingTx(txId) {
  const tx = state.transactions.find((t) => t.id === txId && t.status === 'outstanding');
  if (!tx) return;

  try {
    if (state.auth?.token) {
      const res = await fetch('/api/transactions/accept', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ txId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal menerima outstanding');
      }
    }

    tx.status = 'expense';
    tx.synced = false;
    saveTransactions();
    renderAll();

    if (isPremiumUser() && state.settings.autoSync && state.settings.sheetUrl.trim()) {
      showLoader({
        mode: 'sync',
        title: 'Memindahkan ke Expense & Sheet...',
        desc: `Menyinkronkan ${tx.merchant} ke Google Sheet Anda.`,
      });
      const ok = await syncSingleTransaction(tx);
      hideLoader();
      renderAll();
      showToast(ok ? 'Berhasil diaccept ke Expense & Google Sheet!' : 'Berhasil diaccept ke Expense (sinkron Sheet tertunda).', ok ? 'success' : 'info');
    } else {
      showToast('Berhasil diaccept & dipindahkan ke Expense!', 'success');
    }
  } catch (err) {
    hideLoader();
    showToast(err.message || 'Gagal menerima transaksi outstanding.', 'error');
  }
}

async function rejectOutstandingTx(txId) {
  if (!confirm('Tolak dan hapus tagihan outstanding ini?')) return;
  state.transactions = state.transactions.filter((t) => t.id !== txId);
  saveTransactions();
  renderAll();
  await deleteTransactionFromDb(txId);
  showToast('Tagihan outstanding ditolak.', 'info');
}

async function toggleReimburseStatus(txId) {
  const tx = state.transactions.find((t) => t.id === txId);
  if (!tx) return;
  tx.reimburse = true;
  tx.reimburseStatus = tx.reimburseStatus === 'claimed' ? 'pending' : 'claimed';
  saveTransactions();
  renderAll();
  await upsertTransactionToDb(tx);
  showToast(
    tx.reimburseStatus === 'claimed'
      ? 'Ditandai Sudah Diklaim & otomatis dikeluarkan dari Expenses.'
      : 'Ditandai Belum Diklaim & kembali ke daftar Expenses.',
    'success'
  );
}

async function importFromGoogleSheet({ targetUrl = '', silentIfEmpty = false, validateBeforeSave = false } = {}) {
  const url = (targetUrl || $('setting-sheet-url')?.value || state.settings.sheetUrl || '').trim();
  if (!isValidSheetUrl(url)) {
    showToast('Masukkan link Google Sheet yang valid terlebih dahulu.', 'error');
    return false;
  }
  if (!validateBeforeSave) {
    state.settings.sheetUrl = url;
    saveSettings();
  }

  showLoader({
    mode: 'sync',
    title: validateBeforeSave ? 'Memeriksa Format Google Sheet...' : 'Menarik Data dari Google Sheet...',
    desc: validateBeforeSave
      ? 'Memastikan Google Sheet masih kosong atau sesuai format header.'
      : 'Memeriksa & mengambil riwayat data dari Google Sheet Anda.',
  });
  try {
    let data;
    if (isGoogleSpreadsheetUrl(url)) {
      const res = await fetch('/api/sheets', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ action: 'import', sheetUrl: url }),
      });
      data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
    } else {
      const res = await fetch(url, { method: 'GET' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
      if (data.ok === false) throw new Error(data.error || 'Gagal membaca Sheet');
    }

    if (validateBeforeSave) {
      await saveSheetUrlToDb(url);
      state.settings.autoSync = true;
      saveSettings();
    }

    const incoming = Array.isArray(data.rows) ? data.rows : [];
    const grouped = new Map();

    incoming.forEach((r) => {
      const id = String(r.id || '').trim() || `gs_${r.date}_${r.merchant}_${r.total}`;
      const rowPrice = Math.max(0, Math.round(Number(r.total) || 0));
      const itemLabel = String(r.itemsText || '').trim();
      const parsedItems = itemLabel.includes(';')
        ? parseItemsTextToArray(itemLabel)
        : (() => {
          const m = itemLabel.match(/^(.*?)\s*\(x(\d+)\)$/i);
          if (m) return [{ name: m[1].trim(), qty: Math.max(1, Number(m[2]) || 1), price: rowPrice }];
          return itemLabel ? [{ name: itemLabel, qty: 1, price: rowPrice }] : [];
        })();

      if (!grouped.has(id)) {
        grouped.set(id, {
          id,
          date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : getTodayDate(),
          merchant: String(r.merchant || 'Struk'),
          category: CATEGORIES[r.category] ? r.category : 'Daily Needs',
          items: [...parsedItems],
          total: rowPrice,
          paymentMethod: r.paymentMethod || 'QRIS',
          notes: r.notes || '',
          thumb: '',
          synced: true,
          createdAt: Date.now(),
        });
      } else {
        const entry = grouped.get(id);
        entry.items.push(...parsedItems);
        entry.total += rowPrice;
      }
    });

    // Mirroring 1:1 dengan isi Google Sheet + simpan ID yang belum ada ke tabel transactions DB
    const existingThumbs = new Map(state.transactions.map((t) => [t.id, t.thumb || '']));
    const unsyncedLocal = state.transactions.filter((t) => !t.synced && !grouped.has(t.id));
    const mirroredFromSheet = Array.from(grouped.values()).map((tx) => ({
      ...tx,
      thumb: existingThumbs.get(tx.id) || '',
    }));

    let dbInserted = 0;
    if (mirroredFromSheet.length > 0 && state.auth?.token) {
      const dbRes = await syncTransactionsToDb(mirroredFromSheet);
      dbInserted = dbRes.inserted || 0;
    }

    state.transactions = [...unsyncedLocal, ...mirroredFromSheet];
    const added = mirroredFromSheet.length;

    saveTransactions();
    renderAll();
    if (added > 0) {
      showToast(
        dbInserted > 0
          ? `Sync berhasil: ${added} struk (${dbInserted} baru disimpan ke database)!`
          : `Sync berhasil: ${added} struk (data sudah sinkron dengan database).`,
        'success'
      );
    } else if (silentIfEmpty) {
      showToast('Google Sheet terhubung! Siap foto struk.', 'success');
    } else {
      showToast('Google Sheet masih kosong.', 'info');
    }
    return true;
  } catch (err) {
    if (validateBeforeSave) {
      return err.message || 'Gagal memeriksa Google Sheet.';
    }
    showToast(`Gagal import: ${err.message}`, 'error');
    return false;
  } finally {
    hideLoader();
  }
}

function getPremiumInfo(user = state.auth?.user) {
  if (!user) {
    return { isPremium: false, isLifetime: false, isExpired: false, isExpiringSoon: false, daysRemaining: 0, until: null };
  }
  const until = user.is_premium_until ? String(user.is_premium_until).slice(0, 10) : null;
  if (!until) {
    return { isPremium: false, isLifetime: false, isExpired: false, isExpiringSoon: false, daysRemaining: 0, until: null };
  }
  if (until === '9999-01-01') {
    return { isPremium: true, isLifetime: true, isExpired: false, isExpiringSoon: false, daysRemaining: null, until };
  }
  const today = getTodayDate();
  const diffDays = Math.floor((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (diffDays < 0) {
    return { isPremium: false, isLifetime: false, isExpired: true, isExpiringSoon: false, daysRemaining: 0, until };
  }
  return {
    isPremium: true,
    isLifetime: false,
    isExpired: false,
    isExpiringSoon: diffDays <= 7,
    daysRemaining: diffDays,
    until,
  };
}

function isPremiumUser() {
  return getPremiumInfo().isPremium;
}

function loadAuthSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.AUTH);
    if (!raw) return { user: null, token: '' };
    const parsed = JSON.parse(raw);
    return parsed?.token && parsed?.user ? parsed : { user: null, token: '' };
  } catch {
    return { user: null, token: '' };
  }
}

function saveAuthSession(authData) {
  state.auth = authData;
  if (authData?.token && authData?.user) {
    localStorage.setItem(STORAGE_KEYS.AUTH, JSON.stringify(authData));
  } else {
    localStorage.removeItem(STORAGE_KEYS.AUTH);
  }
}

function logoutUser() {
  if (isLoggingOut) return;
  isLoggingOut = true;

  const signingOutText = I18N[getSavedLang()]?.signingOut || 'Sedang keluar…';
  const logoutBtn = $('btn-logout');
  if (logoutBtn) {
    logoutBtn.disabled = true;
    logoutBtn.setAttribute('aria-busy', 'true');
    logoutBtn.innerHTML = `<span class="mini-spinner" style="width:15px;height:15px;border-width:2px;border-top-color:currentColor;display:inline-block;margin-right:8px;vertical-align:middle;" aria-hidden="true"></span><span>${escapeHtml(signingOutText)}</span>`;
  }
  showLoginLoading(signingOutText);

  saveAuthSession({ user: null, token: '' });
  saveSheetSession('');
  try {
    localStorage.removeItem('catatstruk_transactions_v1');
    localStorage.removeItem('catatstruk_groups_v1');
    sessionStorage.removeItem('catatstruk_unlocked_path');
    sessionStorage.removeItem('catatstruk_demo_mode');
    localStorage.removeItem('catatstruk_last_activity_v1');
    sessionStorage.removeItem('catatstruk_freq_toasted');
  } catch { }
  state.transactions = [];
  state.friends = [];
  state.incomingRequests = [];
  state.outgoingRequests = [];
  state.groups = [];
  itineraryPlans = [];

  const redirectToLogin = () => window.location.replace('/login');
  if (typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(() => setTimeout(redirectToLogin, 120));
  } else {
    setTimeout(redirectToLogin, 120);
  }
}

// Rendering
function renderStatusPills() {
  const user = state.auth?.user;
  const premium = isPremiumUser();
  const hasSheet = premium && isValidSheetUrl(state.settings.sheetUrl);

  // Sembunyikan pill-sheet & toggle nav-sync vs nav-link-sheet sesuai status koneksi sheet
  const pillSheet = $('pill-sheet');
  const navSync = $('nav-sync');
  const navLinkSheet = $('nav-link-sheet');
  if (pillSheet) {
    pillSheet.classList.toggle('nav-sync-hidden', !hasSheet);
    pillSheet.setAttribute('aria-hidden', hasSheet ? 'false' : 'true');
  }
  if (navSync) {
    navSync.classList.toggle('hidden', !hasSheet);
    navSync.classList.remove('nav-sync-hidden');
    navSync.setAttribute('aria-hidden', hasSheet ? 'false' : 'true');
  }
  if (navLinkSheet) {
    navLinkSheet.classList.toggle('hidden', hasSheet);
    navLinkSheet.setAttribute('aria-hidden', hasSheet ? 'true' : 'false');
  }

  if (!user) {
    if (pillSheet) {
      pillSheet.classList.remove('connected');
      $('pill-sheet-text').textContent = 'Signed Out';
      pillSheet.title = 'Signed Out';
    }
  } else if (!premium) {
    if (pillSheet) {
      pillSheet.classList.remove('connected');
      $('pill-sheet-text').textContent = `${user.username} (Free)`;
      pillSheet.title = `${user.username} (Free Mode)`;
    }
  } else {
    if (pillSheet) {
      pillSheet.classList.toggle('connected', hasSheet);
      const label = hasSheet ? 'Google Sheet: Connected' : 'Google Sheet: Not Linked';
      $('pill-sheet-text').textContent = label;
      pillSheet.title = label;
    }
  }

  renderPremiumBanner();

  const canOpenDirect = hasSheet && isGoogleSpreadsheetUrl(state.settings.sheetUrl);
  const openBtn = $('btn-open-sheet');
  const openSettingsBtn = $('btn-open-sheet-settings');
  if (openBtn) {
    openBtn.classList.toggle('hidden', !canOpenDirect);
    if (canOpenDirect) openBtn.href = state.settings.sheetUrl.trim();
  }
  if (openSettingsBtn) {
    openSettingsBtn.classList.toggle('hidden', !canOpenDirect);
    if (canOpenDirect) openSettingsBtn.href = state.settings.sheetUrl.trim();
  }
}

function renderPremiumBanner() {
  const banner = $('premium-warning-banner');
  const textEl = $('premium-warning-text');
  if (!banner || !textEl) return;

  const user = state.auth?.user;
  if (!user) {
    banner.classList.add('hidden');
    return;
  }

  const info = getPremiumInfo(user);
  banner.classList.remove('expired');
  if (info.isExpiringSoon) {
    const dayText = info.daysRemaining === 0 ? 'hari ini' : `${info.daysRemaining} hari lagi`;
    textEl.textContent = `⚠️ Masa Premium Anda berakhir ${dayText} (${formatDateID(info.until)}). Segera perpanjang agar sinkronisasi Google Sheet tetap aktif.`;
    banner.classList.remove('hidden');
  } else if (info.isExpired) {
    textEl.textContent = `Masa Premium Anda telah berakhir pada ${formatDateID(info.until)}. Akun kini berstatus Reguler (Mode Demo).`;
    banner.classList.add('expired');
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
}

let hasUserSelectedPeriod = false;

function formatPeriodLabel(period) {
  if (!period) return '';
  if (/^\d{4}$/.test(period)) {
    return `Tahun ${period}`;
  }
  return formatMonthLabel(period);
}

function openPeriodPicker() {
  const body = $('period-picker-body');
  if (!body) return;

  // Build grouped list of periods
  const transactions = state.transactions || [];
  const periodSet = new Set();
  transactions.forEach((t) => {
    if (t.date) {
      const d = new Date(t.date);
      if (!isNaN(d)) {
        periodSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      }
    }
  });

  // Also add current month and all 12 months for current & previous year
  const now = new Date();
  const curYear = now.getFullYear();
  periodSet.add(`${curYear}-${String(now.getMonth() + 1).padStart(2, '0')}`);

  // Build year set (include current year, previous year, and any transaction years)
  const yearSet = new Set([String(curYear - 1), String(curYear)]);
  periodSet.forEach((p) => yearSet.add(p.slice(0, 4)));

  // Ensure every year in yearSet has all 12 months (01..12) so previous months like November are always selectable
  yearSet.forEach((yr) => {
    for (let m = 1; m <= 12; m++) {
      periodSet.add(`${yr}-${String(m).padStart(2, '0')}`);
    }
  });

  const MONTHS_EN = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  // Sort years ascending (smallest on the left)
  const sortedPeriods = Array.from(periodSet).sort((a, b) => a.localeCompare(b));
  const sortedYears = Array.from(yearSet).sort((a, b) => Number(a) - Number(b));

  const currentList = getSelectedPeriodsList();
  let pendingPeriods = new Set(currentList);
  let showEmptyWarn = false;
  const lastSelected = currentList[currentList.length - 1] || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let activeYear = lastSelected.slice(0, 4);
  if (!sortedYears.includes(activeYear)) {
    activeYear = sortedYears[sortedYears.length - 1] || String(now.getFullYear());
  }

  function applyPeriodSelection(periodsArr) {
    const clean = Array.from(new Set((periodsArr || []).filter((p) => /^\d{4}-\d{2}$/.test(p)))).sort();
    if (clean.length === 0) return;
    hasUserSelectedPeriod = true;
    state.selectedPeriods = clean;

    const yearsInSel = new Set(clean.map((p) => p.slice(0, 4)));
    const singleYearAllMonths = yearsInSel.size === 1 && clean.length === 12;
    const summaryPeriod = singleYearAllMonths ? Array.from(yearsInSel)[0] : clean[clean.length - 1];
    state.selectedPeriod = summaryPeriod;
    state.selectedMonth = summaryPeriod;
    state.txPage = 1;

    const sel = $('period-filter');
    if (sel) {
      const opt = Array.from(sel.options).find((o) => o.value === summaryPeriod);
      if (opt) sel.value = summaryPeriod;
    }

    updatePeriodBtnLabel();
    closeModal('modal-period-picker');
    renderAll();
  }

  function renderPickerContent() {
    const lang = getSavedLang();
    const pickerI18n = {
      en: {
        title: 'Select Period',
        year: 'Year',
        qm: 'Quarter & Month',
        selectAll: 'Select All',
        clearAll: 'Clear All',
        apply: 'Apply',
        emptyWarn: 'Please select at least 1 month first.',
        months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
      },
      id: {
        title: 'Pilih Periode',
        year: 'Tahun',
        qm: 'Kuartal & Bulan',
        selectAll: 'Pilih Semua',
        clearAll: 'Hapus Semua',
        apply: 'Terapkan',
        emptyWarn: 'Pilih minimal 1 bulan terlebih dahulu.',
        months: ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
      },
      ja: {
        title: '期間を選択',
        year: '年',
        qm: '四半期・月',
        selectAll: 'すべて選択',
        clearAll: 'すべて解除',
        apply: '適用',
        months: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
      },
      es: {
        title: 'Seleccionar Período',
        year: 'Año',
        qm: 'Trimestre y Mes',
        selectAll: 'Seleccionar todo',
        clearAll: 'Limpiar todo',
        apply: 'Aplicar',
        months: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
      },
      ko: {
        title: '기간 선택',
        year: '연도',
        qm: '분기 및 월',
        selectAll: '모두 선택',
        clearAll: '모두 해제',
        apply: '적용',
        months: ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'],
      },
      zh: {
        title: '选择时间段',
        year: '年份',
        qm: '季度与月份',
        selectAll: '全选',
        clearAll: '清空',
        apply: '应用',
        months: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
      },
    };
    const pTxt = pickerI18n[lang] || pickerI18n.en;
    const titleEl = $('period-picker-title');
    if (titleEl) titleEl.textContent = pTxt.title;

    const monthsForYear = sortedPeriods.filter((p) => p.startsWith(`${activeYear}-`));
    const selCount = pendingPeriods.size;
    const submitLabel = selCount > 0 ? `${pTxt.apply} (${selCount})` : pTxt.apply;

    let html = '';

    // 1. Year section (smallest on the left)
    html += `<div class="picker-section-label">${pTxt.year}</div>`;
    html += '<div class="picker-chips">';
    sortedYears.forEach((yr) => {
      const val = String(yr);
      const isActive = activeYear === val;
      html += `<button type="button" class="picker-chip picker-chip-year${isActive ? ' active' : ''}" data-year="${val}">${yr}</button>`;
    });
    html += '</div>';

    // 2. Quarter above each 3-month row
    const QUARTERS = [
      { key: 'Q1', months: ['01', '02', '03'] },
      { key: 'Q2', months: ['04', '05', '06'] },
      { key: 'Q3', months: ['07', '08', '09'] },
      { key: 'Q4', months: ['10', '11', '12'] },
    ];
    html += `<div class="picker-section-head" style="margin-top:16px">
      <div class="picker-section-label" style="margin-bottom:0">${pTxt.qm}</div>
      <div class="picker-quick-actions">
        <button type="button" id="btn-period-select-all" class="link-btn">${pTxt.selectAll}</button>
        <button type="button" id="btn-period-clear-all" class="link-btn">${pTxt.clearAll}</button>
      </div>
    </div>`;
    html += '<div class="picker-quarter-rows">';
    QUARTERS.forEach((q) => {
      const qPeriods = q.months.map((m) => `${activeYear}-${m}`);
      const isQActive = qPeriods.every((qp) => pendingPeriods.has(qp));
      html += '<div class="picker-quarter-group">';
      html += `<button type="button" class="picker-chip picker-chip-quarter${isQActive ? ' active' : ''}" data-quarter="${q.key}">${q.key}</button>`;
      html += '<div class="picker-months-grid">';
      qPeriods.forEach((p) => {
        const mo = p.split('-')[1];
        const label = pTxt.months[parseInt(mo, 10) - 1] || mo;
        const isActive = pendingPeriods.has(p);
        html += `<button type="button" class="picker-chip picker-chip-month${isActive ? ' active' : ''}" data-period="${p}">${label}</button>`;
      });
      html += '</div></div>';
    });
    html += '</div>';

    const warnText = pTxt.emptyWarn || 'Pilih minimal 1 bulan terlebih dahulu.';
    html += `<div class="picker-footer">
      ${showEmptyWarn && selCount === 0 ? `<p class="form-error" style="margin:0 0 8px;text-align:center;">${escapeHtml(warnText)}</p>` : ''}
      <button type="button" id="btn-period-submit" class="btn btn-primary btn-full">${submitLabel}</button>
    </div>`;

    body.innerHTML = html;

    body.querySelectorAll('.picker-chip[data-year]').forEach((yrBtn) => {
      yrBtn.addEventListener('click', () => {
        if (yrBtn.dataset.year !== activeYear) {
          activeYear = yrBtn.dataset.year;
          pendingPeriods.clear();
          showEmptyWarn = false;
          renderPickerContent();
        }
      });
    });

    body.querySelectorAll('.picker-chip[data-quarter]').forEach((qBtn) => {
      qBtn.addEventListener('click', () => {
        const qDef = QUARTERS.find((q) => q.key === qBtn.dataset.quarter);
        if (!qDef) return;
        const qPeriods = qDef.months.map((m) => `${activeYear}-${m}`);
        const isOnlyThisQuarter = pendingPeriods.size === 3 && qPeriods.every((qp) => pendingPeriods.has(qp));
        pendingPeriods.clear();
        if (!isOnlyThisQuarter) {
          qPeriods.forEach((qp) => pendingPeriods.add(qp));
        }
        showEmptyWarn = false;
        renderPickerContent();
      });
    });

    body.querySelectorAll('.picker-chip[data-period]').forEach((moBtn) => {
      moBtn.addEventListener('click', () => {
        const p = moBtn.dataset.period;
        if (pendingPeriods.has(p)) {
          pendingPeriods.delete(p);
        } else {
          pendingPeriods.add(p);
        }
        showEmptyWarn = false;
        renderPickerContent();
      });
    });

    $('btn-period-select-all')?.addEventListener('click', () => {
      pendingPeriods.clear();
      monthsForYear.forEach((p) => pendingPeriods.add(p));
      showEmptyWarn = false;
      renderPickerContent();
    });

    $('btn-period-clear-all')?.addEventListener('click', () => {
      pendingPeriods.clear();
      showEmptyWarn = false;
      renderPickerContent();
    });

    $('btn-period-submit')?.addEventListener('click', () => {
      if (pendingPeriods.size === 0) {
        showEmptyWarn = true;
        showToast(warnText, 'error');
        renderPickerContent();
        return;
      }
      applyPeriodSelection(Array.from(pendingPeriods));
    });
  }

  renderPickerContent();
  openModal('modal-period-picker');
}

function getSelectedPeriodsList() {
  if (Array.isArray(state.selectedPeriods) && state.selectedPeriods.length > 0) {
    return state.selectedPeriods;
  }
  const p = state.selectedPeriod || state.selectedMonth || getCurrentMonth();
  if (/^\d{4}$/.test(p)) {
    return Array.from({ length: 12 }, (_, i) => `${p}-${String(i + 1).padStart(2, '0')}`);
  }
  return [p];
}

function updatePeriodBtnLabel() {
  const labelEl = $('period-picker-label');
  if (!labelEl) return;
  const lang = getSavedLang();
  const dict = I18N[lang] || I18N.id;
  const MONTHS = lang === 'ja' || lang === 'zh'
    ? ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月']
    : lang === 'ko'
      ? ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월']
      : lang === 'es'
        ? ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
        : lang === 'en'
          ? ['January','February','March','April','May','June','July','August','September','October','November','December']
          : ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const periods = getSelectedPeriodsList();
  if (periods.length === 0) { labelEl.textContent = dict.thisMonth; return; }
  const years = new Set(periods.map((x) => x.slice(0, 4)));
  if (years.size === 1 && periods.length === 12) {
    const yr = Array.from(years)[0];
    labelEl.textContent = lang === 'ja' ? `${yr}年（年間）` : lang === 'zh' ? `${yr}年（全年）` : lang === 'ko' ? `${yr}년 (연간)` : lang === 'es' ? `${yr} (Anual)` : lang === 'en' ? `${yr} (All Year)` : `${yr} (Setahun)`;
    return;
  }
  if (periods.length === 1) {
    const [yr, mo] = periods[0].split('-');
    const mLabel = MONTHS[parseInt(mo, 10) - 1] || mo;
    labelEl.textContent = lang === 'ja' || lang === 'zh' ? `${yr}年${mLabel}` : lang === 'ko' ? `${yr}년 ${mLabel}` : `${mLabel} ${yr}`;
    return;
  }
  if (years.size === 1 && periods.length === 3) {
    const yr = Array.from(years)[0];
    const mos = periods.map((x) => x.slice(5, 7)).join(',');
    const qMap = { '01,02,03': 'Q1', '04,05,06': 'Q2', '07,08,09': 'Q3', '10,11,12': 'Q4' };
    if (qMap[mos]) {
      labelEl.textContent = `${qMap[mos]} ${yr}`;
      return;
    }
  }
  if (periods.length <= 2) {
    labelEl.textContent = periods
      .map((x) => {
        const [yr, mo] = x.split('-');
        const mLabel = (MONTHS[parseInt(mo, 10) - 1] || mo).slice(0, 3);
        return `${mLabel} ${yr.slice(2)}`;
      })
      .join(', ');
    return;
  }
  labelEl.textContent = lang === 'id'
    ? `${periods.length} Bulan`
    : lang === 'ja' || lang === 'zh'
      ? `${periods.length}个月`
      : lang === 'ko'
        ? `${periods.length}개월`
        : lang === 'es'
          ? `${periods.length} Meses`
          : `${periods.length} Months`;
}

function populatePeriodFilter() {
  const select = $('period-filter') || $('month-filter');
  if (!select) return;

  const currentM = getCurrentMonth();
  const currentY = currentM.slice(0, 4);
  const prevY = String(Number(currentY) - 1);

  const monthsSet = new Set([currentM]);
  const yearsSet = new Set([currentY, prevY]);
  const periodsWithData = new Set();

  state.transactions.forEach((t) => {
    if (t.date && t.date.length >= 7) {
      const ym = t.date.slice(0, 7);
      const y = t.date.slice(0, 4);
      monthsSet.add(ym);
      yearsSet.add(y);
      periodsWithData.add(ym);
      periodsWithData.add(y);
    }
  });

  // Always include all 12 months for each year so past months (e.g. November) remain selectable
  yearsSet.forEach((y) => {
    for (let m = 1; m <= 12; m++) {
      monthsSet.add(`${y}-${String(m).padStart(2, '0')}`);
    }
  });

  const sortedMonths = Array.from(monthsSet).sort().reverse();
  const sortedYears = Array.from(yearsSet).sort().reverse();

  let html = '<optgroup label="Per Bulan">';
  sortedMonths.forEach((m) => {
    html += `<option value="${m}">${formatMonthLabel(m)}</option>`;
  });
  html += '</optgroup><optgroup label="Per Tahun">';
  sortedYears.forEach((y) => {
    html += `<option value="${y}">Tahun ${y}</option>`;
  });
  html += '</optgroup>';

  select.innerHTML = html;

  if (!state.selectedPeriod) {
    state.selectedPeriod = state.selectedMonth || currentM;
  }

  const allValidPeriods = [...sortedMonths, ...sortedYears];

  // Default ke bulan terdekat sekarang yang memiliki data bila user belum manual memilih
  if (!hasUserSelectedPeriod && periodsWithData.size > 0) {
    const dataMonths = Array.from(monthsSet).filter((m) => periodsWithData.has(m)).sort().reverse();
    if (periodsWithData.has(currentM)) {
      state.selectedPeriod = currentM;
    } else if (dataMonths.length > 0) {
      const closestPastOrPresent = dataMonths.find((m) => m <= currentM);
      state.selectedPeriod = closestPastOrPresent || dataMonths[0];
    }
  } else if (!allValidPeriods.includes(state.selectedPeriod)) {
    state.selectedPeriod = sortedMonths[0] || currentM;
  }

  select.value = state.selectedPeriod;
  state.selectedMonth = state.selectedPeriod;
  if (!hasUserSelectedPeriod || !Array.isArray(state.selectedPeriods) || state.selectedPeriods.length === 0) {
    state.selectedPeriods = /^\d{4}$/.test(state.selectedPeriod)
      ? Array.from({ length: 12 }, (_, i) => `${state.selectedPeriod}-${String(i + 1).padStart(2, '0')}`)
      : [state.selectedPeriod];
  }
  updatePeriodBtnLabel();
}

function getMonthExpenseTransactions() {
  const periods = getSelectedPeriodsList();
  return state.transactions.filter(
    (t) =>
      t.status !== 'outstanding' &&
      !(t.reimburse && t.reimburseStatus === 'claimed') &&
      periods.includes((t.date || '').slice(0, 7))
  );
}

function getMonthTransactions() {
  if (state.activeTab === 'outstanding') {
    return state.transactions.filter((t) => t.status === 'outstanding');
  }
  if (state.activeTab === 'reimburse') {
    return state.transactions.filter((t) => t.status !== 'outstanding' && Boolean(t.reimburse));
  }
  return getMonthExpenseTransactions();
}

function renderTabs() {
  const isOut = state.activeTab === 'outstanding';
  const isReimb = state.activeTab === 'reimburse';
  const isExp = !isOut && !isReimb;
  $('tab-expense')?.classList.toggle('active', isExp);
  $('tab-expense')?.setAttribute('aria-selected', String(isExp));
  $('tab-reimburse')?.classList.toggle('active', isReimb);
  $('tab-reimburse')?.setAttribute('aria-selected', String(isReimb));
  $('tab-outstanding')?.classList.toggle('active', isOut);
  $('tab-outstanding')?.setAttribute('aria-selected', String(isOut));

  const outCount = state.transactions.filter((t) => t.status === 'outstanding').length;
  const badge = $('outstanding-badge');
  if (badge) {
    badge.textContent = String(outCount);
    badge.classList.toggle('hidden', outCount === 0);
  }

  const reimbTxs = state.transactions.filter((t) => t.status !== 'outstanding' && Boolean(t.reimburse));
  const pendingReimb = reimbTxs.filter((t) => t.reimburseStatus !== 'claimed');
  const claimedReimb = reimbTxs.filter((t) => t.reimburseStatus === 'claimed');
  const reimbBadge = $('reimburse-badge');
  if (reimbBadge) {
    reimbBadge.textContent = String(pendingReimb.length);
    reimbBadge.classList.toggle('hidden', pendingReimb.length === 0);
  }

  const summaryBar = $('reimburse-summary-bar');
  if (summaryBar) {
    summaryBar.classList.toggle('hidden', !isReimb);
    if (isReimb) {
      const pendingSum = pendingReimb.reduce((s, t) => s + (Number(t.total) || 0), 0);
      const claimedSum = claimedReimb.reduce((s, t) => s + (Number(t.total) || 0), 0);
      if ($('reimburse-pending-total')) $('reimburse-pending-total').textContent = formatRupiah(pendingSum);
      if ($('reimburse-claimed-total')) $('reimburse-claimed-total').textContent = formatRupiah(claimedSum);
    }
  }
}

function getSelectedPeriodMeta() {
  const periods = getSelectedPeriodsList();
  const currentPeriod = state.selectedPeriod || state.selectedMonth || '';
  const years = new Set(periods.map((x) => x.slice(0, 4)));
  const isYearly = (years.size === 1 && periods.length === 12) || /^\d{4}$/.test(currentPeriod);
  const yearLabel = years.size === 1 ? Array.from(years)[0] : currentPeriod.slice(0, 4);

  let isQuarter = false;
  let quarterLabel = '';
  if (!isYearly && years.size === 1 && periods.length === 3) {
    const mos = periods.map((x) => x.slice(5, 7)).join(',');
    const qMap = { '01,02,03': 'Q1', '04,05,06': 'Q2', '07,08,09': 'Q3', '10,11,12': 'Q4' };
    if (qMap[mos]) {
      isQuarter = true;
      quarterLabel = `${qMap[mos]} ${yearLabel}`;
    }
  }

  const monthCount = isYearly ? 12 : (isQuarter ? 3 : Math.max(1, periods.length));
  const isCustomMulti = !isYearly && !isQuarter && monthCount > 1;
  return { periods, currentPeriod, isYearly, yearLabel, isQuarter, quarterLabel, isCustomMulti, monthCount };
}

let lastBudgetToastKey = '';

function computeAndStoreBudgetStreak(monthlyBudget, targetYear) {
  const yr = String(targetYear || getCurrentMonth().slice(0, 4));
  if (!(monthlyBudget > 0)) {
    return { year: yr, badges: 0, consecutiveUnder: 0, monthsNeeded: 3, deltaBadges: 0 };
  }
  const monthTotalsByYear = new Map();
  (state.transactions || []).forEach((t) => {
    if (t.status === 'outstanding' || !t.date || t.date.length < 7) return;
    const ym = t.date.slice(0, 7);
    const y = ym.slice(0, 4);
    if (!monthTotalsByYear.has(y)) monthTotalsByYear.set(y, new Map());
    const yMap = monthTotalsByYear.get(y);
    yMap.set(ym, (yMap.get(ym) || 0) + Math.max(0, Number(t.total) || 0));
  });

  const byYear = {};
  monthTotalsByYear.forEach((yMap, y) => {
    let badges = 0;
    let consecutiveUnder = 0;
    Array.from(yMap.keys()).sort().forEach((ym) => {
      const spent = yMap.get(ym) || 0;
      if (spent <= monthlyBudget) {
        consecutiveUnder += 1;
        if (consecutiveUnder >= 3) {
          badges = Math.min(4, badges + 1);
          consecutiveUnder = 0;
        }
      } else {
        consecutiveUnder = 0;
        badges = Math.max(0, badges - 1);
      }
    });
    const monthsNeeded = badges >= 4 ? 0 : Math.max(1, 3 - consecutiveUnder);
    byYear[y] = { badges, consecutiveUnder, monthsNeeded };
  });

  const cur = byYear[yr] || { badges: 0, consecutiveUnder: 0, monthsNeeded: 3 };
  const prevStored = state.settings.budgetStreak;
  const prevYearBadges = Number(prevStored?.byYear?.[yr]?.badges ?? prevStored?.badges) || 0;
  const deltaBadges = prevStored && prevStored.activeYear === yr ? cur.badges - prevYearBadges : 0;

  if (
    !prevStored ||
    prevStored.activeYear !== yr ||
    prevStored.badges !== cur.badges ||
    prevStored.monthsNeeded !== cur.monthsNeeded ||
    prevStored.monthlyBudget !== monthlyBudget
  ) {
    state.settings.budgetStreak = {
      activeYear: yr,
      badges: cur.badges,
      consecutiveUnder: cur.consecutiveUnder,
      monthsNeeded: cur.monthsNeeded,
      byYear,
      monthlyBudget,
      updatedAt: new Date().toISOString(),
    };
    saveSettings();
  }
  return { year: yr, ...cur, deltaBadges };
}

function renderSummary(monthTxs) {
  const total = monthTxs.reduce((sum, t) => sum + (Number(t.total) || 0), 0);
  const count = monthTxs.length;
  const avg = count ? Math.round(total / count) : 0;
  const syncedCount = monthTxs.filter((t) => t.synced).length;

  const lang = getSavedLang();
  const dict = I18N[lang] || I18N.id;
  const periodMeta = getSelectedPeriodMeta();
  const { currentPeriod, isYearly, yearLabel, isQuarter, quarterLabel, isCustomMulti, monthCount } = periodMeta;
  const isMultiMonth = monthCount > 1;
  const displayAmount = isMultiMonth ? Math.round(total / monthCount) : total;

  const labelEl = $('summary-period-label');
  if (labelEl) {
    if (isMultiMonth) {
      const scopeSuffix = isYearly
        ? (yearLabel || currentPeriod)
        : isQuarter
          ? quarterLabel
          : (lang === 'ja' || lang === 'zh' ? `${monthCount}个月` : lang === 'ko' ? `${monthCount}개월` : lang === 'es' ? `${monthCount} Meses` : lang === 'en' ? `${monthCount} Months` : `${monthCount} Bulan`);
      labelEl.textContent = lang === 'ja'
        ? `月平均支出 (${scopeSuffix})`
        : lang === 'zh'
          ? `月均支出 (${scopeSuffix})`
          : lang === 'ko'
            ? `월평균 지출 (${scopeSuffix})`
            : lang === 'es'
              ? `Promedio Mensual (${scopeSuffix})`
              : lang === 'en'
                ? `Avg. Monthly Expenses (${scopeSuffix})`
                : `Rata-rata Pengeluaran / Bulan (${scopeSuffix})`;
    } else {
      labelEl.textContent = dict.monthlyExpenses;
    }
  }

  const totalMonthEl = $('total-month');
  if (totalMonthEl) {
    totalMonthEl.textContent = formatRupiah(displayAmount);
    totalMonthEl.title = isMultiMonth ? `Total ${monthCount} bulan: ${formatRupiah(total)}` : '';
  }
  const totalSubEl = $('summary-total-sub');
  if (totalSubEl) {
    if (isMultiMonth) {
      const totalLabel = isYearly
        ? (lang === 'en' ? `Total (${yearLabel || currentPeriod})` : `Total Setahun (${yearLabel || currentPeriod})`)
        : isQuarter
          ? (lang === 'en' ? `Total (${quarterLabel})` : `Total Quarter (${quarterLabel})`)
          : (lang === 'en' ? `Total (${monthCount} Months)` : `Total (${monthCount} Bulan)`);
      totalSubEl.textContent = `${totalLabel}: ${formatRupiah(total)}`;
      totalSubEl.classList.remove('hidden');
    } else {
      totalSubEl.textContent = '';
      totalSubEl.classList.add('hidden');
    }
  }
  $('stat-count').textContent = String(count);
  $('stat-avg').textContent = formatRupiah(avg);
  $('stat-synced').textContent = `${syncedCount} / ${count}`;

  // Trend vs previous month / quarter / year
  const trendBadge = $('summary-trend-badge');
  const trendArrowsEl = $('summary-trend-arrows');
  const trendPctEl = $('summary-trend-pct');
  if (trendBadge && trendArrowsEl && trendPctEl && currentPeriod) {
    const getQuarterKey = (ym) => {
      const y = Number(ym.slice(0, 4));
      const m = Number(ym.slice(5, 7));
      const q = Math.ceil(m / 3);
      return `${y}-Q${q}`;
    };
    const getQuarterMonths = (qKey) => {
      const [yStr, qPart] = qKey.split('-Q');
      const qNum = Number(qPart);
      const startM = (qNum - 1) * 3 + 1;
      return [0, 1, 2].map((off) => `${yStr}-${String(startM + off).padStart(2, '0')}`);
    };
    const sumByPrefixes = (prefixes) => state.transactions
      .filter((t) => t.status !== 'outstanding' && prefixes.some((p) => (t.date || '').startsWith(p)))
      .reduce((sum, t) => sum + (Number(t.total) || 0), 0);

    let prevPeriodLabel = '';
    let prevTotal = 0;
    const currentCompareVal = isCustomMulti ? displayAmount : total;

    if (isYearly) {
      const curYr = Number(yearLabel || currentPeriod);
      const prevYrStr = String(curYr - 1);
      prevPeriodLabel = prevYrStr;
      prevTotal = sumByPrefixes([prevYrStr]);
      if (prevTotal === 0 && currentCompareVal > 0) {
        const earlierYears = new Set();
        state.transactions.forEach((t) => {
          if (t.status === 'outstanding' || !t.date) return;
          const yKey = t.date.slice(0, 4);
          if (yKey && yKey < String(curYr)) earlierYears.add(yKey);
        });
        for (const ey of Array.from(earlierYears).sort((a, b) => b.localeCompare(a))) {
          const s = sumByPrefixes([ey]);
          if (s > 0) {
            prevPeriodLabel = ey;
            prevTotal = s;
            break;
          }
        }
      }
    } else if (isQuarter) {
      const [qNumStr, yrStr] = quarterLabel.replace(/^Q/, '').split(' ');
      const qNum = Number(qNumStr);
      const yrNum = Number(yrStr);
      const prevQKey = qNum === 1 ? `${yrNum - 1}-Q4` : `${yrNum}-Q${qNum - 1}`;
      const curQKey = `${yrNum}-Q${qNum}`;
      prevPeriodLabel = prevQKey.replace('-', ' ');
      prevTotal = sumByPrefixes(getQuarterMonths(prevQKey));
      if (prevTotal === 0 && currentCompareVal > 0) {
        const earlierQuarters = new Set();
        state.transactions.forEach((t) => {
          if (t.status === 'outstanding' || !t.date || t.date.length < 7) return;
          const qk = getQuarterKey(t.date.slice(0, 7));
          if (qk < curQKey) earlierQuarters.add(qk);
        });
        for (const eq of Array.from(earlierQuarters).sort((a, b) => b.localeCompare(a))) {
          const s = sumByPrefixes(getQuarterMonths(eq));
          if (s > 0) {
            prevPeriodLabel = eq.replace('-', ' ');
            prevTotal = s;
            break;
          }
        }
      }
    } else {
      const baseMonth = (periodMeta.periods[0] || currentPeriod).slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(baseMonth)) {
        const [y, m] = baseMonth.split('-').map(Number);
        const prevYm = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
        prevPeriodLabel = prevYm;
        prevTotal = sumByPrefixes([prevYm]);
        if (prevTotal === 0 && currentCompareVal > 0) {
          const earlierMonths = new Set();
          state.transactions.forEach((t) => {
            if (t.status === 'outstanding' || !t.date) return;
            const mKey = t.date.slice(0, 7);
            if (mKey && mKey < baseMonth) earlierMonths.add(mKey);
          });
          for (const em of Array.from(earlierMonths).sort((a, b) => b.localeCompare(a))) {
            const s = sumByPrefixes([em]);
            if (s > 0) {
              prevPeriodLabel = em;
              prevTotal = s;
              break;
            }
          }
        }
      }
    }

    if (prevTotal > 0) {
      const diffPct = ((currentCompareVal - prevTotal) / prevTotal) * 100;
      const absPct = Math.abs(diffPct);
      const roundedPct = Math.round(absPct);
      const isUp = diffPct > 0;
      const isDown = diffPct < 0;

      let arrowCount = 1;
      if (absPct > 30) arrowCount = 3;
      else if (absPct >= 20) arrowCount = 2;

      const arrowChar = isUp ? '▲' : (isDown ? '▼' : '•');
      const arrowsStr = isUp || isDown ? arrowChar.repeat(arrowCount) : arrowChar;

      let colorClass = 'trend-amber';
      if (isUp) {
        colorClass = arrowCount === 3 ? 'trend-red' : (arrowCount === 2 ? 'trend-orange' : 'trend-amber');
      } else if (isDown) {
        colorClass = arrowCount === 3 ? 'trend-amber' : (arrowCount === 2 ? 'trend-orange' : 'trend-red');
      }

      trendBadge.className = `trend-badge ${colorClass}`;
      trendArrowsEl.textContent = arrowsStr;
      const sign = isUp ? '+' : (isDown ? '-' : '');
      trendPctEl.textContent = `${sign}${roundedPct}%`;
      trendBadge.title = `Dibanding ${prevPeriodLabel} (${formatRupiah(prevTotal)})`;
      trendBadge.classList.remove('hidden');
    } else {
      trendBadge.className = 'trend-badge trend-empty';
      trendArrowsEl.textContent = '';
      trendPctEl.textContent = '-';
      trendBadge.title = `Belum ada data ${isYearly ? 'tahun' : (isQuarter ? 'quarter' : 'bulan')} sebelumnya`;
      trendBadge.classList.remove('hidden');
    }
  }

  const targetYear = (yearLabel || currentPeriod || getCurrentMonth()).slice(0, 4);
  const monthlyBudget = getMonthlyBudgetForYear(targetYear);
  const budgetWrap = $('budget-wrap');
  const streakEl = $('budget-streak-badge');
  const streakInlineEl = $('budget-streak-badge-inline');
  const noticeEl = $('budget-status-notice');
  const streak = computeAndStoreBudgetStreak(monthlyBudget, targetYear);

  const streakI18n = {
    id: {
      badgeTitle: (y, b, n) => `Badge ${y}: ${b}/4 • ${n}`,
      max: 'Penuh 4/4!',
      moLeft: (m) => `${m} bln lagi`,
      overNotice: (diff, y) => `Melebihi batas anggaran +${diff} (Badge ${y} berkurang jika terputus)`,
      safeNotice: (rem, hint) => `Di bawah batas anggaran (sisa ${rem}/bln • ${hint})`,
      hintFull: (y) => `Badge ${y} penuh 4/4!`,
      hintNext: (m) => `${m} bulan lagi untuk badge berikutnya`,
      toastCut: (y, b) => `⚠️ Streak ${y} terputus! Melebihi limit bulanan, Total Badge berkurang menjadi ${b}/4.`,
      toastGain: (y, b) => `🏆 Selamat! 3 bulan berturut-turut di bawah limit (+1 Badge ${y}, Total Badge: ${b}/4).`,
      toastOver: (a, b) => `⚠️ Pengeluaran melebihi batas anggaran (${a} / ${b})`,
      toastActive: (y, b, m) => `🏆 Total Badge (${y}): ${b}/4 — ${m} bulan lagi untuk badge berikutnya`,
    },
    en: {
      badgeTitle: (y, b, n) => `Badge ${y}: ${b}/4 • ${n}`,
      max: 'Max 4/4!',
      moLeft: (m) => `${m} mo left`,
      overNotice: (diff, y) => `Over budget by +${diff} (Badge ${y} drops if broken)`,
      safeNotice: (rem, hint) => `Under budget (${rem}/mo left • ${hint})`,
      hintFull: (y) => `Badge ${y} full 4/4!`,
      hintNext: (m) => `${m} mo left for next badge`,
      toastCut: (y, b) => `⚠️ ${y} streak broken! Over monthly limit, Total Badge dropped to ${b}/4.`,
      toastGain: (y, b) => `🏆 Congrats! 3 consecutive months under limit (+1 Badge ${y}, Total: ${b}/4).`,
      toastOver: (a, b) => `⚠️ Spending exceeded monthly budget (${a} / ${b})`,
      toastActive: (y, b, m) => `🏆 Total Badge (${y}): ${b}/4 — ${m} mo left for next badge`,
    },
    ja: {
      badgeTitle: (y, b, n) => `バッジ ${y}: ${b}/4 • ${n}`,
      max: '最大 4/4!',
      moLeft: (m) => `あと${m}ヶ月`,
      overNotice: (diff, y) => `月間予算を +${diff} 超過しています（${y}年のバッジが減ります）`,
      safeNotice: (rem, hint) => `予算内です（残り ${rem}/月 • ${hint}）`,
      hintFull: (y) => `${y}年のバッジ 4/4 達成！`,
      hintNext: (m) => `次のバッジまであと${m}ヶ月`,
      toastCut: (y, b) => `⚠️ ${y}年の連続記録が途切れました！バッジが ${b}/4 に減少しました。`,
      toastGain: (y, b) => `🏆 3ヶ月連続で予算内達成！（+1 バッジ ${y}、合計 ${b}/4）`,
      toastOver: (a, b) => `⚠️ 支出が月間予算を超えました（${a} / ${b}）`,
      toastActive: (y, b, m) => `🏆 合計バッジ (${y}): ${b}/4 — 次のバッジまであと${m}ヶ月`,
    },
    es: {
      badgeTitle: (y, b, n) => `Insignias (${y}): ${b}/4 • ${n}`,
      max: '¡Máx 4/4!',
      moLeft: (m) => `faltan ${m} m.`,
      overNotice: (diff, y) => `Excede el presupuesto +${diff} (Baja la insignia ${y})`,
      safeNotice: (rem, hint) => `Bajo presupuesto (queda ${rem}/mes • ${hint})`,
      hintFull: (y) => `¡Insignias ${y} completas 4/4!`,
      hintNext: (m) => `${m} meses más para la siguiente insignia`,
      toastCut: (y, b) => `⚠️ ¡Racha ${y} rota! Total de insignias bajó a ${b}/4.`,
      toastGain: (y, b) => `🏆 ¡3 meses seguidos bajo límite! (+1 Insignia ${y}, Total: ${b}/4).`,
      toastOver: (a, b) => `⚠️ Gasto superó el presupuesto (${a} / ${b})`,
      toastActive: (y, b, m) => `🏆 Insignias (${y}): ${b}/4 — faltan ${m} meses`,
    },
    ko: {
      badgeTitle: (y, b, n) => `배지 ${y}: ${b}/4 • ${n}`,
      max: '최대 4/4!',
      moLeft: (m) => `${m}개월 남음`,
      overNotice: (diff, y) => `월 예산을 +${diff} 초과했습니다 (${y}년 배지 감소)`,
      safeNotice: (rem, hint) => `예산 내 사용 중 (잔여 ${rem}/월 • ${hint})`,
      hintFull: (y) => `${y}년 배지 4/4 달성!`,
      hintNext: (m) => `다음 배지까지 ${m}개월 남음`,
      toastCut: (y, b) => `⚠️ ${y}년 연속 달성 중단! 총 배지가 ${b}/4로 감소했습니다.`,
      toastGain: (y, b) => `🏆 3개월 연속 예산 내 달성! (+1 배지 ${y}, 총 ${b}/4)`,
      toastOver: (a, b) => `⚠️ 지출이 월 예산을 초과했습니다 (${a} / ${b})`,
      toastActive: (y, b, m) => `🏆 총 배지 (${y}): ${b}/4 — 다음 배지까지 ${m}개월`,
    },
    zh: {
      badgeTitle: (y, b, n) => `徽章 ${y}: ${b}/4 • ${n}`,
      max: '已满 4/4!',
      moLeft: (m) => `还差${m}个月`,
      overNotice: (diff, y) => `已超出月预算 +${diff}（${y}年徽章将减少）`,
      safeNotice: (rem, hint) => `低于月预算（剩余 ${rem}/月 • ${hint}）`,
      hintFull: (y) => `${y}年徽章已满 4/4！`,
      hintNext: (m) => `再坚持 ${m} 个月获得下一枚徽章`,
      toastCut: (y, b) => `⚠️ ${y}年连续达标中断！总徽章减至 ${b}/4。`,
      toastGain: (y, b) => `🏆 连续3个月低于预算！（+1 徽章 ${y}，总计 ${b}/4）`,
      toastOver: (a, b) => `⚠️ 支出已超出月预算（${a} / ${b}）`,
      toastActive: (y, b, m) => `🏆 总徽章 (${y}): ${b}/4 — 再坚持${m}个月`,
    },
  };
  const sL = streakI18n[lang] || streakI18n.en;

  [streakEl, streakInlineEl].forEach((el) => {
    if (!el) return;
    if (monthlyBudget > 0) {
      const nextInfo = streak.badges >= 4 ? sL.max : sL.moLeft(streak.monthsNeeded);
      el.innerHTML = `<span class="streak-flame" aria-hidden="true">🏆</span><span>${escapeHtml(sL.badgeTitle(streak.year, streak.badges, nextInfo))}</span>`;
      el.title = sL.badgeTitle(streak.year, streak.badges, streak.badges >= 4 ? sL.max : sL.hintNext(streak.monthsNeeded));
      el.classList.remove('hidden');
    } else {
      el.innerHTML = '';
      el.classList.add('hidden');
    }
  });

  if (monthlyBudget > 0) {
    budgetWrap.classList.remove('hidden');
    const pct = Math.round((displayAmount / monthlyBudget) * 100);
    if ($('budget-label')) $('budget-label').textContent = `Target Budget: ${formatRupiah(monthlyBudget)}`;
    if ($('budget-val-text')) $('budget-val-text').textContent = formatRupiah(monthlyBudget);
    $('budget-percent').textContent = `${pct}%`;
    const fill = $('budget-progress');
    fill.style.width = `${Math.min(100, pct)}%`;
    fill.classList.remove('warn', 'over');
    if (pct >= 100) fill.classList.add('over');
    else if (pct >= 80) fill.classList.add('warn');

    const isOver = displayAmount > monthlyBudget;
    if (noticeEl) {
      if (isOver) {
        const diff = displayAmount - monthlyBudget;
        noticeEl.className = 'budget-status-notice is-over';
        noticeEl.innerHTML = `<span>⚠️</span><span>${escapeHtml(sL.overNotice(formatRupiah(diff), streak.year))}</span>`;
      } else if (displayAmount > 0) {
        const rem = monthlyBudget - displayAmount;
        const streakHint = streak.badges >= 4 ? sL.hintFull(streak.year) : sL.hintNext(streak.monthsNeeded);
        noticeEl.className = 'budget-status-notice is-safe';
        noticeEl.innerHTML = `<span>✅</span><span>${escapeHtml(sL.safeNotice(formatRupiah(rem), streakHint))}</span>`;
      } else {
        noticeEl.className = 'budget-status-notice hidden';
        noticeEl.innerHTML = '';
      }
    }

    const toastKey = `${currentPeriod}:${displayAmount}:${monthlyBudget}:${streak.badges}:${streak.monthsNeeded}`;
    if (lastBudgetToastKey !== toastKey && displayAmount > 0) {
      lastBudgetToastKey = toastKey;
      if (streak.deltaBadges < 0) {
        showToast(sL.toastCut(streak.year, streak.badges), 'error');
      } else if (streak.deltaBadges > 0) {
        showToast(sL.toastGain(streak.year, streak.badges), 'success');
      } else if (isOver) {
        showToast(sL.toastOver(formatRupiah(displayAmount), formatRupiah(monthlyBudget)), 'error');
      } else if (streak.badges > 0 && isMultiMonth === false) {
        showToast(sL.toastActive(streak.year, streak.badges, streak.monthsNeeded), 'success');
      }
    }
  } else {
    budgetWrap.classList.add('hidden');
    if (noticeEl) {
      noticeEl.className = 'budget-status-notice hidden';
      noticeEl.innerHTML = '';
    }
  }

  const pendingTotal = state.transactions.filter((t) => !t.synced && t.status !== 'outstanding').length;
  const badge = $('pending-badge');
  if (badge) {
    badge.textContent = String(pendingTotal);
    badge.classList.toggle('hidden', pendingTotal === 0);
  }
}

const expandedCategoryKeys = new Set();

function renderDonutChart(monthTxs) {
  const svg = $('donut-svg');
  const legend = $('category-legend');
  const catMap = new Map();
  let grandTotal = 0;

  monthTxs.forEach((t) => {
    const cat = String(t.category || '').trim() || 'Food n Beverages';
    const amt = Number(t.total) || 0;
    if (!catMap.has(cat)) catMap.set(cat, { total: 0, txs: [] });
    const entry = catMap.get(cat);
    entry.total += amt;
    entry.txs.push(t);
    grandTotal += amt;
  });

  const entries = Array.from(catMap.entries()).sort((a, b) => b[1].total - a[1].total);
  const r = 45;
  const c = 2 * Math.PI * r;
  const amtEl = $('donut-top-amount');

  if (entries.length === 0 || grandTotal === 0) {
    const dict = I18N[getSavedLang()] || I18N.id;
    svg.innerHTML = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--surface-alt)" stroke-width="17" />`;
    if ($('donut-top-cat')) $('donut-top-cat').textContent = '-';
    if (amtEl) amtEl.textContent = formatRupiah(0);
    if ($('donut-top-pct')) $('donut-top-pct').textContent = '0%';
    legend.innerHTML = `<li class="muted">${escapeHtml(dict.noCatData)}</li>`;
    return;
  }

  const lang = getSavedLang();
  const setDonutCenter = (catName, info) => {
    const pct = Math.round((info.total / grandTotal) * 100);
    const receiptUnit = lang === 'en' ? (info.txs.length === 1 ? 'Receipt' : 'Receipts') : 'Struk';
    if ($('donut-top-cat')) $('donut-top-cat').textContent = catName;
    if (amtEl) amtEl.textContent = formatRupiah(info.total);
    if ($('donut-top-pct')) $('donut-top-pct').textContent = `${pct}% • ${info.txs.length} ${receiptUnit}`;
  };

  let offset = 0;
  const sliceLabels = [];
  const gap = entries.length > 1 ? 1.5 : 0;
  const circles = entries.map(([cat, info]) => {
    const frac = info.total / grandTotal;
    const rawDash = frac * c;
    const dash = Math.max(0.8, rawDash - gap);
    const color = getCategoryMeta(cat).color;
    const pct = Math.round(frac * 100);
    if (pct >= 8) {
      const midFrac = (offset + rawDash / 2) / c;
      const angle = midFrac * 2 * Math.PI;
      const lx = 60 + r * Math.cos(angle);
      const ly = 60 + r * Math.sin(angle);
      sliceLabels.push(`<text class="donut-slice-label" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" transform="rotate(90 ${lx.toFixed(1)} ${ly.toFixed(1)})">${pct}%</text>`);
    }
    const el = `<circle class="donut-slice" data-cat="${escapeHtml(cat)}" cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="17" stroke-dasharray="${dash} ${c}" stroke-dashoffset="${-offset}" />`;
    offset += rawDash;
    return el;
  });

  svg.innerHTML = circles.join('') + sliceLabels.join('');
  const [topCat, topInfo] = entries[0];
  setDonutCenter(topCat, topInfo);

  svg.querySelectorAll('.donut-slice').forEach((slice) => {
    slice.addEventListener('mouseenter', () => {
      const catName = slice.getAttribute('data-cat') || '';
      const info = catMap.get(catName);
      if (info) setDonutCenter(catName, info);
    });
    slice.addEventListener('mouseleave', () => {
      setDonutCenter(topCat, topInfo);
    });
    slice.addEventListener('click', () => {
      const catName = slice.getAttribute('data-cat') || '';
      const info = catMap.get(catName);
      if (info) setDonutCenter(catName, info);
    });
  });

  const activeCatLbl =
    lang === 'ja' ? '個の有効カテゴリ'
    : lang === 'zh' ? '个有效分类'
    : lang === 'ko' ? '개 활성 카테고리'
    : lang === 'es' ? 'categorías activas'
    : lang === 'en' ? 'active categories'
    : 'kategori aktif';
  const totalLbl = lang === 'ja' ? '合計' : lang === 'zh' ? '总计' : lang === 'ko' ? '합계' : 'Total';
  legend.innerHTML =
    entries
      .map(([cat, info]) => {
        const val = info.total;
        const pct = Math.round((val / grandTotal) * 100);
        const color = getCategoryMeta(cat).color;
        const catKey = cat.toLowerCase();
        const isExpanded = expandedCategoryKeys.has(catKey);
        const txsSorted = [...info.txs].sort((a, b) => (b.date || '').localeCompare(a.date || '') || Number(b.id || 0) - Number(a.id || 0));
        const detailHtml = txsSorted
          .map((tx) => {
            const itemNames = (tx.items || []).map((i) => (i.name || '').trim()).filter(Boolean).slice(0, 3).join(', ');
            const subLine = `${tx.date ? formatDateID(tx.date) : '-'}${itemNames ? ` • ${itemNames}` : ''}`;
            return `
              <div class="legend-detail-row">
                <div class="legend-detail-left">
                  <strong>${escapeHtml(tx.merchant || 'Struk')}</strong>
                  <small>${escapeHtml(subLine)}</small>
                </div>
                <span class="legend-detail-amount">${formatRupiah(Number(tx.total) || 0)}</span>
              </div>
            `;
          })
          .join('');
        return `
        <li class="legend-item${isExpanded ? ' expanded' : ''}" data-cat-key="${escapeHtml(catKey)}" data-cat="${escapeHtml(cat)}" role="button" tabindex="0" aria-expanded="${isExpanded}">
          <div class="legend-top-row">
            <span class="legend-left">
              <span class="legend-dot" style="background:${color}"></span>
              <span class="legend-name">${escapeHtml(cat)}</span>
            </span>
            <span class="legend-right">
              <span class="legend-pct-pill">${pct}%</span>
              <span class="legend-val">${formatRupiah(val)}</span>
              <span class="legend-chevron" aria-hidden="true">▾</span>
            </span>
          </div>
          <div class="legend-bar-track">
            <div class="legend-bar-fill" style="width:${pct}%;background:${color};"></div>
          </div>
          <div class="legend-detail-list">${detailHtml}</div>
        </li>
      `;
      })
      .join('') +
    `
      <li class="legend-summary-footer">
        <span>${entries.length}${lang === 'ja' || lang === 'zh' || lang === 'ko' ? '' : ' '}${activeCatLbl}</span>
        <strong>${totalLbl}: ${formatRupiah(grandTotal)}</strong>
      </li>
    `;

  legend.querySelectorAll('.legend-item[data-cat-key]').forEach((itemEl) => {
    const catName = itemEl.dataset.cat || '';
    const catKey = itemEl.dataset.catKey || '';
    const toggle = () => {
      if (!catKey) return;
      const next = !itemEl.classList.contains('expanded');
      itemEl.classList.toggle('expanded', next);
      itemEl.setAttribute('aria-expanded', String(next));
      if (next) expandedCategoryKeys.add(catKey);
      else expandedCategoryKeys.delete(catKey);
      const info = catMap.get(catName);
      if (info) setDonutCenter(catName, info);
    };
    itemEl.addEventListener('click', toggle);
    itemEl.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        toggle();
      }
    });
  });
}

const TX_PAGE_SIZE = 5;

function renderTransactions(monthTxs) {
  const list = $('tx-list');
  const empty = $('empty-state');
  const paginationEl = $('tx-pagination');
  const demoBar = $('history-demo-bar');
  const scanWrap = $('drop-zone');
  const q = state.searchQuery.trim().toLowerCase();

  const filtered = monthTxs
    .filter((t) => {
      if (state.categoryFilter === 'all') return true;
      if (t.category === state.categoryFilter) return true;
      if (state.categoryFilter === 'Pengeluaran Sehari-hari' && t.category === 'Food n Beverages') return true;
      return false;
    })
    .filter((t) => {
      if (!q) return true;
      const itemNames = (t.items || []).map((i) => i.name).join(' ').toLowerCase();
      return (t.merchant || '').toLowerCase().includes(q) || itemNames.includes(q) || (t.notes || '').toLowerCase().includes(q);
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));

  if (filtered.length === 0) {
    list.innerHTML = '';
    list.classList.remove('has-pagination');
    if (paginationEl) {
      paginationEl.innerHTML = '';
      paginationEl.classList.add('hidden');
    }
    const lang = getSavedLang();
    const dict = I18N[lang] || I18N.id;
    if (state.activeTab === 'outstanding') {
      const sub = lang === 'en' ? 'No pending split bill requests from friends.' : 'Tidak ada permintaan patungan tertunda dari teman.';
      empty.innerHTML = `<p>${escapeHtml(dict.emptyOutstanding)}</p><small>${sub}</small>`;
    } else if (state.activeTab === 'reimburse') {
      const sub = lang === 'en' ? 'Check "Office Reimbursement" when recording a receipt as a claim reminder.' : 'Centang "Klaim Dana Kantor" saat mencatat struk sebagai pengingat klaim.';
      empty.innerHTML = `<p>${escapeHtml(dict.emptyReimburse)}</p><small>${sub}</small>`;
    } else {
      empty.innerHTML = `<p>${escapeHtml(dict.emptyMonth)}</p>`;
    }
    empty.classList.remove('hidden');
    if (scanWrap) {
      scanWrap.classList.remove('history-scan-bottom');
      scanWrap.classList.add('history-scan-centered');
    }
    if (demoBar) {
      demoBar.classList.remove('demo-bar-bottom');
      demoBar.classList.add('demo-bar-centered');
    }
    return;
  }

  empty.classList.add('hidden');
  if (scanWrap) {
    scanWrap.classList.remove('history-scan-centered');
    scanWrap.classList.add('history-scan-bottom');
  }
  if (demoBar) {
    demoBar.classList.remove('demo-bar-centered');
    demoBar.classList.add('demo-bar-bottom');
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / TX_PAGE_SIZE));
  state.txPage = Math.min(Math.max(1, state.txPage || 1), totalPages);
  const startIdx = (state.txPage - 1) * TX_PAGE_SIZE;
  const pageItems = filtered.slice(startIdx, startIdx + TX_PAGE_SIZE);
  const lang = getSavedLang();
  const txL = {
    id: {
      from: 'Dari',
      accept: 'Terima & Masuk Pengeluaran',
      decline: 'Tolak',
      claimedTag: 'Sudah Diklaim ✓',
      pendingTag: 'Belum Diklaim',
      claimBtn: '✓ Klaim & Keluarkan dari Pengeluaran',
      unclaimBtn: '↩ Batalkan Klaim & Masuk Pengeluaran',
      pendingSync: 'Menunggu Sync',
    },
    en: {
      from: 'From',
      accept: 'Accept & Move to Expense',
      decline: 'Decline',
      claimedTag: 'Claimed ✓',
      pendingTag: 'Pending Claim',
      claimBtn: '✓ Claim & Take Out from Expenses',
      unclaimBtn: '↩ Unclaim & Return to Expenses',
      pendingSync: 'Pending Sync',
    },
    ja: {
      from: '送信元',
      accept: '承認して支出へ移動',
      decline: '辞退',
      claimedTag: '請求済み ✓',
      pendingTag: '未請求',
      claimBtn: '✓ 請求して支出から除外',
      unclaimBtn: '↩ 未請求に戻す',
      pendingSync: '同期待ち',
    },
    es: {
      from: 'De',
      accept: 'Aceptar y Mover a Gastos',
      decline: 'Rechazar',
      claimedTag: 'Reclamado ✓',
      pendingTag: 'Pendiente',
      claimBtn: '✓ Reclamar y Quitar de Gastos',
      unclaimBtn: '↩ Deshacer Reclamo',
      pendingSync: 'Sync Pendiente',
    },
    ko: {
      from: '보낸 사람',
      accept: '수락 후 지출로 이동',
      decline: '거절',
      claimedTag: '청구 완료 ✓',
      pendingTag: '미청구',
      claimBtn: '✓ 청구 후 지출에서 제외',
      unclaimBtn: '↩ 청구 취소 및 지출 복원',
      pendingSync: '동기화 대기',
    },
    zh: {
      from: '来自',
      accept: '接受并移至支出',
      decline: '拒绝',
      claimedTag: '已报销 ✓',
      pendingTag: '待报销',
      claimBtn: '✓ 报销并移出支出',
      unclaimBtn: '↩ 取消报销并恢复支出',
      pendingSync: '待同步',
    },
  }[lang] || {
    from: 'From',
    accept: 'Accept & Move to Expense',
    decline: 'Decline',
    claimedTag: 'Claimed ✓',
    pendingTag: 'Pending Claim',
    claimBtn: '✓ Claim & Take Out from Expenses',
    unclaimBtn: '↩ Unclaim & Return to Expenses',
    pendingSync: 'Pending Sync',
  };

  list.innerHTML = pageItems
    .map((tx) => {
      const cat = getCategoryMeta(tx.category);
      const isOut = tx.status === 'outstanding';
      const cleanSharedBy = String(tx.sharedBy || 'Friend').trim().replace(/^@+/, '') || 'Friend';
      const iconHtml = tx.thumb
        ? `<img src="${escapeHtml(tx.thumb)}" alt="${escapeHtml(tx.merchant || 'Struk')}" class="tx-avatar-img" />`
        : cat.icon;
      const syncTag = isOut
        ? `<span class="sync-tag outstanding">${txL.from}: @${escapeHtml(cleanSharedBy)}</span>`
        : (tx.synced
          ? '<span class="sync-tag ok">Sheet ✓</span>'
          : `<span class="sync-tag pending">${txL.pendingSync}</span>`);
      const reimbTag = !isOut && tx.reimburse
        ? (tx.reimburseStatus === 'claimed'
          ? `<span class="sync-tag reimburse-claimed">${txL.claimedTag}</span>`
          : `<span class="sync-tag reimburse-pending">${txL.pendingTag}</span>`)
        : '';
      const outstandingActions = isOut
        ? `<div class="tx-outstanding-actions">
             <button type="button" class="btn btn-primary btn-accept-outstanding" data-id="${escapeHtml(tx.id)}">${txL.accept}</button>
             <button type="button" class="btn btn-danger-outline btn-reject-outstanding" data-id="${escapeHtml(tx.id)}">${txL.decline}</button>
           </div>`
        : (state.activeTab === 'reimburse'
          ? `<div class="tx-outstanding-actions">
               <button type="button" class="btn ${tx.reimburseStatus === 'claimed' ? 'btn-secondary' : 'btn-primary'} btn-toggle-reimburse" data-id="${escapeHtml(tx.id)}">${tx.reimburseStatus === 'claimed' ? txL.unclaimBtn : txL.claimBtn}</button>
             </div>`
          : '');
      return `
        <li class="tx-item compact" data-id="${tx.id}">
          <div class="tx-top">
            <div class="tx-left">
              <div class="tx-icon">${iconHtml}</div>
              <div class="tx-info">
                <div class="tx-merchant">${escapeHtml(tx.merchant)}</div>
                <div class="tx-items-preview">${formatDateID(tx.date)}${tx.location ? `<a href="${escapeHtml(buildGoogleMapsUrl(tx.location))}" class="tx-map-link" target="_blank" rel="noopener noreferrer" title="Lihat lokasi pembelian di Google Maps">📍 Maps</a>` : ''}</div>
              </div>
            </div>
            <div class="tx-right tx-right-compact">
              <div class="tx-amount">${formatRupiah(tx.total)}</div>
              <div class="tx-tags-row">${reimbTag}${syncTag}</div>
            </div>
          </div>
          ${outstandingActions}
        </li>
      `;
    })
    .join('')
    + (pageItems.length > 0 && pageItems.length < TX_PAGE_SIZE
      ? Array.from({ length: TX_PAGE_SIZE - pageItems.length }, () => `
        <li class="tx-item compact tx-item-placeholder" aria-hidden="true">
          <div class="tx-top">
            <div class="tx-left">
              <div class="tx-icon">&nbsp;</div>
              <div class="tx-info">
                <div class="tx-merchant">&nbsp;</div>
                <div class="tx-items-preview">&nbsp;</div>
              </div>
            </div>
            <div class="tx-right tx-right-compact">
              <div class="tx-amount">&nbsp;</div>
              <div class="tx-tags-row"><span class="sync-tag">&nbsp;</span></div>
            </div>
          </div>
        </li>
      `).join('')
      : '');

  if (paginationEl) {
    if (totalPages > 1) {
      list.classList.add('has-pagination');
      let pgHtml = `<button type="button" class="page-btn" data-page="${state.txPage - 1}" ${state.txPage <= 1 ? 'disabled' : ''} aria-label="Previous page">&lsaquo;</button>`;
      for (let p = 1; p <= totalPages; p += 1) {
        pgHtml += `<button type="button" class="page-btn${p === state.txPage ? ' active' : ''}" data-page="${p}">${p}</button>`;
      }
      pgHtml += `<button type="button" class="page-btn" data-page="${state.txPage + 1}" ${state.txPage >= totalPages ? 'disabled' : ''} aria-label="Next page">&rsaquo;</button>`;
      paginationEl.innerHTML = pgHtml;
      paginationEl.classList.remove('hidden');
      paginationEl.querySelectorAll('.page-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const next = parseInt(btn.dataset.page, 10);
          if (!Number.isFinite(next) || next < 1 || next > totalPages || next === state.txPage) return;
          state.txPage = next;
          renderTransactions(getMonthTransactions());
        });
      });
    } else {
      list.classList.remove('has-pagination');
      paginationEl.innerHTML = '';
      paginationEl.classList.add('hidden');
    }
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderAll() {
  applyDomTranslations(getSavedLang());
  syncUserUtilityUI();
  renderStatusPills();
  renderTabs();
  populatePeriodFilter();
  updatePeriodBtnLabel();
  const expenseMonthTxs = getMonthExpenseTransactions();
  renderSummary(expenseMonthTxs);
  renderDonutChart(expenseMonthTxs);
  renderTransactions(getMonthTransactions());
  renderDashboardTopMerchants();
  renderDashboardItineraryCard();
}

// Export CSV
function exportCsv() {
  const monthTxs = getMonthTransactions();
  if (monthTxs.length === 0) {
    showToast('Tidak ada data untuk diexport di bulan ini.', 'info');
    return;
  }
  const headers = ['ID', 'Tanggal', 'Toko', 'Kategori', 'Item', 'Total', 'Metode Bayar', 'Catatan'];
  const rows = monthTxs.map((t) => [
    t.id,
    t.date,
    t.merchant,
    t.category,
    itemsToText(t.items).replace(/\n/g, '; '),
    t.total,
    t.paymentMethod,
    t.notes || '',
  ]);
  const csv = [headers, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `CatatStruk-${state.selectedMonth}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('File CSV berhasil diunduh!', 'success');
}

// Social Share Recap Card
function getShareRecapData() {
  const txns = getMonthExpenseTransactions();
  const totalExpense = txns.reduce((sum, t) => sum + (Number(t.total) || 0), 0);
  const receiptCount = txns.length;

  const catMap = {};
  for (const t of txns) {
    const cat = t.category || 'Lainnya';
    catMap[cat] = (catMap[cat] || 0) + (Number(t.total) || 0);
  }

  const topCategories = Object.entries(catMap)
    .map(([name, amount]) => ({
      name,
      amount,
      pct: totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
      color: (CATEGORIES[name] && CATEGORIES[name].color) || '#10b981',
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3);

  const activePeriod = state.selectedPeriod || state.selectedMonth;
  return {
    monthKey: activePeriod,
    monthLabel: formatPeriodLabel(activePeriod),
    totalExpense,
    receiptCount,
    topCategory: topCategories[0] || null,
    topCategories,
    hideAmount: Boolean($('share-hide-amount')?.checked),
  };
}

function buildShareCaption(data) {
  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  if (data.receiptCount === 0) {
    return `Tracking my ${data.monthLabel} expenses with CatatStruk! Snap receipts & track spending in seconds.\n\n${appUrl}`;
  }
  const amountText = data.hideAmount ? '••••••' : formatRupiah(data.totalExpense);
  const topText = data.topCategory ? `${data.topCategory.name} (${data.topCategory.pct}%)` : '-';
  return `My ${data.monthLabel} Expense Recap on CatatStruk:\nTotal: ${amountText} (${data.receiptCount} receipts)\nTop category: ${topText}\n\nSnap receipts & track spending effortlessly!\n${appUrl}`;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function updateShareLinks(data) {
  // Handled dynamically by Threads and IG Story handlers
}

function renderShareCardCanvas() {
  const canvas = $('share-card-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const data = getShareRecapData();

  updateShareLinks(data);

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#064e3b');
  bg.addColorStop(0.55, '#065f46');
  bg.addColorStop(1, '#0f172a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative glow circles
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(W - 120, 140, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.arc(110, H - 160, 220, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Header: Brand + Month pill
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px Inter, system-ui, sans-serif';
  ctx.fillText('CatatStruk', 72, 118);

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '500 24px Inter, system-ui, sans-serif';
  ctx.fillText('Snap & Track Receipts', 72, 156);

  const monthText = data.monthLabel;
  ctx.font = '600 26px Inter, system-ui, sans-serif';
  const monthWidth = ctx.measureText(monthText).width + 52;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  drawRoundedRect(ctx, W - 72 - monthWidth, 84, monthWidth, 58, 29);
  ctx.fill();
  ctx.fillStyle = '#ecfdf5';
  ctx.fillText(monthText, W - 72 - monthWidth + 26, 122);

  // Main Hero Card
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  drawRoundedRect(ctx, 72, 220, W - 144, 410, 36);
  ctx.fill();

  ctx.fillStyle = '#047857';
  ctx.font = '700 24px Inter, system-ui, sans-serif';
  ctx.fillText('MONTHLY EXPENSE RECAP', 120, 292);

  const amountDisplay = data.hideAmount ? 'Rp ••••••' : formatRupiah(data.totalExpense);
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 84px Inter, system-ui, sans-serif';
  ctx.fillText(amountDisplay, 120, 404);

  // Divider inside hero card
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(120, 462, W - 240, 2);

  // Sub-metrics
  ctx.fillStyle = '#64748b';
  ctx.font = '600 22px Inter, system-ui, sans-serif';
  ctx.fillText('RECEIPTS LOGGED', 120, 518);
  ctx.fillText('TOP CATEGORY', 540, 518);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 40px Inter, system-ui, sans-serif';
  ctx.fillText(`${data.receiptCount} Receipts`, 120, 574);
  const topLabel = data.topCategory ? `${data.topCategory.name} (${data.topCategory.pct}%)` : 'No expenses';
  ctx.fillText(topLabel, 540, 574);

  // Top Categories Breakdown Card
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  drawRoundedRect(ctx, 72, 672, W - 144, 430, 36);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ecfdf5';
  ctx.font = '700 28px Inter, system-ui, sans-serif';
  ctx.fillText('Top Spending Categories', 120, 744);

  if (data.topCategories.length === 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '500 28px Inter, system-ui, sans-serif';
    ctx.fillText('No expense transactions recorded for this month.', 120, 860);
  } else {
    data.topCategories.forEach((cat, idx) => {
      const baseY = 815 + idx * 96;
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 28px Inter, system-ui, sans-serif';
      ctx.fillText(cat.name, 120, baseY);

      const rightText = data.hideAmount
        ? `${cat.pct}%`
        : `${formatRupiah(cat.amount)} · ${cat.pct}%`;
      ctx.font = '600 26px Inter, system-ui, sans-serif';
      const rightW = ctx.measureText(rightText).width;
      ctx.fillStyle = '#a7f3d0';
      ctx.fillText(rightText, W - 120 - rightW, baseY);

      // Bar track
      const barW = W - 240;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      drawRoundedRect(ctx, 120, baseY + 18, barW, 18, 9);
      ctx.fill();

      // Bar fill
      const fillW = Math.max(18, Math.round((cat.pct / 100) * barW));
      ctx.fillStyle = cat.color || '#34d399';
      drawRoundedRect(ctx, 120, baseY + 18, fillW, 18, 9);
      ctx.fill();
    });
  }

  // Footer Marketing Tagline
  ctx.fillStyle = '#a7f3d0';
  ctx.font = '700 28px Inter, system-ui, sans-serif';
  ctx.fillText('Snap Receipts. Track Spending. Stay on Budget.', 72, 1200);

  const host = typeof window !== 'undefined' ? window.location.host : 'catatstruk';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '500 24px Inter, system-ui, sans-serif';
  ctx.fillText(`Tracked with CatatStruk · ${host}`, 72, 1248);
}

function downloadShareCardPng() {
  const canvas = $('share-card-canvas');
  if (!canvas) return;
  const link = document.createElement('a');
  link.download = `CatatStruk-Recap-${state.selectedMonth}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  showToast('Recap image downloaded!', 'success');
}

function openShareModal() {
  renderShareCardCanvas();
  openModal('modal-share');
}

// Settings Modal
function openSettingsModal() {
  $('setting-gemini-key').value = state.settings.geminiKey || '';
  $('setting-gemini-model').value = state.settings.geminiModel || 'gemini-2.5-flash';
  $('setting-sheet-url').value = state.settings.sheetUrl || '';
  $('setting-auto-sync').checked = Boolean(state.settings.autoSync);
  $('setting-budget').value = formatNumberID(getFinPlanMaxBudget() || state.settings.monthlyBudget || 0);
  $('gas-code-preview').textContent = GAS_CODE;
  openModal('modal-settings');
}

// Event Listeners
let eventsBound = false;
function bindEvents() {
  const isFirstGlobalBind = !eventsBound;
  eventsBound = true;

  if (isFirstGlobalBind) {
    window.addEventListener('catatstruk-lang-change', () => {
      renderAll();
    });

    // Delegated click handler agar tidak rusak saat React HMR / re-render
    document.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;

    const closeEl = target.closest('[data-close]');
    if (closeEl) {
      const modalId = closeEl.dataset.close;
      if (modalId === 'modal-account' && state.auth?.user && !String(state.auth.user.email || '').trim()) {
        showToast('Verifikasi email terlebih dahulu sebelum menutup.', 'info');
        return;
      }
      closeModal(modalId);
      return;
    }

    if (target.closest('#btn-whats-new')) {
      openWhatsNewModal({ auto: false });
      return;
    }

    if (target.closest('#btn-whats-new-ok:not(:disabled)')) {
      markWhatsNewSeen();
      closeModal('modal-whats-new');
      return;
    }

    if (target.closest('#btn-open-itinerary') || target.closest('#btn-dash-open-itinerary')) {
      openItineraryModal();
      return;
    }

    if (target.closest('#btn-desktop-settings')) {
      if (!state.auth?.user) {
        logoutUser();
        return;
      }
      openAccountModal({ requireEmail: !String(state.auth.user.email || '').trim() });
      return;
    }

    if (target.closest('#btn-open-merchants')) {
      openMerchantsModal();
      return;
    }

    if (target.closest('#btn-open-friends')) {
      if (!state.auth?.user) {
        const saved = loadAuthSession();
        if (saved?.token && saved?.user) {
          state.auth = saved;
        } else {
          logoutUser();
          return;
        }
      }
      closeModal('modal-account');
      $('friend-not-found-box')?.classList.add('hidden');
      openModal('modal-friends');
      loadFriends();
      return;
    }

    if (target.closest('#btn-open-social-finder')) {
      openSocialFinderModal();
      return;
    }

    const dashMGroupBtn = target.closest('.dash-mgroup-btn');
    if (dashMGroupBtn) {
      dashMerchantGroupMode = dashMGroupBtn.dataset.dashMgroup || 'month';
      document.querySelectorAll('.dash-mgroup-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.dashMgroup === dashMerchantGroupMode);
      });
      renderDashboardTopMerchants();
      return;
    }

    const dashMSortBtn = target.closest('.dash-msort-btn');
    if (dashMSortBtn) {
      const nextMode = dashMSortBtn.dataset.dashMsort === 'visits' ? 'visits' : 'spent';
      if (nextMode === dashMerchantSortMode) {
        dashMerchantSortDir = dashMerchantSortDir === 'desc' ? 'asc' : 'desc';
      } else {
        dashMerchantSortMode = nextMode;
        dashMerchantSortDir = 'desc';
      }
      document.querySelectorAll('.dash-msort-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.dashMsort === dashMerchantSortMode);
      });
      renderDashboardTopMerchants();
      return;
    }

    const dashItinDayBtn = target.closest('.dash-itin-day-tab');
    if (dashItinDayBtn) {
      const planId = dashItinDayBtn.dataset.planId;
      const dayNum = Number(dashItinDayBtn.dataset.day) || 1;
      if (planId) {
        dashItinSelectedDay[planId] = dayNum;
        renderDashboardItineraryCard();
      }
      return;
    }

    const mGroupBtn = target.closest('.merchant-group-btn');
    if (mGroupBtn) {
      merchantGroupMode = mGroupBtn.dataset.mgroup || 'all';
      document.querySelectorAll('.merchant-group-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.mgroup === merchantGroupMode);
      });
      syncMerchantPeriodOptions();
      renderMerchantsModal($('merchant-stats-search')?.value || '');
      return;
    }

    const toggleReimbBtn = target.closest('.btn-toggle-reimburse');
    if (toggleReimbBtn) {
      e.stopPropagation();
      const txId = toggleReimbBtn.dataset.id;
      const idx = state.transactions.findIndex((t) => t.id === txId);
      if (idx !== -1) {
        const nextStatus = state.transactions[idx].reimburseStatus === 'claimed' ? 'pending' : 'claimed';
        state.transactions[idx].reimburseStatus = nextStatus;
        saveTransactions();
        renderAll();
        upsertTransactionToDb(state.transactions[idx]).catch(() => { });
        showToast(
          nextStatus === 'claimed' ? 'Ditandai sudah direimburse!' : 'Dikembalikan ke Belum Diklaim.',
          nextStatus === 'claimed' ? 'success' : 'info'
        );
      }
      return;
    }

    if (target.closest('#nav-link-sheet')) {
      if (!state.auth?.user) {
        logoutUser();
        return;
      }
      if (!isPremiumUser()) {
        showToast('Sync Google Sheet khusus akun Premium. Akun Anda saat ini User Reguler (Mode Demo).', 'info');
        return;
      }
      $('req-sheet-error').classList.add('hidden');
      $('req-sheet-url').value = state.settings.sheetUrl || state.auth?.user?.sheet_url || '';
      $('btn-close-req-sheet')?.classList.remove('hidden');
      openModal('modal-require-sheet');
      return;
    }
  });

  $('nav-sync')?.addEventListener('click', () => {
    if (requireSheetConfigured()) importFromGoogleSheet({ silentIfEmpty: false });
  });
  $('nav-camera')?.addEventListener('click', () => {
    if (requireAuthReady()) $('input-camera')?.click();
  });

  window.addEventListener('catatstruk-open-settings', () => {
    if (!state.auth?.user) {
      logoutUser();
      return;
    }
    openAccountModal({ requireEmail: !String(state.auth.user.email || '').trim() });
  });

  window.addEventListener('catatstruk-open-friends', () => {
    if (!state.auth?.user) {
      logoutUser();
      return;
    }
    closeModal('modal-account');
    $('friend-not-found-box')?.classList.add('hidden');
    openModal('modal-friends');
    loadFriends();
  });

  window.addEventListener('catatstruk-lang-changed', (e) => {
    const nextLang = e?.detail || getSavedLang();
    applyDomTranslations(nextLang);
    enhanceAllSelects();
    syncSelectUI();
  });

  window.addEventListener('catatstruk-logout', () => {
    logoutUser();
  });

  window.addEventListener('catatstruk-open-sheet-guide', () => {
    if (!state.auth?.user) {
      logoutUser();
      return;
    }
    if (!isPremiumUser()) {
      showToast('Sync Google Sheet khusus akun Premium. Akun Anda saat ini User Reguler (Mode Demo).', 'info');
      return;
    }
    if (isValidSheetUrl(state.settings.sheetUrl)) {
      importFromGoogleSheet({ silentIfEmpty: false });
      return;
    }
    $('req-sheet-error')?.classList.add('hidden');
    if ($('req-sheet-url')) $('req-sheet-url').value = state.settings.sheetUrl || state.auth?.user?.sheet_url || '';
    $('btn-close-req-sheet')?.classList.remove('hidden');
    openModal('modal-require-sheet');
  });
  } // end isFirstGlobalBind

  const domMarker = document.querySelector('.app-shell');
  if (!domMarker || domMarker.dataset.csBound === '1') return;
  domMarker.dataset.csBound = '1';

  $('btn-logout')?.addEventListener('click', () => logoutUser());

  $('btn-upload-avatar')?.addEventListener('click', () => {
    $('account-avatar-input')?.click();
  });

  $('account-avatar-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 180;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const uname = state.auth?.user?.username;
        if (uname) localStorage.setItem(`catatstruk_avatar_${uname}`, dataUrl);
        if ($('account-avatar-img') && $('account-avatar')) {
          $('account-avatar-img').src = dataUrl;
          $('account-avatar-img').classList.remove('hidden');
          $('account-avatar').classList.add('hidden');
        }
        showToast('Foto profil berhasil diperbarui!', 'success');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  let accountOtpToken = '';
  $('btn-send-account-otp')?.addEventListener('click', async () => {
    const errEl = $('account-email-error');
    errEl?.classList.add('hidden');
    const email = $('account-email-input')?.value.trim() || '';
    const btn = $('btn-send-account-otp');
    btn.disabled = true;
    try {
      const res = await fetch('/api/auth/email-otp', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        errEl.textContent = data.error || 'Gagal mengirim OTP.';
        errEl.classList.remove('hidden');
        return;
      }
      accountOtpToken = data.otpToken;
      $('account-otp-wrap')?.classList.remove('hidden');
      $('account-otp-input')?.focus();
      showToast(data.message || 'Kode OTP dikirim ke email Anda!', 'success');
    } finally {
      btn.disabled = false;
    }
  });

  $('btn-verify-account-email')?.addEventListener('click', async () => {
    const errEl = $('account-email-error');
    errEl?.classList.add('hidden');
    const email = $('account-email-input')?.value.trim() || '';
    const otp = $('account-otp-input')?.value.trim() || '';
    const btn = $('btn-verify-account-email');
    btn.disabled = true;
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ email, otp, otpToken: accountOtpToken }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        errEl.textContent = data.error || 'Kode OTP salah.';
        errEl.classList.remove('hidden');
        return;
      }
      accountOtpToken = '';
      saveAuthSession({ user: data.user, token: state.auth.token });
      showToast('Email berhasil diverifikasi!', 'success');
      closeModal('modal-account');
      if (isPremiumUser() && !isValidSheetUrl(state.settings.sheetUrl)) {
        openModal('modal-require-sheet');
      }
    } finally {
      btn.disabled = false;
    }
  });

  $('account-sheet-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('account-sheet-error');
    errEl.classList.add('hidden');
    const url = $('account-sheet-url').value.trim();

    if (!isValidSheetUrl(url)) {
      errEl.textContent = 'Gunakan link Google Sheet https://docs.google.com/spreadsheets/d/...';
      errEl.classList.remove('hidden');
      return;
    }

    const res = await importFromGoogleSheet({
      targetUrl: url,
      silentIfEmpty: true,
      validateBeforeSave: true,
    });

    if (res !== true) {
      errEl.textContent = typeof res === 'string'
        ? res
        : 'Format Google Sheet tidak sesuai.';
      errEl.classList.remove('hidden');
      return;
    }

    closeModal('modal-account');
    renderAll();
  });

  let authMode = 'login'; // 'login' | 'register'
  let pendingOtpToken = '';
  let lastInviteEmail = '';

  const setAuthMode = (mode) => {
    authMode = mode;
    pendingOtpToken = '';
    const isReg = mode === 'register';
    $('auth-modal-header').classList.toggle('is-register', isReg);
    $('auth-mode-badge').textContent = isReg ? 'REGISTRASI AKUN BARU' : 'LOGIN';
    $('modal-login-title').textContent = isReg ? 'Daftar Akun CatatStruk' : 'Masuk ke CatatStruk';
    $('login-subtitle').textContent = isReg
      ? 'Isi data di bawah, lalu verifikasi email menggunakan kode OTP.'
      : 'Masuk dengan akun Anda untuk melihat dan mencatat struk belanja.';
    $('register-email-wrap').classList.toggle('hidden', !isReg);
    $('register-confirm-wrap').classList.toggle('hidden', !isReg);
    $('register-sheet-wrap').classList.toggle('hidden', !isReg);
    $('register-otp-wrap')?.classList.add('hidden');
    if ($('login-otp')) {
      $('login-otp').value = '';
      $('login-otp').required = false;
    }
    $('login-email').required = isReg;
    $('login-confirm-password').required = isReg;
    $('btn-login-submit').textContent = isReg ? 'Kirim Kode OTP' : 'Masuk';
    $('btn-toggle-auth-mode').textContent = isReg
      ? 'Sudah punya akun? Kembali ke Masuk'
      : 'Belum punya akun? Daftar Akun';
  };

  $('btn-toggle-auth-mode')?.addEventListener('click', () => {
    $('login-error')?.classList.add('hidden');
    setAuthMode(authMode === 'login' ? 'register' : 'login');
  });

  const requestRegisterOtp = async () => {
    const errEl = $('login-error');
    const res = await fetch('/api/auth/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: $('login-username').value.trim(),
        email: ($('login-email')?.value || '').trim(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      errEl.textContent = data.error || 'Gagal mengirim OTP.';
      errEl.classList.remove('hidden');
      return false;
    }
    pendingOtpToken = data.otpToken;
    $('register-otp-wrap')?.classList.remove('hidden');
    if ($('login-otp')) {
      $('login-otp').required = true;
      $('login-otp').focus();
    }
    $('btn-login-submit').textContent = 'Verifikasi OTP & Daftar';
    showToast(data.message || 'Kode OTP dikirim ke email Anda!', 'success');
    return true;
  };

  $('btn-resend-otp')?.addEventListener('click', async () => {
    $('login-error').classList.add('hidden');
    await requestRegisterOtp();
  });

  // Friends Modal & Invite
  $('btn-open-friends')?.addEventListener('click', async () => {
    if (!state.auth?.user) {
      const saved = loadAuthSession();
      if (saved?.token && saved?.user) {
        state.auth = saved;
      } else {
        logoutUser();
        return;
      }
    }
    closeModal('modal-account');
    $('friend-not-found-box')?.classList.add('hidden');
    openModal('modal-friends');
    await loadFriends();
  });

  $('create-group-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const gInput = $('group-name-input');
    const groupName = (gInput?.value || '').trim();
    if (!groupName) {
      showToast('Masukkan nama grup terlebih dahulu.', 'error');
      return;
    }
    try {
      const res = await fetch('/api/friends', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ action: 'create_group', groupName }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Gagal membuat grup.', 'error');
        return;
      }
      if (gInput) gInput.value = '';
      showToast(`Grup "${data.groupName}" dibuat! Silakan invite anggota.`, 'success');
      await loadFriends();
      if ($('invite-group-select')) $('invite-group-select').value = data.groupName;
    } catch {
      showToast('Gagal menghubungi server.', 'error');
    }
  });

  $('add-friend-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const emailInput = $('friend-email-input');
    const email = emailInput.value.trim();
    const groupName = $('invite-group-select')?.value || 'Umum';
    const notFoundBox = $('friend-not-found-box');
    notFoundBox?.classList.add('hidden');
    lastInviteEmail = '';

    try {
      const res = await fetch('/api/friends', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ email, groupName }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 404 && data.notFound) {
        lastInviteEmail = email;
        $('friend-not-found-text').textContent = `User dengan email "${email}" belum terdaftar di CatatStruk.`;
        notFoundBox?.classList.remove('hidden');
        return;
      }
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Gagal menambahkan teman.', 'error');
        return;
      }
      emailInput.value = '';
      if (data.pending) {
        showToast(`📩 Permintaan pertemanan dikirim ke @${data.request?.toUsername || email}! Menunggu konfirmasi.`, 'success');
      } else {
        showToast(`@${data.friend?.username || email} diinvite ke grup "${groupName}"!`, 'success');
      }
      await loadFriends();
    } catch {
      showToast('Gagal menghubungi server.', 'error');
    }
  });

  $('friends-sort-select')?.addEventListener('change', () => {
    renderFriendsList();
  });

  $('friends-list')?.addEventListener('click', async (e) => {
    const delGrpBtn = e.target.closest('.btn-delete-group');
    if (delGrpBtn) {
      const groupName = delGrpBtn.dataset.group;
      if (!groupName || !confirm(`Hapus grup "${groupName}" beserta anggotanya dari grup ini?`)) return;
      await fetch('/api/friends', {
        method: 'DELETE',
        headers: getAuthHeaders(),
        body: JSON.stringify({ action: 'delete_group', groupName }),
      }).catch(() => { });
      showToast(`Grup "${groupName}" dihapus.`, 'info');
      await loadFriends();
      return;
    }
  });

  $('form-split-group')?.addEventListener('change', (e) => {
    const gName = e.target.value;
    if (!gName) return;
    const me = state.auth?.user?.username || '';
    const members = (state.friends || [])
      .filter((f) => parseFriendGroups(f.groupName).includes(gName))
      .map((f) => f.username);
    if (members.length === 0) return;
    const allTokens = [...new Set([me, ...members].filter(Boolean))].join(', ');
    document.querySelectorAll('#items-container .item-row .item-owner').forEach((inp) => {
      inp.value = allTokens;
    });
    renderSplitSummary();
    showToast(`Tagihan dibagi rata ke grup "${gName}" (${members.length} anggota).`, 'success');
  });

  $('btn-invite-friend')?.addEventListener('click', async () => {
    if (!lastInviteEmail) return;
    const btn = $('btn-invite-friend');
    btn.disabled = true;
    try {
      const res = await fetch('/api/friends/invite', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ email: lastInviteEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Gagal mengirim undangan.', 'error');
        return;
      }
      showToast(data.message || 'Undangan terkirim!', 'success');
      $('friend-not-found-box')?.classList.add('hidden');
      $('friend-email-input').value = '';
      lastInviteEmail = '';
    } finally {
      btn.disabled = false;
    }
  });

  $('friends-sort-select')?.addEventListener('change', () => {
    renderFriendsList();
  });

  $('friends-list')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-remove-friend');
    if (!btn) return;
    const uname = btn.dataset.username;
    if (!confirm(`Hapus @${uname} dari daftar teman?`)) return;
    await fetch('/api/friends', {
      method: 'DELETE',
      headers: getAuthHeaders(),
      body: JSON.stringify({ friendUsername: uname }),
    }).catch(() => { });
    showToast(`@${uname} dihapus dari teman.`, 'info');
    await loadFriends();
  });

  $('login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('login-error');
    const btn = $('btn-login-submit');
    errEl.classList.add('hidden');

    if (authMode === 'register') {
      const regUser = ($('login-username')?.value || '').trim();
      if (!regUser || !/^[a-zA-Z0-9._-]+$/.test(regUser)) {
        errEl.textContent = 'Username wajib digabung tanpa spasi (gunakan huruf, angka, ., _, atau -).';
        errEl.classList.remove('hidden');
        return;
      }
      const email = ($('login-email')?.value || '').trim();
      if (!email || !email.includes('@')) {
        errEl.textContent = 'Email wajib diisi untuk pendaftaran.';
        errEl.classList.remove('hidden');
        return;
      }
      const pass = $('login-password').value;
      const confirmPass = $('login-confirm-password').value;
      if (pass !== confirmPass) {
        errEl.textContent = 'Konfirmasi password tidak cocok.';
        errEl.classList.remove('hidden');
        return;
      }
      if (!pendingOtpToken) {
        btn.disabled = true;
        try {
          await requestRegisterOtp();
        } finally {
          btn.disabled = false;
        }
        return;
      }
    }

    btn.disabled = true;

    showLoginLoading(authMode === 'register' ? 'Membuat akun baru…' : 'Memverifikasi akun…');

    try {
      const authEndpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(authEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: $('login-username').value.trim(),
          email: authMode === 'register' ? ($('login-email')?.value || '').trim() : '',
          password: $('login-password').value,
          sheetUrl: authMode === 'register' ? ($('login-sheet-url')?.value || '').trim() : '',
          otp: authMode === 'register' ? ($('login-otp')?.value || '').trim() : '',
          otpToken: authMode === 'register' ? pendingOtpToken : '',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (authMode === 'login' && data.notRegistered) {
          setAuthMode('register');
        }
        errEl.textContent = data.error || 'Login gagal.';
        errEl.classList.remove('hidden');
        return;
      }

      if (authMode === 'register' && data.userNumber) {
        showToast(`Selamat datang! Anda adalah user ke-${data.userNumber} di CatatStruk.`, 'success');
      }

      saveAuthSession({ user: data.user, token: data.token });
      try {
        sessionStorage.setItem('catatstruk_unlocked_path', window.location.pathname || '/');
        localStorage.setItem('catatstruk_last_activity_v1', String(Date.now()));
      } catch { }
      loadSheetBotEmail();
      loadFriends();
      const loginSheetUrl = ($('login-sheet-url')?.value || '').trim();
      if (loginSheetUrl) {
        if (!isValidSheetUrl(loginSheetUrl)) {
          errEl.textContent = 'Format link Google Sheet tidak valid. Gunakan https://docs.google.com/spreadsheets/d/...';
          errEl.classList.remove('hidden');
          saveAuthSession({ user: null, token: '' });
          return;
        }
        const checkRes = await importFromGoogleSheet({
          targetUrl: loginSheetUrl,
          silentIfEmpty: true,
          validateBeforeSave: true,
        });
        if (checkRes !== true) {
          errEl.textContent = typeof checkRes === 'string'
            ? checkRes
            : 'Format Google Sheet tidak sesuai.';
          errEl.classList.remove('hidden');
          saveAuthSession({ user: null, token: '' });
          return;
        }
      } else {
        state.settings.sheetUrl = data.user.sheet_url || '';
        if (isValidSheetUrl(state.settings.sheetUrl)) saveSheetSession(state.settings.sheetUrl);
      }

      closeModal('modal-login');
      renderAll();

      if (!String(data.user.email || '').trim()) {
        openAccountModal({ requireEmail: true });
        return;
      }

      if (state.auth?.token) {
        const dbList = await loadTransactionsFromDb();
        if (dbList.length > 0) {
          state.transactions = dbList;
          saveTransactions();
          renderAll();
        } else if (isPremiumUser() && !loginSheetUrl && isValidSheetUrl(state.settings.sheetUrl)) {
          await importFromGoogleSheet({ silentIfEmpty: true });
        }
      }

      if (isPremiumUser()) {
        if (!loginSheetUrl && !isValidSheetUrl(state.settings.sheetUrl)) {
          // Sheet opsional — cukup tampilkan toast info, tidak paksa isi
          showToast('💡 Hubungkan Google Sheet di Settings untuk aktifkan Sync.', 'info');
        }
      } else {
        const info = getPremiumInfo(data.user);
        showToast(
          info.isExpired
            ? `Masa Premium berakhir pada ${formatDateID(info.until)}. Anda sekarang User Reguler (Mode Demo).`
            : `Login sebagai ${data.user.username} (User Reguler - Mode Demo).`,
          'info'
        );
      }
      if (isPremiumUser()) {
        const info = getPremiumInfo(data.user);
        if (info.isExpiringSoon) {
          showToast(`Masa Premium Anda tersisa ${info.daysRemaining} hari lagi!`, 'info');
        }
      }
      maybeShowWhatsNew();

      // Auto-download APK saat dibuka di browser Android (1x per sesi, skip iOS/Safari)
      triggerMobileApkAutoDownload();
    } catch (err) {
      errEl.textContent = err.message || 'Gagal terhubung ke server.';
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      hideLoginLoading();
    }
  });

  document.querySelectorAll('.sheet-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.sheetMode === 'public' ? 'public' : 'private';
      document.querySelectorAll('.sheet-mode-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.sheetMode === mode);
      });
      $('guide-sheet-private')?.classList.toggle('hidden', mode !== 'private');
      $('guide-sheet-public')?.classList.toggle('hidden', mode !== 'public');
    });
  });

  $('btn-copy-bot-email')?.addEventListener('click', async () => {
    const email = $('bot-email-display')?.value || '';
    if (!email || email.includes('Memuat') || email.includes('Belum')) {
      showToast('Email bot belum tersedia.', 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(email);
      showToast('Email bot berhasil disalin!', 'success');
    } catch {
      $('bot-email-display')?.select();
      showToast('Salin email bot secara manual dari kotak.', 'info');
    }
  });

  const openSheetGuideModal = () => {
    if (!state.auth?.user) {
      logoutUser();
      return;
    }
    if (!isPremiumUser()) {
      showToast('Sync Google Sheet khusus akun Premium. Akun Anda saat ini User Reguler (Mode Demo).', 'info');
      return;
    }
    $('req-sheet-error').classList.add('hidden');
    $('req-sheet-url').value = state.settings.sheetUrl || state.auth?.user?.sheet_url || '';
    $('btn-close-req-sheet')?.classList.remove('hidden');
    openModal('modal-require-sheet');
  };

  $('btn-open-sheet-guide')?.addEventListener('click', openSheetGuideModal);

  $('whats-new-scroll-body')?.addEventListener('scroll', () => {
    checkWhatsNewScrollBottom();
  });

  $('pill-sheet')?.addEventListener('click', () => {
    if (!isValidSheetUrl(state.settings.sheetUrl)) {
      openSheetGuideModal();
    } else {
      showToast('Google Sheet is connected and ready to sync.', 'success');
    }
  });
  $('btn-sync-all')?.addEventListener('click', () => {
    if (!state.auth?.user) {
      logoutUser();
      return;
    }
    if (!isPremiumUser()) {
      showToast('Sync Google Sheet khusus akun Premium. Akun Anda saat ini User Reguler (Mode Demo).', 'info');
      return;
    }
    syncAllPending();
  });

  // Mandatory Google Sheet Setup Form (Validasi kosong atau header sesuai format)
  $('require-sheet-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('req-sheet-error');
    errEl.classList.add('hidden');

    const url = $('req-sheet-url').value.trim();
    if (!isValidSheetUrl(url)) {
      errEl.textContent = 'Gunakan link Google Sheet https://docs.google.com/spreadsheets/d/...';
      errEl.classList.remove('hidden');
      return;
    }

    const res = await importFromGoogleSheet({
      targetUrl: url,
      silentIfEmpty: true,
      validateBeforeSave: true,
    });

    if (res !== true) {
      errEl.textContent = typeof res === 'string'
        ? res
        : 'Format Google Sheet tidak sesuai. Gunakan Google Sheet kosong atau header sesuai format.';
      errEl.classList.remove('hidden');
      return;
    }

    closeModal('modal-require-sheet');
    renderAll();
  });

  // Cek otomatis jika sesi 24 jam habis saat kembali ke tab (Google Sheet opsional, tidak memaksa modal)
  const checkSessionOnReturn = () => {
    if (!state.auth?.user || !isPremiumUser()) return;
    const activeUrl = state.settings.sheetUrl || loadSheetSession() || state.auth?.user?.sheet_url || '';
    if (!isValidSheetUrl(activeUrl)) {
      state.settings.sheetUrl = '';
      renderStatusPills();
    } else {
      state.settings.sheetUrl = activeUrl;
      saveSheetSession(activeUrl);
    }
  };
  if (isFirstGlobalBind) {
    window.addEventListener('focus', checkSessionOnReturn);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkSessionOnReturn();
    });
    window.addEventListener('catatstruk-open-manual', () => {
      if (requireAuthReady()) openReceiptModal();
    });
  }

  // Camera & Gallery (Google Sheet opsional, cukup pastikan sudah login)
  $('btn-camera')?.addEventListener('click', () => {
    if (requireAuthReady()) $('input-camera').click();
  });
  $('btn-gallery')?.addEventListener('click', () => {
    if (requireAuthReady()) $('input-gallery').click();
  });
  $('btn-manual')?.addEventListener('click', () => {
    if (requireAuthReady()) openReceiptModal();
  });
  $('btn-demo-scan')?.addEventListener('click', () => {
    if (!state.auth?.user) {
      logoutUser();
      return;
    }
    runDemoScan();
  });

  $('input-camera')?.addEventListener('change', (e) => {
    tempScanSource = 'camera';
    handleReceiptImages(e.target.files, { forceStaging: true });
    e.target.value = '';
  });
  $('input-gallery')?.addEventListener('change', (e) => {
    tempScanSource = 'gallery';
    handleReceiptImages(e.target.files);
    e.target.value = '';
  });

  // Drag & Drop (mendukung multiple file sekaligus)
  const dropZone = $('drop-zone');
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer.files?.length > 0 && requireAuthReady()) {
      handleReceiptImages(e.dataTransfer.files);
    }
  });

  $('btn-temp-add-more')?.addEventListener('click', () => {
    if (tempScanFiles.length >= MAX_BATCH_SCAN) return;
    if (tempScanSource === 'camera') {
      $('input-camera')?.click();
    } else {
      $('input-gallery')?.click();
    }
  });
  $('btn-temp-clear')?.addEventListener('click', () => {
    tempScanFiles = [];
    closeModal('modal-temp-scan');
  });
  $('btn-temp-start-scan')?.addEventListener('click', () => {
    startTempBatchScanLoop();
  });

  // Reimbursement checkbox toggle inside Receipt Modal
  $('form-reimburse')?.addEventListener('change', (e) => {
    $('reimburse-status-wrap')?.classList.toggle('hidden', !e.target.checked);
  });

  $('form-category')?.addEventListener('change', (e) => {
    const isUtil = e.target.value === 'Utility';
    const wrap = $('form-utility-custom-wrap');
    const inp = $('form-utility-custom');
    if (wrap) {
      wrap.classList.remove('hidden');
      wrap.classList.toggle('is-disabled', !isUtil);
    }
    if (inp) {
      inp.disabled = !isUtil;
      if (isUtil) inp.focus();
    }
    syncPaymentMethodForCategory(e.target.value);
  });

  // Planning Itinerary Events
  bindItineraryEvents();

  // View Tabs (Expense / Reimburse / Outstanding)
  if (isFirstGlobalBind) {
    document.addEventListener('click', (e) => {
      const tabBtn = e.target.closest('.view-tab');
      if (!tabBtn) return;
      const rawTab = tabBtn.dataset.tab;
      const nextTab = rawTab === 'outstanding' ? 'outstanding' : (rawTab === 'reimburse' ? 'reimburse' : 'expense');
      if (state.activeTab === nextTab) return;
      state.activeTab = nextTab;
      state.txPage = 1;
      renderAll();
    });
  }

  $('period-picker-btn')?.addEventListener('click', () => openPeriodPicker());
  $('form-date-btn')?.addEventListener('click', () => openCustomDatePicker());
  $('form-merchant')?.addEventListener('focus', (e) => {
    updateMerchantVisitHint(e.target.value, true);
  });
  $('form-merchant')?.addEventListener('input', (e) => {
    $('form-merchant')?.classList.remove('input-invalid');
    updateMerchantVisitHint(e.target.value, true);
  });
  $('form-merchant')?.addEventListener('blur', () => {
    setTimeout(() => {
      $('merchant-suggest-chips')?.classList.add('hidden');
    }, 160);
  });
  $('merchant-stats-search')?.addEventListener('input', (e) => {
    renderMerchantsModal(e.target.value);
  });
  $('dash-merchant-search')?.addEventListener('input', () => {
    renderDashboardTopMerchants();
  });
  $('merchant-group-period')?.addEventListener('change', (e) => {
    merchantGroupPeriod = e.target.value;
    renderMerchantsModal($('merchant-stats-search')?.value || '');
  });
  $('batch-scan-form')?.addEventListener('submit', handleBatchScanSubmit);
  bindSocialFinderEvents();
  $('form-location')?.addEventListener('input', updateLocationLinkPreview);
  $('btn-get-location')?.addEventListener('click', () => {
    if (!navigator.geolocation) {
      showToast('Browser tidak mendukung GPS.', 'error');
      return;
    }
    const btn = $('btn-get-location');
    if (btn) btn.disabled = true;
    showToast('Mengambil lokasi saat ini...', 'info');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (btn) btn.disabled = false;
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        if ($('form-location')) {
          $('form-location').value = `https://www.google.com/maps?q=${lat},${lng}`;
          updateLocationLinkPreview();
        }
        showToast('Lokasi Google Maps berhasil ditambahkan!', 'success');
      },
      () => {
        if (btn) btn.disabled = false;
        showToast('Gagal mengambil lokasi. Pastikan izin lokasi aktif.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  // Filters
  const periodSelect = $('period-filter') || $('month-filter');
  if (periodSelect) {
    periodSelect.addEventListener('change', (e) => {
      hasUserSelectedPeriod = true;
      state.selectedPeriod = e.target.value;
      state.selectedMonth = e.target.value;
      state.txPage = 1;
      renderAll();
    });
  }
  $('category-filter')?.addEventListener('change', (e) => {
    state.categoryFilter = e.target.value;
    state.txPage = 1;
    renderTransactions(getMonthTransactions());
  });
  $('search-input')?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    state.txPage = 1;
    renderTransactions(getMonthTransactions());
  });

  $('btn-export-csv')?.addEventListener('click', exportCsv);
  $('btn-open-share')?.addEventListener('click', openShareModal);
  $('share-hide-amount')?.addEventListener('change', renderShareCardCanvas);
  $('btn-share-download')?.addEventListener('click', downloadShareCardPng);

  // Inline Budget Editor dengan Warning & Custom Konfirmasi Modal
  const budgetValBtn = $('budget-val-btn');
  const budgetInputWrap = $('budget-input-wrap');
  const budgetInlineInput = $('budget-inline-input');

  if (budgetValBtn && budgetInputWrap && budgetInlineInput) {
    bindCurrencyInput(budgetInlineInput, (val) => {
      const currentExpense = getMonthExpenseTransactions().reduce((sum, t) => sum + (Number(t.total) || 0), 0);
      if (val > 0 && val < currentExpense) {
        budgetInputWrap.classList.add('warning');
      } else {
        budgetInputWrap.classList.remove('warning');
      }
    });

    const closeBudgetInput = () => {
      budgetInputWrap.classList.remove('warning');
      budgetInputWrap.classList.add('hidden');
      budgetValBtn.classList.remove('hidden');
    };

    const saveInlineBudget = () => {
      if (budgetInputWrap.classList.contains('hidden')) return;
      const newBudget = parseRupiahInput(budgetInlineInput.value);
      const activeYear = getSelectedBudgetYear();
      const currentYearBudget = getMonthlyBudgetForYear(activeYear);

      if (newBudget <= 0 || newBudget === currentYearBudget) {
        closeBudgetInput();
        return;
      }

      const currentExpense = getMonthExpenseTransactions().reduce((sum, t) => sum + (Number(t.total) || 0), 0);
      const isOverBudget = newBudget < currentExpense;

      const confirmModal = $('modal-budget-confirm');
      const confirmTitle = $('budget-confirm-title');
      const confirmMsg = $('budget-confirm-msg');
      const confirmIcon = $('budget-confirm-icon');
      const okBtn = $('btn-budget-ok');

      if (isOverBudget) {
        confirmTitle.textContent = `Peringatan Over Budget (${activeYear})`;
        confirmMsg.textContent = `Target budget tahun ${activeYear} (${formatRupiah(newBudget)}) lebih kecil dari pengeluaran periode ini (${formatRupiah(currentExpense)}). Lanjutkan?`;
        confirmMsg.className = 'confirm-msg confirm-msg-warning';
        confirmIcon.className = 'confirm-icon confirm-icon-warning';
        okBtn.className = 'btn btn-danger';
      } else {
        confirmTitle.textContent = `Konfirmasi Budget Tahun ${activeYear}`;
        confirmMsg.textContent = `Ubah target budget bulanan khusus tahun ${activeYear} menjadi ${formatRupiah(newBudget)}?`;
        confirmMsg.className = 'confirm-msg';
        confirmIcon.className = 'confirm-icon confirm-icon-default';
        okBtn.className = 'btn btn-primary';
      }

      confirmModal.dataset.pendingBudget = newBudget;
      confirmModal.dataset.pendingBudgetYear = activeYear;
      closeBudgetInput();
      openModal('modal-budget-confirm');
    };

    budgetValBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      budgetValBtn.classList.add('hidden');
      budgetInputWrap.classList.remove('hidden');
      budgetInputWrap.classList.remove('warning');
      const activeYear = getSelectedBudgetYear();
      budgetInlineInput.value = formatNumberID(getMonthlyBudgetForYear(activeYear) || 0);
      budgetInlineInput.focus();
      budgetInlineInput.select();
    });

    budgetInlineInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveInlineBudget();
      } else if (e.key === 'Escape') {
        closeBudgetInput();
      }
    });

    budgetInlineInput.addEventListener('blur', () => {
      setTimeout(() => {
        if (!$('modal-budget-confirm').classList.contains('hidden')) return;
        saveInlineBudget();
      }, 120);
    });

    $('btn-budget-ok')?.addEventListener('click', () => {
      const confirmModal = $('modal-budget-confirm');
      const newBudget = Number(confirmModal.dataset.pendingBudget);
      const targetYr = confirmModal.dataset.pendingBudgetYear || getSelectedBudgetYear();
      closeModal('modal-budget-confirm');
      if (newBudget > 0) {
        setMonthlyBudgetForYear(targetYr, newBudget);
        renderSummary(getMonthTransactions());
        showToast(`Target budget tahun ${targetYr} diperbarui ke ${formatRupiah(newBudget)}`, 'success');
      }
    });

    $('btn-budget-cancel')?.addEventListener('click', () => {
      closeModal('modal-budget-confirm');
      showToast('Perubahan budget dibatalkan', 'info');
    });
  }

  // 1. Instagram Story: pakai native Web Share API (Post to Story / Create Post) dengan fallback download
  $('btn-share-story')?.addEventListener('click', async () => {
    const canvas = $('share-card-canvas');
    const data = getShareRecapData();

    if (canvas && navigator.share) {
      try {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (blob) {
          const file = new File([blob], `CatatStruk-Story-${data.monthKey}.png`, { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title: `CatatStruk ${data.monthLabel} Story`,
            });
            return;
          }
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    downloadShareCardPng();
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile) {
      showToast('Gambar Story disimpan! Membuka Instagram…', 'info');
      setTimeout(() => {
        window.location.href = 'instagram://story-camera';
      }, 700);
    } else {
      showToast('Gambar Story disimpan! Pindahkan ke HP untuk post di IG Story.', 'info');
    }
  });

  // 2. Threads: salin caption template, unduh PNG & langsung arahkan ke Threads app/web
  $('btn-share-threads')?.addEventListener('click', async () => {
    const data = getShareRecapData();
    const caption = buildShareCaption(data);

    try {
      await navigator.clipboard.writeText(caption);
    } catch {}

    downloadShareCardPng();
    const encoded = encodeURIComponent(caption);
    const threadsIntentUrl = `https://www.threads.net/intent/post?text=${encoded}`;
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    showToast('Caption disalin & gambar diunduh! Membuka Threads…', 'info');
    if (isMobile) {
      window.location.href = `barcelona://create?text=${encoded}`;
      setTimeout(() => {
        if (document.visibilityState === 'visible') {
          window.open(threadsIntentUrl, '_blank', 'noopener');
        }
      }, 1500);
    } else {
      window.open(threadsIntentUrl, '_blank', 'noopener');
    }
  });

  // 3. Copy Caption button
  $('btn-share-copy-caption')?.addEventListener('click', async () => {
    const caption = buildShareCaption(getShareRecapData());
    try {
      await navigator.clipboard.writeText(caption);
      showToast('Caption berhasil disalin!', 'success');
    } catch {
      showToast('Gagal menyalin caption', 'error');
    }
  });

  // Click transaction item or outstanding actions
  $('tx-list')?.addEventListener('click', (e) => {
    const mapLink = e.target.closest('.tx-map-link');
    if (mapLink) {
      e.stopPropagation();
      return;
    }
    const acceptBtn = e.target.closest('.btn-accept-outstanding');
    if (acceptBtn) {
      e.stopPropagation();
      acceptOutstandingTx(acceptBtn.dataset.id);
      return;
    }
    const rejectBtn = e.target.closest('.btn-reject-outstanding');
    if (rejectBtn) {
      e.stopPropagation();
      rejectOutstandingTx(rejectBtn.dataset.id);
      return;
    }
    const reimbBtn = e.target.closest('.btn-toggle-reimburse');
    if (reimbBtn) {
      e.stopPropagation();
      toggleReimburseStatus(reimbBtn.dataset.id);
      return;
    }
    const item = e.target.closest('.tx-item');
    if (!item) return;
    if (state.activeTab === 'reimburse') {
      toggleReimburseStatus(item.dataset.id);
      return;
    }
    if (state.activeTab === 'outstanding') {
      acceptOutstandingTx(item.dataset.id);
      return;
    }
    const tx = state.transactions.find((t) => t.id === item.dataset.id);
    if (tx) openReceiptModal(tx);
  });

  // Close topmost modal on Escape key
  if (isFirstGlobalBind) {
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const openModals = Array.from(document.querySelectorAll('.modal:not(.hidden)'));
      const top = openModals[openModals.length - 1];
      if (!top || top.id === 'modal-login') return;
      if (top.id === 'modal-account' && state.auth?.user && !String(state.auth.user.email || '').trim()) return;
      closeModal(top.id);
    });
  }

  // Currency inputs (non-negative Rupiah formatting)
  bindCurrencyInput($('form-total'), () => renderSplitSummary());
  $('form-service-pct')?.addEventListener('input', () => updateItemsSubtotal(true));
  $('form-tax-pct')?.addEventListener('input', () => updateItemsSubtotal(true));
  bindCurrencyInput($('setting-budget'));

  // Dynamic item rows
  $('btn-add-item')?.addEventListener('click', addItemRow);
  $('items-subtotal')?.addEventListener('click', () => {
    const subtotal = updateItemsSubtotal(true);
    if (subtotal > 0) {
      showToast('Total pembayaran disesuaikan dengan item + tax & service.', 'info');
    }
  });

  // Save Receipt Form
  let isSavingReceipt = false;
  $('receipt-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSavingReceipt) return;

    const alertEl = $('receipt-form-alert');
    if (alertEl) {
      alertEl.textContent = '';
      alertEl.classList.add('hidden');
    }
    document.querySelectorAll('#receipt-form .input-invalid').forEach((el) => el.classList.remove('input-invalid'));

    const merchantVal = $('form-merchant')?.value.trim() || '';
    const dateVal = $('form-date')?.value.trim() || '';
    const itemsCheck = collectItemRows();
    const totalCheck = parseRupiahInput($('form-total')?.value);

    const missing = [];
    if (!merchantVal) {
      missing.push('Merchant / Store Name');
      $('form-merchant')?.classList.add('input-invalid');
    }
    if (!dateVal) {
      missing.push('Date');
      $('form-date-btn')?.classList.add('input-invalid');
    }
    if (itemsCheck.length === 0 || totalCheck <= 0) {
      missing.push('Minimal 1 Item dengan nominal > 0');
      $('form-total-wrap')?.classList.add('input-invalid');
    }

    if (missing.length > 0) {
      const msg = `Wajib diisi: ${missing.join(', ')}`;
      if (alertEl) {
        alertEl.textContent = msg;
        alertEl.classList.remove('hidden');
        alertEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      showToast(msg, 'error');
      return;
    }

    isSavingReceipt = true;
    const submitBtn = e.target.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const existingId = $('form-id').value;
      const items = collectItemRows();
      const parsedTotal = parseRupiahInput($('form-total').value);
      const itemsSubtotal = items.reduce((s, i) => s + i.price, 0);
      const svcInput = $('form-service-pct')?.value;
      const txInput = $('form-tax-pct')?.value;
      const { service, tax, servicePct, taxPct } = itemsSubtotal > 0
        ? computeChargesFromPercents(itemsSubtotal, svcInput, txInput)
        : computeChargesFromGrossTotal(parsedTotal, svcInput, txInput);
      const currentUsername = state.auth?.user?.username || '';
      const breakdown = calculateSplitBreakdown({
        items,
        tax,
        service,
        formTotal: parsedTotal,
        currentUsername,
        knownUsers: getFriendUsernames(),
      });

      const baseId = existingId || `cs_${Date.now()}`;
      const merchant = $('form-merchant').value.trim();
      const date = $('form-date').value;
      const selectedCat = $('form-category').value;
      const customUtil = $('form-utility-custom')?.value.trim() || '';
      const category = selectedCat === 'Utility' && customUtil ? customUtil : selectedCat;
      if (selectedCat === 'Utility' && customUtil) {
        saveUserUtilityCategory(customUtil);
      }
      const paymentMethod = $('form-payment').value;
      const location = $('form-location')?.value.trim() || '';
      const notes = $('form-notes').value.trim();

      const selfGroup = breakdown.groups.find((g) => g.isSelf);
      const registeredOthers = breakdown.groups.filter((g) => !g.isSelf && g.isRegistered);
      const manualOthers = breakdown.groups.filter((g) => !g.isSelf && !g.isRegistered);

      if (registeredOthers.length > 0 && state.auth?.token) {
        const shares = registeredOthers.map((g) => ({
          targetUsername: g.ownerUsername || g.owner,
          tx: {
            id: `${baseId}_share_${g.ownerUsername || g.owner}`,
            sourceTxId: baseId,
            date,
            merchant,
            category,
            total: g.total,
            tax: g.tax,
            service: g.service,
            paymentMethod,
            items: g.items,
            splitDetails: [],
            notes: notes ? `${notes} (Split @${currentUsername})` : `Split bill dari @${currentUsername}`,
          },
        }));
        const shareRes = await shareSplitToDb(shares);
        if (shareRes.missingUsers?.length > 0) {
          showToast(`Username tidak ditemukan: ${shareRes.missingUsers.join(', ')}`, 'error');
        } else if (shareRes.sharedCount > 0) {
          showToast(`Tagihan dikirim ke Outstanding: ${registeredOthers.map((g) => `@${g.owner}`).join(', ')}`, 'success');
        }
      }

      if (manualOthers.length > 0) {
        showToast(`Tagihan manual (${manualOthers.map((g) => g.owner).join(', ')}) disimpan di rincian split.`, 'info');
      }

      const existingTx = existingId ? state.transactions.find((t) => t.id === existingId) : null;
      const hasSelfShare = Boolean(selfGroup && (selfGroup.items.length > 0 || !breakdown.hasSharedOthers || manualOthers.length > 0));

      if (!hasSelfShare && !existingId) {
        closeModal('modal-receipt');
        renderAll();
        return;
      }

      const tx = {
        id: baseId,
        merchant,
        date,
        category,
        total: selfGroup ? selfGroup.total : Math.max(0, parsedTotal || breakdown.total),
        tax: selfGroup ? selfGroup.tax : tax,
        service: selfGroup ? selfGroup.service : service,
        taxPct,
        servicePct,
        paymentMethod,
        items: items.length > 0 ? items : (selfGroup?.items || []),
        location,
        notes,
        reimburse: Boolean($('form-reimburse')?.checked),
        reimburseStatus: $('form-reimburse-status')?.value === 'claimed' ? 'claimed' : 'pending',
        itineraryId: $('form-is-itinerary')?.checked ? ($('form-itinerary-id')?.value || '') : '',
        itineraryItemId: $('form-is-itinerary')?.checked ? ($('form-itinerary-item-id')?.value || '') : '',
        status: existingTx?.status || 'expense',
        sharedBy: existingTx?.sharedBy || '',
        sourceTxId: existingTx?.sourceTxId || '',
        splitDetails: breakdown.groups.map((g) => ({
          owner: g.owner,
          ownerUsername: g.ownerUsername || '',
          ownerName: g.ownerName || '',
          isRegistered: g.isRegistered,
          isSelf: g.isSelf,
          subtotal: g.subtotal,
          tax: g.tax,
          service: g.service,
          total: g.total,
        })),
        thumb: state.pendingThumb || '',
        synced: false,
        createdAt: existingTx ? existingTx.createdAt : Date.now(),
      };

      if (existingId) {
        const idx = state.transactions.findIndex((t) => t.id === existingId);
        if (idx !== -1) {
          state.transactions[idx] = tx;
        }
      } else {
        state.transactions.unshift(tx);
        state.selectedMonth = tx.date.slice(0, 7);
      }

      const wantShareSocial = Boolean($('form-share-social')?.checked);

      saveMerchantName(merchant);
      saveTransactions();
      if (tx.itineraryId && tx.itineraryItemId) {
        loadItineraries();
        const linkedPlan = itineraryPlans.find((p) => p.id === tx.itineraryId);
        if (linkedPlan && Array.isArray(linkedPlan.items)) {
          const targetItem = linkedPlan.items.find((it) => it.id === tx.itineraryItemId);
          if (targetItem) {
            const planCost = Number(targetItem.cost) || 0;
            targetItem.actualCost = tx.total;
            targetItem.confirmed = planCost > 0 && tx.total === planCost ? 'match' : 'edited';
            saveItineraries();
          }
        }
      }
      closeModal('modal-receipt');
      renderAll();

      const dbSavePromise = existingId ? upsertTransactionToDb(tx) : syncTransactionsToDb([tx]);

      if (tx.status !== 'outstanding' && isPremiumUser() && state.settings.autoSync && state.settings.sheetUrl.trim()) {
        showLoader({
          mode: 'sync',
          title: 'Menyimpan ke Google Sheet...',
          desc: `Mengirim struk ${tx.merchant} ke Google Sheet Anda.`,
        });
        const ok = await syncSingleTransaction(tx);
        await dbSavePromise;
        hideLoader();
        renderAll();
        showToast(ok ? 'Tersimpan di Google Sheet & Database!' : 'Tersimpan di database (sinkron Sheet tertunda).', ok ? 'success' : 'info');
      } else {
        await dbSavePromise;
        showToast(isPremiumUser() ? 'Struk berhasil dicatat!' : 'Struk demo tercatat di aplikasi!', 'success');
      }

      if (wantShareSocial) {
        const itemSummary = (tx.items || []).map((i) => i.name).filter(Boolean).slice(0, 3).join(', ');
        const params = new URLSearchParams({
          compose: '1',
          merchant: tx.merchant || '',
          total: String(tx.total || 0),
          category: tx.category || '',
          items: itemSummary,
          location: tx.location || '',
        });
        window.location.href = `/social-journal?${params.toString()}`;
        return;
      }
    } catch (err) {
      hideLoader();
      showToast(err.message || 'Gagal menyimpan struk.', 'error');
    } finally {
      isSavingReceipt = false;
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // Delete Transaction
  $('btn-delete-tx')?.addEventListener('click', async () => {
    const id = $('form-id').value;
    state.transactions = state.transactions.filter((t) => t.id !== id);
    saveTransactions();
    closeModal('modal-receipt');
    renderAll();
    await deleteTransactionFromDb(id);
    showToast('Catatan struk dihapus.', 'info');
  });

  // Save Settings
  $('btn-save-settings')?.addEventListener('click', () => {
    state.settings.geminiKey = $('setting-gemini-key').value.trim();
    state.settings.geminiModel = $('setting-gemini-model').value;
    state.settings.sheetUrl = $('setting-sheet-url').value.trim();
    state.settings.autoSync = $('setting-auto-sync').checked;
    state.settings.monthlyBudget = parseRupiahInput($('setting-budget').value);
    saveSettings();
    closeModal('modal-settings');
    renderAll();
    showToast('Pengaturan disimpan!', 'success');
  });

  // Test, Export & Import Google Sheet
  $('btn-test-sheet')?.addEventListener('click', async () => {
    const url = $('setting-sheet-url').value.trim();
    if (!url) {
      showToast('Masukkan URL Google Apps Script terlebih dahulu.', 'error');
      return;
    }
    state.settings.sheetUrl = url;
    try {
      await postToGoogleSheet({ action: 'ping' });
      showToast('Koneksi ke Google Sheet berhasil!', 'success');
    } catch (err) {
      showToast(`Gagal terhubung: ${err.message}`, 'error');
    }
  });
  $('btn-export-sheet')?.addEventListener('click', () => {
    state.settings.sheetUrl = $('setting-sheet-url').value.trim();
    saveSettings();
    syncAllPending();
  });
  $('btn-import-sheet')?.addEventListener('click', importFromGoogleSheet);

  // Copy GAS Code
  $('btn-copy-gas')?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(GAS_CODE);
    showToast('Kode Apps Script berhasil disalin!', 'success');
  });

  // Clear Data
  $('btn-clear-data')?.addEventListener('click', () => {
    if (!confirm('Hapus semua riwayat struk dari perangkat ini?')) return;
    state.transactions = [];
    saveTransactions();
    closeModal('modal-settings');
    renderAll();
    showToast('Semua data lokal telah dihapus.', 'info');
  });
}

// Register PWA Service Worker
function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => { });
  }
}

// Ambil email bot Service Account dari /api/sheets agar user bisa Share Restricted Sheet
async function loadSheetBotEmail() {
  const input = $('bot-email-display');
  if (!input || !state.auth?.token) return;
  try {
    const res = await fetch('/api/sheets', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ action: 'config' }),
    });
    const data = await res.json().catch(() => ({}));
    if (data.ok && data.botEmail) {
      input.value = data.botEmail;
    } else {
      input.value = 'Belum dikonfigurasi (GOOGLE_CLIENT_EMAIL)';
    }
  } catch {
    input.value = 'Gagal memuat email bot';
  }
}

// ============================================================
// Planning Itinerary (v1.1) — Timeline per Hari & Jam + Limit Warning
// ============================================================

let itineraryPlans = [];
let activeItineraryId = '';

function getItineraryStorageKey() {
  const uname = state.auth?.user?.username;
  return uname ? `${STORAGE_KEYS.ITINERARIES}_${uname}` : STORAGE_KEYS.ITINERARIES;
}

function loadItineraries() {
  try {
    const raw = localStorage.getItem(getItineraryStorageKey());
    const parsed = raw ? JSON.parse(raw) : [];
    itineraryPlans = Array.isArray(parsed) ? parsed : [];
  } catch {
    itineraryPlans = [];
  }
  if (itineraryPlans.length === 0) {
    itineraryPlans = [
      {
        id: 'itin_dev_bali',
        title: 'Trip Bali Squad (3H2M)',
        limit: 3000000,
        groupName: 'Trip Bali Squad',
        items: [
          { id: 'it_b1', day: 1, time: '08:00', activity: 'Tiket Pesawat PP (Bayar Sendiri)', cost: 1450000, payMode: 'personal' },
          { id: 'it_b2', day: 1, time: '14:00', activity: 'Villa Seminyak (Split Bill Grup)', cost: 1800000, payMode: 'split' },
          { id: 'it_b3', day: 1, time: '19:30', activity: 'Makan Malam Bebek Tepi Sawah', cost: 600000, payMode: 'split' },
          { id: 'it_b4', day: 2, time: '10:00', activity: 'Sewa Motor & Bensin', cost: 150000, payMode: 'personal' },
        ],
      },
      {
        id: 'itin_dev_dinas',
        title: 'Dinas Kantor Bandung',
        limit: 1500000,
        groupName: 'Tim Kantor Dev',
        items: [
          { id: 'it_d1', day: 1, time: '07:30', activity: 'Kereta Whoosh Jakarta-Bandung', cost: 300000, payMode: 'personal' },
          { id: 'it_d2', day: 1, time: '12:30', activity: 'Lunch Tim Dev', cost: 420000, payMode: 'split' },
        ],
      },
    ];
  }
  if (!itineraryPlans.some((p) => p.id === activeItineraryId)) {
    activeItineraryId = itineraryPlans[0].id;
  }
}

function saveItineraries() {
  try {
    localStorage.setItem(getItineraryStorageKey(), JSON.stringify(itineraryPlans));
  } catch { }
  renderDashboardItineraryCard();
}

function getActiveItinerary() {
  return itineraryPlans.find((p) => p.id === activeItineraryId) || itineraryPlans[0];
}

let itineraryFormBound = false;

function getTripDayForDate(plan, isoDate) {
  const { startDate } = parseItineraryDateRange(plan);
  if (!startDate || !isoDate) return null;
  const s = new Date(`${startDate}T00:00:00`);
  const t = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(t.getTime())) return null;
  const diffDays = Math.floor((t.getTime() - s.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  return diffDays >= 1 ? diffDays : null;
}

function populateItineraryItemSelect(planId, selectedItemId = '') {
  const itemSel = $('form-itinerary-item-id');
  const hintEl = $('form-itinerary-day-hint');
  if (!itemSel) return;

  const plan = itineraryPlans.find((p) => p.id === planId);
  if (!plan) {
    itemSel.innerHTML = '<option value="">— Pilih Itinerary dulu —</option>';
    if (hintEl) hintEl.textContent = '';
    return;
  }

  const todayIso = $('form-date')?.value || new Date().toISOString().slice(0, 10);
  const todayTripDay = getTripDayForDate(plan, todayIso);
  const items = Array.isArray(plan.items) ? [...plan.items] : [];
  const planCurrency = resolvePlanCurrency(plan);
  const fmtMoney = (n) => formatItineraryMoney(n, planCurrency);

  // Urutkan item yang cocok dengan hari ini di paling atas
  items.sort((a, b) => {
    const aToday = todayTripDay && Number(a.day || 1) === todayTripDay ? 0 : 1;
    const bToday = todayTripDay && Number(b.day || 1) === todayTripDay ? 0 : 1;
    if (aToday !== bToday) return aToday - bToday;
    return (Number(a.day) || 1) - (Number(b.day) || 1) || String(a.time || '').localeCompare(String(b.time || ''));
  });

  const opts = ['<option value="">— Tanpa item spesifik (hanya hubungkan trip) —</option>'];
  items.forEach((it) => {
    const dNum = Number(it.day) || 1;
    const isToday = todayTripDay && dNum === todayTripDay;
    const dayTag = isToday ? `★ Hari ${dNum} (Hari Ini)` : `Hari ${dNum}`;
    const timeStr = it.time ? ` ${it.time}` : '';
    const costStr = Number(it.cost) > 0 ? ` — ${fmtMoney(it.cost)}` : '';
    const label = `${dayTag}${timeStr} • ${it.activity || it.name || 'Agenda'}${costStr}`;
    opts.push(`<option value="${escapeHtml(it.id)}">${escapeHtml(label)}</option>`);
  });

  itemSel.innerHTML = opts.join('');
  itemSel.value = selectedItemId && items.some((it) => it.id === selectedItemId) ? selectedItemId : '';

  if (hintEl) {
    hintEl.textContent = todayTripDay
      ? `Menampilkan agenda untuk Hari ke-${todayTripDay} (${todayIso}) di paling atas.`
      : (items.length > 0 ? `${items.length} agenda tersedia di itinerary ini.` : 'Belum ada agenda — klik "+ Agenda Baru" untuk menambah langsung.');
  }
}

function bindItineraryFormControls() {
  if (itineraryFormBound) return;
  itineraryFormBound = true;

  const toggleEl = $('form-is-itinerary');
  const panelEl = $('form-itinerary-panel');
  const planSel = $('form-itinerary-id');
  const itemSel = $('form-itinerary-item-id');
  const btnNewItin = $('btn-quick-new-itin');
  const newItinBox = $('quick-new-itin-box');
  const btnSaveItin = $('btn-save-quick-itin');
  const btnNewAgenda = $('btn-quick-new-agenda');
  const newAgendaBox = $('quick-new-agenda-box');
  const btnSaveAgenda = $('btn-save-quick-agenda');

  toggleEl?.addEventListener('change', () => {
    const checked = Boolean(toggleEl.checked);
    panelEl?.classList.toggle('hidden', !checked);
    if (checked && planSel && !planSel.value) {
      const firstVal = planSel.options[1]?.value || '';
      if (firstVal) {
        planSel.value = firstVal;
        populateItineraryItemSelect(firstVal, '');
      }
    }
  });

  planSel?.addEventListener('change', () => {
    populateItineraryItemSelect(planSel.value, '');
    newAgendaBox?.classList.add('hidden');
  });

  itemSel?.addEventListener('change', () => {
    const plan = itineraryPlans.find((p) => p.id === planSel?.value);
    const it = plan?.items?.find((x) => x.id === itemSel.value);
    if (!it) return;
    const merchantInput = $('form-merchant');
    if (merchantInput && (!merchantInput.value.trim() || merchantInput.dataset.fromItin === '1')) {
      merchantInput.value = it.activity || it.name || '';
      merchantInput.dataset.fromItin = '1';
    }
    const firstRow = document.querySelector('#items-container .item-row');
    if (firstRow) {
      const nameInp = firstRow.querySelector('.item-name');
      const priceInp = firstRow.querySelector('.item-price');
      if (nameInp && !nameInp.value.trim()) nameInp.value = it.activity || it.name || '';
      if (priceInp && (!CurrencyHelper.parse(priceInp.value) || priceInp.dataset.fromItin === '1') && Number(it.cost) > 0) {
        priceInp.value = formatRupiahInput(it.cost);
        priceInp.dataset.fromItin = '1';
        recalculateTotals();
      }
    }
  });

  btnNewItin?.addEventListener('click', () => {
    newItinBox?.classList.toggle('hidden');
    const startInp = $('quick-itin-start');
    if (startInp && !startInp.value) startInp.value = $('form-date')?.value || new Date().toISOString().slice(0, 10);
    $('quick-itin-title')?.focus();
  });

  btnSaveItin?.addEventListener('click', () => {
    const title = String($('quick-itin-title')?.value || '').trim();
    if (!title) {
      showToast('Isi nama itinerary terlebih dahulu.', 'error');
      return;
    }
    const startDate = $('quick-itin-start')?.value || new Date().toISOString().slice(0, 10);
    const newPlan = {
      id: `itin_${Date.now()}`,
      title,
      limit: 2000000,
      currency: 'IDR',
      startDate,
      endDate: startDate,
      items: [],
    };
    loadItineraries();
    itineraryPlans.push(newPlan);
    saveItineraries();
    if ($('quick-itin-title')) $('quick-itin-title').value = '';
    newItinBox?.classList.add('hidden');
    populateItinerarySelect(newPlan.id, '');
    renderDashboardItineraryCard();
    showToast(`Itinerary "${title}" dibuat & langsung dihubungkan!`, 'success');
  });

  btnNewAgenda?.addEventListener('click', () => {
    if (!planSel?.value) {
      showToast('Pilih atau buat Itinerary terlebih dahulu.', 'error');
      return;
    }
    newAgendaBox?.classList.toggle('hidden');
    const nameInp = $('quick-agenda-name');
    if (nameInp && !nameInp.value.trim()) nameInp.value = $('form-merchant')?.value || '';
    nameInp?.focus();
  });

  btnSaveAgenda?.addEventListener('click', () => {
    const planId = planSel?.value || '';
    const plan = itineraryPlans.find((p) => p.id === planId);
    if (!plan) {
      showToast('Pilih Itinerary terlebih dahulu.', 'error');
      return;
    }
    const actName = String($('quick-agenda-name')?.value || '').trim();
    if (!actName) {
      showToast('Isi nama agenda terlebih dahulu.', 'error');
      return;
    }
    const todayIso = $('form-date')?.value || new Date().toISOString().slice(0, 10);
    const tripDay = getTripDayForDate(plan, todayIso) || 1;
    const newItem = {
      id: `ag_${Date.now()}`,
      day: tripDay,
      time: $('quick-agenda-time')?.value || '12:00',
      activity: actName,
      cost: CurrencyHelper.parse($('form-total')?.value || '0'),
      payMode: 'personal',
      confirmed: '',
    };
    plan.items = Array.isArray(plan.items) ? [...plan.items, newItem] : [newItem];
    saveItineraries();
    if ($('quick-agenda-name')) $('quick-agenda-name').value = '';
    newAgendaBox?.classList.add('hidden');
    populateItineraryItemSelect(plan.id, newItem.id);
    if ($('form-merchant') && !$('form-merchant').value.trim()) {
      $('form-merchant').value = actName;
      $('form-merchant').dataset.fromItin = '1';
    }
    renderDashboardItineraryCard();
    showToast(`Agenda "${actName}" ditambahkan & dihubungkan!`, 'success');
  });
}

function populateItinerarySelect(selectedId = '', selectedItemId = '') {
  bindItineraryFormControls();
  const sel = $('form-itinerary-id');
  const toggleEl = $('form-is-itinerary');
  const panelEl = $('form-itinerary-panel');
  if (!sel) return;
  loadItineraries();
  const todayIso = $('form-date')?.value || new Date().toISOString().slice(0, 10);
  const opts = ['<option value="">— Pilih Rencana Itinerary —</option>'];
  const activePlans = itineraryPlans
    .filter((p) => !isItineraryExpired(p) || p.id === selectedId)
    .sort((a, b) => {
      const aRange = parseItineraryDateRange(a);
      const bRange = parseItineraryDateRange(b);
      const aToday = aRange.startDate && aRange.startDate <= todayIso && (!aRange.endDate || aRange.endDate >= todayIso) ? 0 : 1;
      const bToday = bRange.startDate && bRange.startDate <= todayIso && (!bRange.endDate || bRange.endDate >= todayIso) ? 0 : 1;
      return aToday - bToday;
    });

  activePlans.forEach((p) => {
    const r = parseItineraryDateRange(p);
    const isToday = r.startDate && r.startDate <= todayIso && (!r.endDate || r.endDate >= todayIso);
    const linkedTxs = state.transactions.filter((t) => t.status !== 'outstanding' && t.itineraryId === p.id);
    const actualSpent = linkedTxs.reduce((s, t) => s + (Number(t.total) || 0), 0);
    const limit = Math.max(0, Number(p.limit) || 0);
    const remText = limit > 0 ? ` (Sisa ${formatItineraryMoney(limit - actualSpent, resolvePlanCurrency(p))})` : '';
    const todayPrefix = isToday ? '★ [Hari Ini] ' : '';
    opts.push(`<option value="${escapeHtml(p.id)}">${escapeHtml(todayPrefix + (p.title || 'Tanpa Judul') + remText)}</option>`);
  });

  sel.innerHTML = opts.join('');
  const resolvedPlanId = selectedId && activePlans.some((p) => p.id === selectedId) ? selectedId : '';
  sel.value = resolvedPlanId;

  const isLinked = Boolean(resolvedPlanId);
  if (toggleEl) toggleEl.checked = isLinked;
  if (panelEl) panelEl.classList.toggle('hidden', !isLinked);
  $('quick-new-itin-box')?.classList.add('hidden');
  $('quick-new-agenda-box')?.classList.add('hidden');
  if ($('form-merchant')) $('form-merchant').dataset.fromItin = '';

  populateItineraryItemSelect(resolvedPlanId, selectedItemId);
}

function renderItineraryBudget(plan) {
  const totalCost = (plan.items || []).reduce((s, it) => s + Math.max(0, Number(it.cost) || 0), 0);
  const limit = Math.max(0, Number(plan.limit) || 0);
  const linkedTxs = state.transactions.filter((t) => t.status !== 'outstanding' && t.itineraryId === plan.id);
  const actualSpent = linkedTxs.reduce((s, t) => s + (Number(t.total) || 0), 0);
  const remaining = limit > 0 ? limit - actualSpent : 0;

  if ($('itinerary-max-budget')) $('itinerary-max-budget').textContent = limit > 0 ? formatRupiah(limit) : 'Tanpa Limit';
  if ($('itinerary-actual-spent')) $('itinerary-actual-spent').textContent = formatRupiah(actualSpent);
  const remEl = $('itinerary-remaining-budget');
  if (remEl) {
    remEl.textContent = limit > 0 ? (remaining < 0 ? `-${formatRupiah(Math.abs(remaining))}` : formatRupiah(remaining)) : '-';
    remEl.classList.toggle('over-limit', limit > 0 && remaining < 0);
  }

  const numbersEl = $('itinerary-budget-numbers');
  const fillEl = $('itinerary-progress-fill');
  const warnEl = $('itinerary-limit-warning');

  if (numbersEl) {
    numbersEl.textContent = limit > 0
      ? `${formatRupiah(totalCost)} / ${formatRupiah(limit)}`
      : formatRupiah(totalCost);
  }

  // Progress bar & warning cek pengeluaran aktual (struk) maupun estimasi rencana
  const effectiveUsed = actualSpent > 0 ? actualSpent : totalCost;
  const pct = limit > 0 ? Math.round((effectiveUsed / limit) * 100) : 0;
  if (fillEl) {
    fillEl.style.width = `${Math.min(100, pct)}%`;
    fillEl.classList.remove('warn', 'danger');
    if (limit > 0 && effectiveUsed > limit) fillEl.classList.add('danger');
    else if (limit > 0 && pct >= 80) fillEl.classList.add('warn');
  }

  if (warnEl) {
    warnEl.classList.remove('warn', 'danger');
    const basisLabel = actualSpent > 0 ? 'Pengeluaran struk aktual' : 'Estimasi rencana';
    if (limit > 0 && effectiveUsed > limit) {
      warnEl.textContent = `🚨 Melebihi Limit! ${basisLabel} melewati batas sebesar ${formatRupiah(effectiveUsed - limit)} (${pct}%).`;
      warnEl.classList.add('danger');
      warnEl.classList.remove('hidden');
    } else if (limit > 0 && pct >= 80) {
      warnEl.textContent = `⚠️ Mendekati Limit! ${basisLabel} sudah mencapai ${pct}% dari batas (sisa ${formatRupiah(limit - effectiveUsed)}).`;
      warnEl.classList.add('warn');
      warnEl.classList.remove('hidden');
    } else {
      warnEl.classList.add('hidden');
    }
  }

  const linkedBox = $('itinerary-linked-txs');
  if (linkedBox) {
    if (linkedTxs.length === 0) {
      linkedBox.classList.add('hidden');
      linkedBox.innerHTML = '';
    } else {
      linkedBox.classList.remove('hidden');
      linkedBox.innerHTML = `
        <div class="itin-linked-head">
          <strong>🧾 Struk Terhubung (${linkedTxs.length})</strong>
          <span>-${formatRupiah(actualSpent)}</span>
        </div>
        <ul class="itin-linked-list">
          ${linkedTxs.map((t) => `<li><span>${escapeHtml(t.merchant)} (${formatDateID(t.date)})</span><strong>${formatRupiah(t.total)}</strong></li>`).join('')}
        </ul>
      `;
    }
  }
}

function renderItineraryModal() {
  const selectEl = $('itinerary-plan-select');
  const titleInput = $('itinerary-title-input');
  const limitInput = $('itinerary-limit-input');
  const timelineEl = $('itinerary-timeline');
  const plan = getActiveItinerary();
  if (!plan) return;

  if (selectEl) {
    selectEl.innerHTML = itineraryPlans
      .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.title || 'Tanpa Judul')}</option>`)
      .join('');
    selectEl.value = plan.id;
  }

  if (titleInput) titleInput.value = plan.title || '';
  if (limitInput) limitInput.value = plan.limit > 0 ? formatNumberID(plan.limit) : '';

  renderItineraryBudget(plan);

  if (!timelineEl) return;
  const items = Array.isArray(plan.items) ? [...plan.items] : [];
  if (items.length === 0) {
    timelineEl.innerHTML = '<div class="itinerary-empty">Belum ada agenda. Tambahkan jadwal per hari dan jam di atas.</div>';
    return;
  }

  // Kelompokkan per hari, lalu urutkan berdasarkan jam
  const dayMap = new Map();
  items.forEach((it) => {
    const dayNum = Math.max(1, parseInt(it.day, 10) || 1);
    if (!dayMap.has(dayNum)) dayMap.set(dayNum, []);
    dayMap.get(dayNum).push(it);
  });

  const sortedDays = Array.from(dayMap.keys()).sort((a, b) => a - b);
  timelineEl.innerHTML = sortedDays
    .map((dayNum) => {
      const dayItems = dayMap.get(dayNum).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      const daySubtotal = dayItems.reduce((s, it) => s + Math.max(0, Number(it.cost) || 0), 0);
      const rowsHtml = dayItems
        .map((it) => `
          <div class="itin-row">
            <div class="itin-time-col">
              <span class="itin-time-badge">${escapeHtml(it.time || '00:00')}</span>
              <span class="itin-dot" aria-hidden="true"></span>
            </div>
            <div class="itin-card">
              <div class="itin-card-info">
                <strong>${escapeHtml(it.activity)}</strong>
                <span class="itin-cost">${it.cost > 0 ? formatRupiah(it.cost) : 'Gratis / Rp 0'}</span>
              </div>
              <button type="button" class="btn-del-itin-item" data-item-id="${escapeHtml(it.id)}" title="Hapus agenda" aria-label="Hapus agenda">&times;</button>
            </div>
          </div>
        `)
        .join('');

      return `
        <div class="itin-day-group">
          <div class="itin-day-header">
            <span class="itin-day-pill">Hari ${dayNum}</span>
            <span class="itin-day-subtotal">Subtotal: <strong>${formatRupiah(daySubtotal)}</strong></span>
          </div>
          <div class="itin-day-rows">${rowsHtml}</div>
        </div>
      `;
    })
    .join('');

  timelineEl.querySelectorAll('.btn-del-itin-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const itemId = btn.dataset.itemId;
      plan.items = (plan.items || []).filter((i) => i.id !== itemId);
      saveItineraries();
      renderItineraryModal();
    });
  });
}

function openItineraryModal() {
  loadItineraries();
  renderItineraryModal();
  openModal('modal-itinerary');
}

function bindItineraryEvents() {
  $('itinerary-plan-select')?.addEventListener('change', (e) => {
    activeItineraryId = e.target.value;
    renderItineraryModal();
  });

  $('btn-itinerary-new')?.addEventListener('click', () => {
    const nextPlan = {
      id: `itin_${Date.now()}`,
      title: `Rencana #${itineraryPlans.length + 1}`,
      limit: 2000000,
      items: [],
    };
    itineraryPlans.push(nextPlan);
    activeItineraryId = nextPlan.id;
    saveItineraries();
    renderItineraryModal();
  });

  $('btn-itinerary-delete-plan')?.addEventListener('click', () => {
    if (itineraryPlans.length <= 1) {
      const plan = getActiveItinerary();
      plan.items = [];
      saveItineraries();
      renderItineraryModal();
      showToast('Agenda rencana dikosongkan.', 'info');
      return;
    }
    itineraryPlans = itineraryPlans.filter((p) => p.id !== activeItineraryId);
    activeItineraryId = itineraryPlans[0].id;
    saveItineraries();
    renderItineraryModal();
    showToast('Rencana itinerary dihapus.', 'info');
  });

  $('itinerary-title-input')?.addEventListener('input', (e) => {
    const plan = getActiveItinerary();
    if (!plan) return;
    plan.title = e.target.value;
    saveItineraries();
    const opt = $('itinerary-plan-select')?.querySelector(`option[value="${plan.id}"]`);
    if (opt) opt.textContent = plan.title || 'Tanpa Judul';
  });

  const limitInput = $('itinerary-limit-input');
  if (limitInput) {
    bindCurrencyInput(limitInput, (val) => {
      const plan = getActiveItinerary();
      if (!plan) return;
      plan.limit = val;
      saveItineraries();
      renderItineraryBudget(plan);
    });
  }

  const costInput = $('itin-cost');
  if (costInput) bindCurrencyInput(costInput);

  $('itinerary-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const plan = getActiveItinerary();
    if (!plan) return;
    const day = Math.max(1, parseInt($('itin-day')?.value, 10) || 1);
    const time = $('itin-time')?.value || '09:00';
    const activity = ($('itin-activity')?.value || '').trim();
    const cost = parseRupiahInput($('itin-cost')?.value);
    if (!activity) return;

    plan.items = Array.isArray(plan.items) ? plan.items : [];
    plan.items.push({
      id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      day,
      time,
      activity,
      cost,
    });
    saveItineraries();
    if ($('itin-activity')) $('itin-activity').value = '';
    if ($('itin-cost')) $('itin-cost').value = '';
    renderItineraryModal();
  });
}

// ============================================================
// Merchant History, Confirmation & Visit Stats (v1.1)
// ============================================================

function getMerchantStorageKey() {
  const uname = state.auth?.user?.username;
  return uname ? `${STORAGE_KEYS.MERCHANTS}_${uname}` : STORAGE_KEYS.MERCHANTS;
}

function loadSavedMerchants() {
  try {
    const raw = localStorage.getItem(getMerchantStorageKey());
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((m) => typeof m === 'string' && m.trim()) : [];
  } catch {
    return [];
  }
}

function saveMerchantName(name) {
  const clean = String(name || '').trim();
  if (!clean) return;
  const list = loadSavedMerchants();
  const key = clean.toLowerCase();
  const filtered = list.filter((m) => m.toLowerCase() !== key);
  filtered.unshift(clean);
  try {
    localStorage.setItem(getMerchantStorageKey(), JSON.stringify(filtered.slice(0, 200)));
  } catch { }
}

let dashMerchantGroupMode = 'all';
let dashMerchantSortMode = 'spent';
let dashMerchantSortDir = 'desc';

function renderMerchantSummaryBox(sumEl, allStats) {
  if (!sumEl) return;
  const lang = getSavedLang();
  const totalVisits = allStats.reduce((s, m) => s + m.visits, 0);
  const totalAllSpent = allStats.reduce((s, m) => s + m.totalSpent, 0);
  const lblMerchant = lang === 'en' ? 'Total Merchants' : 'Total Toko';
  const lblVisit = lang === 'en' ? 'Total Visits' : 'Total Visit';
  const lblAmount = lang === 'en' ? 'Total Amount' : 'Total Amount';
  const storeUnit = lang === 'en' ? (allStats.length === 1 ? 'Store' : 'Stores') : 'Toko';
  sumEl.innerHTML = `
    <div class="merchant-summary-stat tone-teal">
      <span class="merchant-summary-ico" aria-hidden="true">🏪</span>
      <div class="merchant-summary-text"><span>${lblMerchant}</span><strong>${allStats.length} ${storeUnit}</strong></div>
    </div>
    <div class="merchant-summary-stat tone-sky">
      <span class="merchant-summary-ico" aria-hidden="true">👣</span>
      <div class="merchant-summary-text"><span>${lblVisit}</span><strong>${totalVisits}x</strong></div>
    </div>
    <div class="merchant-summary-stat tone-amber">
      <span class="merchant-summary-ico" aria-hidden="true">💰</span>
      <div class="merchant-summary-text"><span>${lblAmount}</span><strong>${formatRupiah(totalAllSpent)}</strong></div>
    </div>
  `;
}

function renderMerchantCardsInto(listEl, filtered) {
  listEl.innerHTML = filtered
    .map((m, idx) => {
      const mKey = m.name.trim().toLowerCase();
      const isExpanded = expandedMerchantKeys.has(mKey);
      const avg = m.visits > 0 ? Math.round(m.totalSpent / m.visits) : 0;
      const rankNum = Number(m.rank) || idx + 1;
      const rankBadge = rankNum <= 3 ? `<span class="merchant-rank-badge top-${rankNum}">#${rankNum}</span>` : `<span class="merchant-rank-badge">#${rankNum}</span>`;
      const rankCardClass = rankNum <= 3 ? ` rank-${rankNum}` : '';
      const visitsSorted = [...(m.txs || [])].sort((a, b) => (b.date || '').localeCompare(a.date || '') || Number(b.id || 0) - Number(a.id || 0));
      const visitsHtml = visitsSorted
        .map((tx) => {
          const items = Array.isArray(tx.items)
            ? tx.items.filter((i) => (i.name || '').trim() !== '' || (Number(i.price) || 0) > 0)
            : [];
          const itemsHtml = items.length > 0
            ? `<ul class="merchant-visit-items">${items
                .map((it) => {
                  const qtyPrefix = Number(it.qty) > 1 ? `${Number(it.qty)}x ` : '';
                  const itemPrice = Math.max(0, Number(it.price) || 0);
                  return `<li class="merchant-visit-item-row"><span>${qtyPrefix}${escapeHtml((it.name || 'Item').trim())}</span><strong>${itemPrice > 0 ? formatRupiah(itemPrice) : '-'}</strong></li>`;
                })
                .join('')}</ul>`
            : `<div class="merchant-visit-empty muted">${tx.notes ? escapeHtml(tx.notes) : 'Tidak ada rincian item tercatat.'}</div>`;
          return `
            <div class="merchant-visit-row">
              <div class="merchant-visit-head">
                <span class="merchant-visit-date">📅 ${tx.date ? formatDateID(tx.date) : '-'}</span>
                <strong class="merchant-visit-total">${formatRupiah(Math.max(0, Number(tx.total) || 0))}</strong>
              </div>
              ${itemsHtml}
            </div>
          `;
        })
        .join('');
      return `
        <div class="merchant-stat-card is-clickable${rankCardClass}${isExpanded ? ' expanded' : ''}" data-merchant-key="${escapeHtml(mKey)}" role="button" tabindex="0" aria-expanded="${isExpanded}">
          <div class="merchant-stat-top">
            <div style="display:flex;align-items:center;gap:10px;">
              ${rankBadge}
              <div>
                <strong>${escapeHtml(m.name)}</strong>
                <small class="muted">Terakhir: ${m.lastDate ? formatDateID(m.lastDate) : '-'}</small>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="merchant-visit-badge">${m.visits}x Visit</span>
              <span class="merchant-expand-chevron" aria-hidden="true">▾</span>
            </div>
          </div>
          <div class="merchant-stat-bottom">
            <span>Total Habis: <strong>${formatRupiah(m.totalSpent)}</strong></span>
            <span class="muted">Rata-rata: ${formatRupiah(avg)}</span>
          </div>
          <div class="merchant-visits-detail">${visitsHtml}</div>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('.merchant-stat-card[data-merchant-key]').forEach((card) => {
    const toggle = () => {
      const key = card.dataset.merchantKey || '';
      if (!key) return;
      const next = !card.classList.contains('expanded');
      card.classList.toggle('expanded', next);
      card.setAttribute('aria-expanded', String(next));
      if (next) expandedMerchantKeys.add(key);
      else expandedMerchantKeys.delete(key);
    };
    card.addEventListener('click', toggle);
    card.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        toggle();
      }
    });
  });
}

function renderDashboardTopMerchants() {
  const listEl = $('dashboard-top-merchants-list');
  const sumEl = $('dash-merchant-summary');
  if (!listEl) return;
  const lang = getSavedLang();
  const dict = I18N[lang] || I18N.id;

  const sortLabel = $('dash-msort-label');
  const spentBtn = $('btn-dash-msort-spent');
  const visitsBtn = $('btn-dash-msort-visits');
  const arrowFor = (mode) => (dashMerchantSortMode === mode ? (dashMerchantSortDir === 'asc' ? '↑' : '↓') : '↕');
  const spentTxt = lang === 'ja' ? '合計金額' : lang === 'zh' ? '总金额' : lang === 'ko' ? '총 금액' : lang === 'es' ? 'Monto Total' : 'Total Amount';
  const visitsTxt = lang === 'ja' ? '来店回数' : lang === 'zh' ? '到访次数' : lang === 'ko' ? '방문 횟수' : lang === 'es' ? 'Total Visitas' : 'Total Visit';
  const dirHint = dashMerchantSortDir === 'asc'
    ? (lang === 'en' ? 'lowest → highest' : 'terkecil → terbesar')
    : (lang === 'en' ? 'highest → lowest' : 'terbesar → terkecil');
  if (sortLabel) sortLabel.textContent = `${lang === 'en' ? '↕ Sort list' : '↕ Urutkan daftar'} (${dirHint}):`;
  if (spentBtn) {
    spentBtn.textContent = `${arrowFor('spent')} ${spentTxt}`;
    spentBtn.title = lang === 'en' ? 'Click again to reverse order' : 'Klik lagi untuk membalik urutan';
  }
  if (visitsBtn) {
    visitsBtn.textContent = `${arrowFor('visits')} ${visitsTxt}`;
    visitsBtn.title = lang === 'en' ? 'Click again to reverse order' : 'Klik lagi untuk membalik urutan';
  }

  const nowYm = getCurrentMonth();
  const period = dashMerchantGroupMode === 'year'
    ? nowYm.slice(0, 4)
    : (dashMerchantGroupMode === 'month' ? nowYm : '');
  const rankedDesc = computeMerchantStats({ mode: dashMerchantGroupMode, period })
    .filter((m) => m.visits > 0)
    .sort((a, b) => (
      dashMerchantSortMode === 'visits'
        ? (b.visits - a.visits || b.totalSpent - a.totalSpent)
        : (b.totalSpent - a.totalSpent || b.visits - a.visits)
    ))
    .map((m, i) => ({ ...m, rank: i + 1 }));
  const allStats = dashMerchantSortDir === 'asc' ? [...rankedDesc].reverse() : rankedDesc;

  renderMerchantSummaryBox(sumEl, allStats);

  const q = String($('dash-merchant-search')?.value || '').trim().toLowerCase();
  const filtered = q ? allStats.filter((m) => m.name.toLowerCase().includes(q)) : allStats;

  if (filtered.length === 0) {
    listEl.innerHTML = `<p class="muted" style="font-size:0.82rem;margin:4px 0;">${escapeHtml(dict.noMerchantData)}</p>`;
    return;
  }

  renderMerchantCardsInto(listEl, filtered);
}

let dashItinSelectedDay = {};

function renderDashboardItineraryCard() {
  const card = $('dashboard-itinerary-card');
  const body = $('dashboard-itinerary-body');
  if (!card || !body) return;

  loadItineraries();
  // Tampilkan hanya itinerary aktif (belum lewat) yang berisi agenda atau struk terhubung
  const activePlans = itineraryPlans.filter((p) => {
    if (isItineraryExpired(p)) return false;
    const hasItems = Array.isArray(p.items) && p.items.length > 0;
    const hasLinked = state.transactions.some((t) => t.status !== 'outstanding' && t.itineraryId === p.id);
    return hasItems || hasLinked;
  });

  card.classList.remove('hidden');
  if (activePlans.length === 0) {
    const dict = I18N[getSavedLang()] || I18N.id;
    body.innerHTML = `<p class="muted" style="font-size:0.82rem;margin:4px 0;">${escapeHtml(dict.emptyItineraryDash)}</p>`;
    return;
  }
  const lang = getSavedLang();
  const itinL = {
    en: { day: (d) => `Day ${d}`, sub: (d) => `Day ${d} Subtotal`, left: 'Left', linked: 'linked receipts', budget: 'Budget', spent: 'Spent', agenda: 'agenda' },
    id: { day: (d) => `Hari ${d}`, sub: (d) => `Subtotal Hari ${d}`, left: 'Sisa', linked: 'struk terhubung', budget: 'Anggaran', spent: 'Terpakai', agenda: 'agenda' },
    ja: { day: (d) => `${d}日目`, sub: (d) => `${d}日目の小計`, left: '残り', linked: '件のレシート', budget: '予算', spent: '使用済み', agenda: '件の予定' },
    es: { day: (d) => `Día ${d}`, sub: (d) => `Subtotal Día ${d}`, left: 'Resta', linked: 'recibos vinculados', budget: 'Presupuesto', spent: 'Gastado', agenda: 'actividades' },
    ko: { day: (d) => `${d}일차`, sub: (d) => `${d}일차 소계`, left: '남은 예산', linked: '연결된 영수증', budget: '예산', spent: '사용됨', agenda: '일정' },
    zh: { day: (d) => `第 ${d} 天`, sub: (d) => `第 ${d} 天小计`, left: '剩余', linked: '张关联小票', budget: '预算', spent: '已花费', agenda: '项日程' },
  }[lang] || { day: (d) => `Day ${d}`, sub: (d) => `Day ${d} Subtotal`, left: 'Left', linked: 'linked receipts', budget: 'Budget', spent: 'Spent', agenda: 'agenda' };
  body.innerHTML = activePlans
    .slice(0, 3)
    .map((plan) => {
      const planCurrency = resolvePlanCurrency(plan);
      const curMeta = getCurrencyMeta(planCurrency);
      const fmtMoney = (n) => formatItineraryMoney(n, planCurrency);
      const limit = Math.max(0, Number(plan.limit) || 0);
      const linked = state.transactions.filter((t) => t.status !== 'outstanding' && t.itineraryId === plan.id);
      const linkedActual = linked.reduce((s, t) => s + (Number(t.total) || 0), 0);
      const allItems = Array.isArray(plan.items) ? plan.items : [];
      const actual = linkedActual + computeConfirmedAgendaActual(allItems);
      const used = actual;
      const remaining = limit > 0 ? limit - actual : 0;
      const pct = limit > 0 ? Math.round((actual / limit) * 100) : 0;
      const barClass = limit > 0 && actual > limit ? 'danger' : (limit > 0 && pct >= 80 ? 'warn' : '');

      const days = [...new Set(allItems.map((it) => Number(it.day) || 1))].sort((a, b) => a - b);
      const activeDay = days.includes(dashItinSelectedDay[plan.id]) ? dashItinSelectedDay[plan.id] : (days[0] || 1);
      if (days.length > 0) dashItinSelectedDay[plan.id] = activeDay;

      const dayTabsHtml = days.length > 1
        ? `<div class="dash-itin-day-tabs" role="tablist">
            ${days
              .map(
                (d) => `<button type="button" class="dash-itin-day-tab${d === activeDay ? ' active' : ''}" data-plan-id="${escapeHtml(plan.id)}" data-day="${d}">${itinL.day(d)}</button>`
              )
              .join('')}
          </div>`
        : '';

      const dayItems = allItems
        .filter((it) => (Number(it.day) || 1) === activeDay)
        .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      const daySubtotal = dayItems.reduce((s, it) => {
        if (it.confirmed === 'edited') return s + (Number(it.actualCost) || 0);
        return s + (Number(it.cost ?? it.planCost) || 0);
      }, 0);

      const agendaHtml = dayItems.length > 0
        ? `<div class="dash-itin-agenda-list">
            ${dayItems
              .map((it) => {
                const displayCost = it.confirmed === 'edited' ? Number(it.actualCost) || 0 : Number(it.cost ?? it.planCost) || 0;
                const statusTag = it.confirmed === 'match'
                  ? `<span class="itin-actual-badge is-match">✓</span>`
                  : (it.confirmed === 'edited' ? `<span class="itin-actual-badge is-edited">Aktual</span>` : '');
                const labelText = it.activity || it.name || '-';
                const timePrefix = it.time ? `${escapeHtml(it.time)} — ` : '';
                return `
              <div class="dash-itin-agenda-row" data-plan-id="${escapeHtml(plan.id)}" data-item-id="${escapeHtml(it.id)}">
                <span style="min-width:0;flex:1;">• ${timePrefix}${escapeHtml(labelText)} ${statusTag}</span>
                <span class="dash-itin-confirm-group">
                  <strong>${displayCost > 0 ? fmtMoney(displayCost) : '-'}</strong>
                  <button type="button" class="itin-mini-btn${it.confirmed === 'match' ? ' active' : ''}" data-dash-itin-match="${escapeHtml(plan.id)}" data-item-id="${escapeHtml(it.id)}" title="${lang === 'en' ? 'Matches Plan' : 'Sesuai Plan'}">✓</button>
                  <button type="button" class="itin-mini-btn${it.confirmed === 'edited' ? ' active' : ''}" data-dash-itin-edit="${escapeHtml(plan.id)}" data-item-id="${escapeHtml(it.id)}" data-cur="${escapeHtml(curMeta.symbol.trim())}" title="${lang === 'en' ? 'Edit Actual' : 'Ubah Aktual'}">✎</button>
                </span>
              </div>`;
              })
              .join('')}
            <div class="dash-itin-day-subtotal">
              <span>${itinL.sub(activeDay)}</span>
              <strong>${fmtMoney(daySubtotal)}</strong>
            </div>
          </div>`
        : '';
      return `
        <div class="dash-itin-item">
          <div class="dash-itin-head">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <strong>${escapeHtml(plan.title || 'Plan')}</strong>
              <span class="dash-itin-group-pill">${escapeHtml(planCurrency)}</span>
              ${plan.groupName ? `<span class="dash-itin-group-pill">👥 ${escapeHtml(plan.groupName)}</span>` : ''}
            </div>
            <span class="${remaining < 0 ? 'over-limit' : ''}">${limit > 0 ? `${itinL.left} ${remaining < 0 ? '-' : ''}${fmtMoney(Math.abs(remaining))}` : fmtMoney(used)}</span>
          </div>
          <div class="itinerary-progress-track">
            <div class="itinerary-progress-fill ${barClass}" style="width:${Math.min(100, pct)}%"></div>
          </div>
          <div class="dash-itin-meta">
            <span>${allItems.length} ${itinL.agenda} • ${linked.length} ${itinL.linked}</span>
            <span>${limit > 0 ? `${itinL.budget}: ${fmtMoney(limit)} • ${itinL.spent}: ${fmtMoney(actual)}` : ''}</span>
          </div>
          ${dayTabsHtml}
          ${agendaHtml}
        </div>
      `;
    })
    .join('');

  const syncItinsRemote = () => {
    saveItineraries();
    if (state.auth?.token) {
      fetch('/api/itineraries', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.auth.token}` },
        body: JSON.stringify({ itineraries: itineraryPlans }),
      }).catch(() => {});
    }
  };

  body.querySelectorAll('[data-dash-itin-match]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const planId = btn.getAttribute('data-dash-itin-match');
      const itemId = btn.getAttribute('data-item-id');
      const plan = itineraryPlans.find((p) => p.id === planId);
      const item = plan?.items?.find((i) => i.id === itemId);
      if (!item) return;
      if (item.confirmed === 'match') {
        delete item.confirmed;
        delete item.actualCost;
        syncItinsRemote();
        showToast('Konfirmasi biaya agenda dibatalkan.', 'info');
      } else {
        item.confirmed = 'match';
        item.actualCost = Number(item.cost) || 0;
        syncItinsRemote();
        showToast('Biaya agenda dikonfirmasi sesuai plan.', 'success');
      }
    });
  });

  body.querySelectorAll('[data-dash-itin-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const planId = btn.getAttribute('data-dash-itin-edit');
      const itemId = btn.getAttribute('data-item-id');
      const plan = itineraryPlans.find((p) => p.id === planId);
      const item = plan?.items?.find((i) => i.id === itemId);
      if (!plan || !item) return;

      const planCurrency = resolvePlanCurrency(plan);
      const curMeta = getCurrencyMeta(planCurrency);
      const modalEl = $('modal-itin-actual');
      const nameInputEl = $('itin-actual-name-input');
      const inputEl = $('itin-actual-input');
      if (!modalEl || !inputEl) return;

      modalEl.dataset.planId = planId;
      modalEl.dataset.itemId = itemId;
      modalEl.dataset.currency = planCurrency;

      if ($('itin-actual-activity-name')) $('itin-actual-activity-name').textContent = item.activity || '-';
      if ($('itin-actual-plan-cost')) $('itin-actual-plan-cost').textContent = `Plan: ${formatItineraryMoney(item.cost || 0, planCurrency)}`;
      if ($('itin-actual-input-label')) $('itin-actual-input-label').textContent = `Biaya Aktual (${planCurrency})`;
      if (nameInputEl) nameInputEl.value = item.activity || '';

      const seedVal = item.confirmed === 'edited' ? Number(item.actualCost) || 0 : Number(item.cost) || 0;
      inputEl.value = seedVal > 0 ? formatItineraryMoney(seedVal, planCurrency) : `${curMeta.symbol.trim()} 0`;
      openModal('modal-itin-actual');
      setTimeout(() => {
        inputEl.focus();
        const len = inputEl.value.length;
        inputEl.setSelectionRange(len, len);
      }, 60);
    });
  });

  if (!$('itin-actual-form')?.dataset.bound) {
    const formEl = $('itin-actual-form');
    const nameInputEl = $('itin-actual-name-input');
    const inputEl = $('itin-actual-input');
    const matchBtn = $('btn-itin-actual-match');
    if (formEl) {
      formEl.dataset.bound = '1';
      inputEl?.addEventListener('input', (e) => {
        const cur = $('modal-itin-actual')?.dataset.currency || 'IDR';
        const n = Math.max(0, parseInt(String(e.target.value).replace(/[^\d]/g, ''), 10) || 0);
        e.target.value = formatItineraryMoney(n, cur);
      });
      matchBtn?.addEventListener('click', () => {
        const modalEl = $('modal-itin-actual');
        const plan = itineraryPlans.find((p) => p.id === modalEl?.dataset.planId);
        const item = plan?.items?.find((i) => i.id === modalEl?.dataset.itemId);
        if (!item) return;
        const nextName = String(nameInputEl?.value || '').trim();
        if (nextName) item.activity = nextName;
        item.confirmed = 'match';
        item.actualCost = Number(item.cost) || 0;
        closeModal('modal-itin-actual');
        syncItinsRemote();
        showToast('Biaya agenda dikonfirmasi sesuai plan.', 'success');
      });
      formEl.addEventListener('submit', (e) => {
        e.preventDefault();
        const modalEl = $('modal-itin-actual');
        const plan = itineraryPlans.find((p) => p.id === modalEl?.dataset.planId);
        const item = plan?.items?.find((i) => i.id === modalEl?.dataset.itemId);
        if (!item) return;
        const nextName = String(nameInputEl?.value || '').trim();
        if (nextName) item.activity = nextName;
        const num = Math.max(0, parseInt(String(inputEl?.value || '').replace(/[^\d]/g, ''), 10) || 0);
        item.confirmed = 'edited';
        item.actualCost = num;
        closeModal('modal-itin-actual');
        syncItinsRemote();
        showToast('Agenda & biaya aktual diperbarui.', 'success');
      });
    }
  }
}

let merchantGroupMode = 'all';
let merchantGroupPeriod = '';
const expandedMerchantKeys = new Set();

function computeMerchantStats({ mode = 'all', period = '' } = {}) {
  const map = new Map();
  if (mode === 'all') {
    const saved = loadSavedMerchants();
    saved.forEach((name) => {
      const k = name.trim().toLowerCase();
      if (!map.has(k)) {
        map.set(k, { name: name.trim(), visits: 0, totalSpent: 0, lastDate: '', txs: [] });
      }
    });
  }

  state.transactions.forEach((t) => {
    if (t.status === 'outstanding') return;
    if (mode !== 'all' && period) {
      if (!(t.date || '').startsWith(period)) return;
    }
    const rawName = String(t.merchant || '').trim();
    if (!rawName) return;
    const k = rawName.toLowerCase();
    if (!map.has(k)) {
      map.set(k, { name: rawName, visits: 0, totalSpent: 0, lastDate: '', txs: [] });
    }
    const entry = map.get(k);
    entry.visits += 1;
    entry.totalSpent += Math.max(0, Number(t.total) || 0);
    entry.txs.push(t);
    if (!entry.lastDate || (t.date || '') > entry.lastDate) {
      entry.lastDate = t.date || '';
      entry.name = rawName;
    }
  });

  return Array.from(map.values()).sort((a, b) => b.visits - a.visits || b.totalSpent - a.totalSpent);
}

function syncMerchantPeriodOptions() {
  const sel = $('merchant-group-period');
  if (!sel) return;
  if (merchantGroupMode === 'all') {
    sel.classList.add('hidden');
    merchantGroupPeriod = '';
    return;
  }

  const periods = new Set();
  const nowYm = getCurrentMonth();
  const nowY = nowYm.slice(0, 4);
  periods.add(merchantGroupMode === 'year' ? nowY : nowYm);

  state.transactions.forEach((t) => {
    if (t.status === 'outstanding' || !t.date) return;
    const p = merchantGroupMode === 'year' ? t.date.slice(0, 4) : t.date.slice(0, 7);
    if (p) periods.add(p);
  });

  const sorted = Array.from(periods).sort((a, b) => b.localeCompare(a));
  if (!sorted.includes(merchantGroupPeriod)) {
    merchantGroupPeriod = sorted[0] || '';
  }

  sel.innerHTML = sorted
    .map((p) => `<option value="${escapeHtml(p)}">${merchantGroupMode === 'year' ? `Tahun ${escapeHtml(p)}` : escapeHtml(formatMonthLabel(p))}</option>`)
    .join('');
  sel.value = merchantGroupPeriod;
  sel.classList.remove('hidden');
}

function findSimilarMerchants(query) {
  const q = String(query || '').trim().toLowerCase();
  const stats = computeMerchantStats().filter((m) => m.visits > 0);
  if (!q) return stats.slice(0, 5);
  const words = q.split(/\s+/).filter((w) => w.length >= 2);
  return stats
    .filter((m) => {
      const target = m.name.toLowerCase();
      if (target.includes(q) || q.includes(target)) return true;
      return words.some((w) => target.includes(w));
    })
    .sort((a, b) => {
      const aExact = a.name.toLowerCase() === q ? 1 : 0;
      const bExact = b.name.toLowerCase() === q ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      const aStarts = a.name.toLowerCase().startsWith(q) ? 1 : 0;
      const bStarts = b.name.toLowerCase().startsWith(q) ? 1 : 0;
      return bStarts - aStarts || b.visits - a.visits;
    })
    .slice(0, 5);
}

function syncMerchantDatalist() {
  const dl = $('merchant-history-list');
  if (!dl) return;
  const stats = computeMerchantStats();
  dl.innerHTML = stats
    .map((m) => `<option value="${escapeHtml(m.name)}">${m.visits > 0 ? `${m.visits}x visit • ${formatRupiah(m.totalSpent)}` : ''}</option>`)
    .join('');
}

function updateMerchantVisitHint(merchantName, showSuggest = false) {
  const hintEl = $('merchant-visit-hint');
  const chipsEl = $('merchant-suggest-chips');
  const clean = String(merchantName || '').trim();
  const stats = computeMerchantStats();
  const exact = clean ? stats.find((m) => m.name.toLowerCase() === clean.toLowerCase()) : null;

  if (hintEl) {
    if (exact && exact.visits > 0) {
      hintEl.textContent = `📍 Pernah dikunjungi ${exact.visits}x • Total belanja: ${formatRupiah(exact.totalSpent)}`;
      hintEl.classList.remove('hidden');
    } else if (clean) {
      hintEl.textContent = '✨ Merchant baru (akan disimpan ke riwayat kunjungan Anda)';
      hintEl.classList.remove('hidden');
    } else {
      hintEl.classList.add('hidden');
    }
  }

  if (chipsEl) {
    const similar = showSuggest ? findSimilarMerchants(clean) : [];
    if (showSuggest && similar.length > 0) {
      chipsEl.innerHTML = similar
        .map((m) => `
          <button type="button" class="merchant-chip merchant-auto-opt" data-merchant="${escapeHtml(m.name)}" role="option">
            <span>🏪 ${escapeHtml(m.name)}</span>
            <small class="muted">${m.visits}x • ${formatRupiah(m.totalSpent)}</small>
          </button>
        `)
        .join('');
      chipsEl.classList.remove('hidden');
      chipsEl.querySelectorAll('.merchant-chip').forEach((chip) => {
        chip.addEventListener('mousedown', (ev) => ev.preventDefault());
        chip.addEventListener('click', () => {
          const val = chip.dataset.merchant || '';
          if ($('form-merchant')) {
            $('form-merchant').value = val;
            updateMerchantVisitHint(val, false);
          }
          chipsEl.classList.add('hidden');
        });
      });
    } else {
      chipsEl.innerHTML = '';
      chipsEl.classList.add('hidden');
    }
  }
}

function renderMerchantsModal(searchQuery = '') {
  const sumEl = $('merchant-stats-summary');
  const listEl = $('merchant-stats-list');
  if (!listEl) return;

  const allStats = computeMerchantStats({
    mode: merchantGroupMode,
    period: merchantGroupPeriod,
  }).filter((m) => m.visits > 0);
  const q = String(searchQuery || '').trim().toLowerCase();
  const filtered = q ? allStats.filter((m) => m.name.toLowerCase().includes(q)) : allStats;

  renderMerchantSummaryBox(sumEl, allStats);

  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="itinerary-empty">Belum ada data kunjungan merchant pada periode ini.</div>';
    return;
  }

  renderMerchantCardsInto(listEl, filtered);
}

function openMerchantsModal() {
  expandedMerchantKeys.clear();
  if ($('merchant-stats-search')) $('merchant-stats-search').value = '';
  syncMerchantPeriodOptions();
  renderMerchantsModal('');
  openModal('modal-merchants');
}

async function handleBatchScanSubmit(e) {
  e.preventDefault();
  const listEl = $('batch-scan-list');
  const saveBtn = $('btn-batch-save-all');
  if (!listEl || batchScanItems.length === 0) return;

  const newTxs = [];
  const nowBase = Date.now();

  for (let idx = 0; idx < batchScanItems.length; idx += 1) {
    const src = batchScanItems[idx];
    const merchant = (listEl.querySelector(`.batch-merchant-input[data-batch-idx="${idx}"]`)?.value || '').trim();
    const date = listEl.querySelector(`.batch-date-input[data-batch-idx="${idx}"]`)?.value || getTodayDate();
    const category = listEl.querySelector(`.batch-cat-input[data-batch-idx="${idx}"]`)?.value || 'Daily Needs';
    const total = parseRupiahInput(listEl.querySelector(`.batch-total-input[data-batch-idx="${idx}"]`)?.value);
    const itineraryId = listEl.querySelector(`.batch-itin-input[data-batch-idx="${idx}"]`)?.value || '';
    const reimburse = Boolean(listEl.querySelector(`.batch-reimburse-input[data-batch-idx="${idx}"]`)?.checked);

    if (!merchant || total <= 0) {
      batchCarouselIndex = idx;
      updateBatchCarouselSlide(listEl);
      showToast(`Struk #${idx + 1}: Nama merchant dan total (> 0) wajib diisi.`, 'error');
      return;
    }

    saveMerchantName(merchant);
    const items = Array.isArray(src.items) && src.items.length > 0
      ? src.items
      : [{ name: `Belanja ${merchant}`, qty: 1, price: total, owner: '' }];

    newTxs.push({
      id: `cs_${nowBase}_${idx}`,
      merchant,
      date,
      category,
      total,
      tax: Math.max(0, Number(src.tax) || 0),
      service: Math.max(0, Number(src.service) || 0),
      paymentMethod: src.paymentMethod || 'QRIS',
      items,
      location: '',
      notes: src.notes || '',
      reimburse,
      reimburseStatus: 'pending',
      itineraryId,
      status: 'expense',
      sharedBy: '',
      sourceTxId: '',
      splitDetails: [],
      thumb: src.thumb || '',
      synced: false,
      createdAt: nowBase + idx,
    });
  }

  if (saveBtn) saveBtn.disabled = true;
  try {
    state.transactions = [...newTxs, ...state.transactions];
    if (newTxs[0]?.date) {
      state.selectedPeriod = newTxs[0].date.slice(0, 7);
      state.selectedMonth = state.selectedPeriod;
    }
    saveTransactions();
    closeModal('modal-batch-scan');
    batchScanItems = [];
    renderAll();

    await syncTransactionsToDb(newTxs);
    if (isPremiumUser() && state.settings.autoSync && state.settings.sheetUrl.trim()) {
      await syncAllPending();
    } else {
      showToast(`${newTxs.length} struk berhasil disimpan sekaligus!`, 'success');
    }
  } catch (err) {
    showToast(err.message || 'Gagal menyimpan beberapa struk.', 'error');
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

// ============================================================
// Social Share & Nearby Menu Finder (v1.1)
// ============================================================

let socialUserCoords = null;

const SAMPLE_NEARBY_MENUS = [
  { resto: 'Nasi Goreng Kambing Kebon Sirih', menu: 'Nasi Goreng Kambing', cat: 'makanan', price: 42000, rating: 4.8, distanceKm: 1.2 },
  { resto: 'Warung Mbah Jingkrak', menu: 'Nasi Goreng Kampung Spesial', cat: 'makanan', price: 28000, rating: 4.7, distanceKm: 0.7 },
  { resto: 'Solaria Resto', menu: 'Nasi Goreng Seafood', cat: 'makanan', price: 46000, rating: 4.5, distanceKm: 1.8 },
  { resto: 'Nasi Goreng Mafia', menu: 'Nasi Goreng Triad Pedas', cat: 'makanan', price: 24000, rating: 4.6, distanceKm: 0.9 },
  { resto: 'Kopi Kenangan', menu: 'Kopi Kenangan Mantan', cat: 'kopi', price: 24000, rating: 4.7, distanceKm: 0.5 },
  { resto: 'Fore Coffee', menu: 'Butterscotch Sea Salt Latte', cat: 'kopi', price: 35000, rating: 4.8, distanceKm: 1.1 },
  { resto: 'Bakso Boedjangan', menu: 'Bakso Urat Spesial', cat: 'makanan', price: 32000, rating: 4.6, distanceKm: 1.4 },
  { resto: 'Mixue Ice Cream', menu: 'Boba Sundae & Tea', cat: 'dessert', price: 18000, rating: 4.6, distanceKm: 0.6 },
];

function parseLatLng(str) {
  const m = String(str || '').match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
  if (!m) return null;
  return { lat: Number(m[1]), lng: Number(m[2]) };
}

function calcDistanceKm(a, b) {
  if (!a || !b) return null;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)) * 10) / 10;
}

function getSocialRestoResults() {
  const cat = $('social-hashtag-cat')?.value || 'makanan';
  const query = ($('social-menu-query')?.value || '').trim().toLowerCase();
  const sortBy = $('social-sort-by')?.value || 'rating-desc';
  const locText = ($('social-location-input')?.value || '').trim();
  const results = [];

  // 1. Cari dari riwayat struk user yang memiliki item cocok
  state.transactions.forEach((tx) => {
    if (tx.status === 'outstanding') return;
    const matchedItem = (tx.items || []).find((it) => !query || (it.name || '').toLowerCase().includes(query));
    const merchantMatch = query && (tx.merchant || '').toLowerCase().includes(query);
    if (!matchedItem && !merchantMatch) return;
    const txCoords = parseLatLng(tx.location);
    const dist = socialUserCoords && txCoords ? calcDistanceKm(socialUserCoords, txCoords) : null;
    results.push({
      resto: tx.merchant,
      menu: matchedItem ? matchedItem.name : (query || tx.merchant),
      price: matchedItem ? Math.max(0, Number(matchedItem.price) || Number(tx.total) || 0) : Math.max(0, Number(tx.total) || 0),
      rating: 4.9,
      distanceKm: dist,
      source: 'Riwayat Struk Anda',
      mapsUrl: tx.location ? buildGoogleMapsUrl(tx.location) : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${tx.merchant} ${locText}`.trim())}`,
    });
  });

  // 2. Tambahkan rekomendasi terdekat yang cocok dengan query / kategori
  SAMPLE_NEARBY_MENUS.forEach((s) => {
    const matchQuery = !query || s.menu.toLowerCase().includes(query) || s.resto.toLowerCase().includes(query);
    const matchCat = !query ? s.cat === cat : true;
    if (matchQuery && matchCat) {
      results.push({
        resto: s.resto,
        menu: s.menu,
        price: s.price,
        rating: s.rating,
        distanceKm: s.distanceKm,
        source: locText ? `Dekat ${locText}` : 'Rekomendasi Terdekat',
        mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.resto} ${s.menu} ${locText}`.trim())}`,
      });
    }
  });

  // Fallback jika user mencari menu unik di luar daftar
  if (results.length === 0 && query) {
    results.push({
      resto: `Cari "${query}" di Sekitar Anda`,
      menu: query,
      price: 0,
      rating: 4.5,
      distanceKm: null,
      source: locText || 'Google Maps Nearby',
      mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${query} ${locText || 'near me'}`.trim())}`,
    });
  }

  results.sort((a, b) => {
    if (sortBy === 'price-asc') return (a.price || 999999999) - (b.price || 999999999);
    if (sortBy === 'price-desc') return (b.price || 0) - (a.price || 0);
    return (b.rating || 0) - (a.rating || 0) || (a.price || 0) - (b.price || 0);
  });

  return results;
}

function renderSocialFinder() {
  const listEl = $('social-resto-list');
  const tagsEl = $('social-popular-tags');
  const mapsLink = $('btn-social-maps');
  if (!listEl) return;

  const cat = $('social-hashtag-cat')?.value || 'makanan';
  const query = ($('social-menu-query')?.value || '').trim();
  const locText = ($('social-location-input')?.value || '').trim();
  const results = getSocialRestoResults();

  if (tagsEl) {
    const presets = [
      { cat: 'makanan', q: 'nasi goreng', label: '#makanan - nasi goreng' },
      { cat: 'kopi', q: 'kopi', label: '#kopi - kopi susu' },
      { cat: 'makanan', q: 'bakso', label: '#makanan - bakso' },
      { cat: 'dessert', q: 'sundae', label: '#dessert - ice cream' },
    ];
    tagsEl.innerHTML = presets
      .map((p) => `<button type="button" class="merchant-chip social-preset-chip" data-scat="${p.cat}" data-sq="${escapeHtml(p.q)}">${escapeHtml(p.label)}</button>`)
      .join('');
    tagsEl.querySelectorAll('.social-preset-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        if ($('social-hashtag-cat')) $('social-hashtag-cat').value = chip.dataset.scat || 'makanan';
        if ($('social-menu-query')) $('social-menu-query').value = chip.dataset.sq || '';
        renderSocialFinder();
      });
    });
  }

  if (mapsLink) {
    const mapQuery = socialUserCoords
      ? `${query || cat} near ${socialUserCoords.lat},${socialUserCoords.lng}`
      : `${query || cat} ${locText || 'near me'}`;
    mapsLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery.trim())}`;
  }

  const tagSlug = query ? `#${query.toLowerCase().replace(/\s+/g, '')}` : '';
  listEl.innerHTML = results
    .map((r) => `
      <div class="social-resto-card">
        <div class="social-resto-top">
          <div>
            <strong>${escapeHtml(r.resto)}</strong>
            <div class="social-resto-menu">${escapeHtml(r.menu)} <span class="social-tag-pill">#${escapeHtml(cat)} ${escapeHtml(tagSlug)}</span></div>
          </div>
          <span class="social-rating-badge">⭐ ${Number(r.rating).toFixed(1)}</span>
        </div>
        <div class="social-resto-bottom">
          <div class="social-resto-meta">
            <strong>${r.price > 0 ? formatRupiah(r.price) : 'Cek harga di lokasi'}</strong>
            <span class="muted">${r.distanceKm !== null ? `• ${r.distanceKm} km` : ''} • ${escapeHtml(r.source)}</span>
          </div>
          <a href="${escapeHtml(r.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="link-btn">Maps ↗</a>
        </div>
      </div>
    `)
    .join('');
}

function buildSocialMenuCaption() {
  const cat = $('social-hashtag-cat')?.value || 'makanan';
  const query = ($('social-menu-query')?.value || 'kuliner').trim();
  const locText = ($('social-location-input')?.value || 'sekitar sini').trim();
  const tagMenu = `#${query.toLowerCase().replace(/\s+/g, '')}`;
  const top = getSocialRestoResults().slice(0, 3);
  const lines = top.map((r, i) => `${i + 1}. ${r.resto} — ${r.menu} (${r.price > 0 ? formatRupiah(r.price) : 'Harga bervariasi'}, ⭐ ${Number(r.rating).toFixed(1)})`);
  return `Rekomendasi #${cat} - ${query} dekat ${locText}:\n${lines.join('\n')}\n\n#CatatStruk #${cat} ${tagMenu}`;
}

function openSocialFinderModal() {
  renderSocialFinder();
  openModal('modal-social-finder');
}

function bindSocialFinderEvents() {
  ['social-hashtag-cat', 'social-sort-by'].forEach((id) => {
    $(id)?.addEventListener('change', renderSocialFinder);
  });
  ['social-menu-query', 'social-location-input'].forEach((id) => {
    $(id)?.addEventListener('input', renderSocialFinder);
  });
  $('btn-social-gps')?.addEventListener('click', () => {
    if (!navigator.geolocation) {
      showToast('Browser tidak mendukung GPS.', 'error');
      return;
    }
    showToast('Mengambil lokasi saat ini...', 'info');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        socialUserCoords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        if ($('social-location-input')) {
          $('social-location-input').value = `${socialUserCoords.lat}, ${socialUserCoords.lng}`;
        }
        renderSocialFinder();
        showToast('Lokasi terdekat berhasil diperbarui!', 'success');
      },
      () => showToast('Gagal mengambil GPS. Ketik nama kota secara manual.', 'error'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
  $('btn-social-copy')?.addEventListener('click', async () => {
    const caption = buildSocialMenuCaption();
    try {
      await navigator.clipboard.writeText(caption);
      showToast('Caption & hashtag siap share disalin!', 'success');
    } catch {
      showToast('Gagal menyalin ke clipboard.', 'error');
    }
  });
  $('btn-social-wa')?.addEventListener('click', () => {
    const caption = buildSocialMenuCaption();
    window.open(`https://wa.me/?text=${encodeURIComponent(caption)}`, '_blank', 'noopener');
  });
}

// Init
let initPromise = null;
function triggerMobileApkAutoDownload() {
  try {
    const ua = navigator.userAgent || '';
    const isInNativeApk = /CatatStrukApp/i.test(ua);
    const isIosOrSafari = /iPhone|iPad|iPod/i.test(ua)
      || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
      || (/Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Android/i.test(ua));
    const isAndroidBrowser = !isInNativeApk && !isIosOrSafari && /Android/i.test(ua);
    if (isAndroidBrowser && !sessionStorage.getItem('catatstruk_apk_autodl')) {
      sessionStorage.setItem('catatstruk_apk_autodl', '1');
      const a = document.createElement('a');
      a.href = '/downloads/CatatStruk.apk';
      a.download = 'CatatStruk.apk';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  } catch { }
}

export function initApp() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    loadState();
    state.auth = loadAuthSession();
    enhanceAllSelects();
    bindEvents();

    if (isDemoSession()) {
      try {
        state.auth = { token: '', user: DEMO_USER };
        state.transactions = DEMO_TRANSACTIONS.map((t) => ({ ...t }));
        state.friends = DEMO_FRIENDS.map((f) => ({ ...f }));
        state.groups = [...DEMO_GROUPS];
        state.groupsMeta = DEMO_GROUPS_META.map((m) => ({ ...m }));
        state.incomingRequests = DEMO_INCOMING_REQUESTS.map((r) => ({ ...r }));
        state.outgoingRequests = DEMO_OUTGOING_REQUESTS.map((r) => ({ ...r }));
        itineraryPlans = DEMO_ITINERARIES.map((p) => ({ ...p }));
        state.settings.monthlyBudget = 3000000;
        state.selectedPeriods = ['2026-12'];
        state.selectedPeriod = '2026-12';
        state.selectedMonth = '2026-12';
        window.dispatchEvent(new CustomEvent('catatstruk-friend-requests', { detail: state.incomingRequests.length }));
        renderAll();
        renderFriendsList();
        syncUserTagDatalist();
        populateSplitGroupSelect();
        renderDashboardItineraryCard();
        updateWhatsNewBadge();
        startVisitorImpressionTracker({
          isDemo: true,
          path: window.location.pathname || '/demo',
          visitorLabel: 'Demo Guest',
        });
        try {
          const openAction = new URLSearchParams(window.location.search).get('open');
          if (openAction === 'settings' || openAction === 'account') {
            openAccountModal({ requireEmail: false });
          } else if (openAction === 'sheet-guide') {
            $('nav-link-sheet')?.click();
          } else if (openAction === 'whats-new') {
            openWhatsNewModal({ auto: false });
          } else if (openAction === 'friends') {
            $('friend-not-found-box')?.classList.add('hidden');
            openModal('modal-friends');
            renderFriendsList();
          } else if (openAction === 'logout') {
            logoutUser();
          }
        } catch { }
      } finally {
        initPromise = null;
      }
      return;
    }

    renderAll();
    updateWhatsNewBadge();
    registerSW();

    if (!state.auth.token) {
      window.location.replace('/login');
      return;
    }

    showLoginLoading(I18N[getSavedLang()]?.navLoading || 'Memuat data…');
    try {
      try {
        const res = await fetch('/api/auth/verify', {
          method: 'POST',
          headers: getAuthHeaders(),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          saveAuthSession({ user: null, token: '' });
          window.location.replace('/login');
          return;
        }
        state.auth.user = data.user;
        saveAuthSession({ user: data.user, token: state.auth.token });
        window.dispatchEvent(new CustomEvent('catatstruk-auth-updated', { detail: data.user }));
        state.settings.sheetUrl = data.user.sheet_url || '';
        if (isValidSheetUrl(state.settings.sheetUrl)) saveSheetSession(state.settings.sheetUrl);
        renderAll();
        loadSheetBotEmail();
      } catch {
        window.location.replace('/login');
        return;
      }

      if (state.auth?.token) {
        const [, dbList] = await Promise.all([
          loadFriends(),
          loadTransactionsFromDb(),
          fetch('/api/itineraries', { headers: getAuthHeaders() })
            .then((r) => r.json())
            .then((d) => {
              if (d?.ok && Array.isArray(d.itineraries)) {
                itineraryPlans = d.itineraries;
                saveItineraries();
                renderDashboardItineraryCard();
              }
            })
            .catch(() => { }),
        ]);
        state.transactions = Array.isArray(dbList) ? dbList : [];
        saveTransactions();
        renderAll();
        if (state.transactions.length === 0 && isPremiumUser() && isValidSheetUrl(state.settings.sheetUrl)) {
          importFromGoogleSheet({ silentIfEmpty: true });
        }
      }

      if (!String(state.auth.user.email || '').trim()) {
        openAccountModal({ requireEmail: true });
        return;
      }

      maybeShowWhatsNew();

      // Auto-download APK saat dibuka di browser Android (1x per sesi, skip iOS/Safari)
      triggerMobileApkAutoDownload();

  // Tangani deep-link dari sidebar route lain (?open=settings / ?open=sheet-guide)
  try {
    const params = new URLSearchParams(window.location.search);
    const openAction = params.get('open');
    if (openAction === 'settings') {
      openAccountModal({ requireEmail: !String(state.auth.user.email || '').trim() });
      window.history.replaceState({}, '', '/');
    } else if (openAction === 'sheet-guide') {
      $('nav-link-sheet')?.click();
      window.history.replaceState({}, '', '/');
    } else if (openAction === 'whats-new') {
      openWhatsNewModal({ auto: false });
      window.history.replaceState({}, '', '/');
    } else if (openAction === 'friends') {
      $('friend-not-found-box')?.classList.add('hidden');
      openModal('modal-friends');
      loadFriends();
      window.history.replaceState({}, '', '/');
    } else if (openAction === 'logout') {
      logoutUser();
      window.history.replaceState({}, '', '/');
    }
    } catch { }
    } finally {
      hideLoginLoading();
      initPromise = null;
    }
  })();
  return initPromise;
}
