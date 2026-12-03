/**
 * Global Categories — Single Source of Truth
 * Dipakai bersama oleh Beranda (Dashboard), Tanjakan Keuangan, dan Dompet Digital.
 * Ubah di file ini saja maka seluruh halaman otomatis ikut terbarui.
 */

export const GLOBAL_CATEGORIES = [
  {
    key: 'income',
    value: 'Gaji (THP)',
    i18nKey: 'catSalary',
    labelId: '💰 Gaji (THP)',
    labelEn: '💰 Salary (THP)',
    descId: 'Pemasukan utama / take-home pay bulanan',
    descEn: 'Primary monthly take-home pay',
    isIncome: true,
    capPct: null,
  },
  {
    key: 'cicilan',
    value: 'Cicilan / Paylater',
    i18nKey: 'catInstallment',
    labelId: 'Cicilan / Paylater',
    labelEn: 'Installments / Paylater',
    descId: 'Semua yang termasuk cicilan maupun paylater',
    descEn: 'All installments and paylater commitments',
    isIncome: false,
    capPct: 30,
  },
  {
    key: 'daily',
    value: 'Pengeluaran Sehari-hari',
    i18nKey: 'catDaily',
    labelId: 'Pengeluaran Sehari-hari',
    labelEn: 'Daily Expenses',
    descId: 'Makan, minum, transport, air, listrik, internet',
    descEn: 'Food, drinks, transport, water, electricity, internet',
    isIncome: false,
    capPct: 50,
  },
  {
    key: 'self_reward',
    value: 'Self Reward',
    i18nKey: 'catSelfReward',
    labelId: 'Self Reward',
    labelEn: 'Self Reward',
    descId: 'Beli baju, modif otomotif, coffee shop',
    descEn: 'Clothes, automotive mods, coffee shop',
    isIncome: false,
    capPct: 10,
  },
  {
    key: 'emergency',
    value: 'Emergency',
    i18nKey: 'catEmergency',
    labelId: 'Emergency',
    labelEn: 'Emergency',
    descId: 'Dana darurat jika sakit atau kecelakaan',
    descEn: 'Emergency spending such as illness or accidents',
    isIncome: false,
    capPct: 10,
  },
  {
    key: 'offering',
    value: 'Persembahan',
    i18nKey: 'catOffering',
    labelId: 'Persembahan',
    labelEn: 'Offering / Giving',
    descId: 'Perpuluhan gereja / zakat, dana kasih ke orang tua / sedekah',
    descEn: 'Tithe / zakat, family support, and charity',
    isIncome: false,
    capPct: null,
  },
  {
    key: 'utility',
    value: 'Utility',
    i18nKey: 'catUtility',
    labelId: 'Utility (Custom)',
    labelEn: 'Utility (Custom)',
    descId: 'Kategori utilitas khusus buatan Anda',
    descEn: 'Custom utility category',
    isIncome: false,
    isCustomUtility: true,
    capPct: null,
  },
];

// 5 kategori pengeluaran utama (untuk Tanjakan Keuangan & Dompet Digital)
export const GLOBAL_EXPENSE_CATEGORIES = GLOBAL_CATEGORIES.filter(
  (c) => !c.isIncome && !c.isCustomUtility
);

// Urutan dropdown form struk di Beranda (Dashboard)
export const GLOBAL_FORM_CATEGORIES = GLOBAL_CATEGORIES;

export function getGlobalCategoryLabel(cat, lang = 'id') {
  if (!cat) return '';
  return lang === 'en' ? cat.labelEn : cat.labelId;
}
