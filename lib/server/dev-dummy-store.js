import fs from 'fs';
import path from 'path';

/**
 * Dev Dummy Store — Aktif saat APP_ENV=development / dev / local
 * (atau DEV_DUMMY_MODE=true). Jika APP_ENV=production, selalu nonaktif
 * dan menggunakan database Supabase asli.
 *
 * Semua data dummy dibaca dari blok JSON di USE_CASE.md sehingga testing manual
 * maupun automated test tidak menyentuh atau menghapus data real di Supabase DB.
 */

export function isDevDummyMode() {
  if (String(process.env.DEV_DUMMY_MODE || '').toLowerCase() === 'false') return false;
  if (String(process.env.DEV_DUMMY_MODE || '').toLowerCase() === 'true') return true;
  const appEnv = String(process.env.APP_ENV || '').trim().toLowerCase();
  if (appEnv) {
    return ['dev', 'development', 'local'].includes(appEnv);
  }
  return process.env.NODE_ENV === 'development';
}

const DEFAULT_USE_CASE_SEED = {
  receiptManual: {
    merchant: '[QA-DUMMY] Kopi Kenangan Test',
    amount: 65000,
    date: '2026-12-03',
    category: 'Self Reward',
    note: 'Automated test receipt',
  },
  receiptClaim: {
    merchant: '[QA-DUMMY] Blue Bird Dinas',
    amount: 85000,
    date: '2026-12-03',
    category: 'Pengeluaran Sehari-hari',
    isReimburse: true,
  },
  wallet: {
    name: '[QA-DUMMY] GoPay Harian',
    allocated: 1000000,
    spendAmount: 125000,
    spendMerchant: '[QA-DUMMY] Makan Siang GoPay',
    spendCategory: 'Pengeluaran Sehari-hari',
  },
  installment: {
    name: '[QA-DUMMY] Cicilan Laptop',
    provider: 'BCA Paylater',
    monthlyAmount: 1500000,
    tenorMonths: 6,
    startMonth: '2026-12',
    dueDay: 25,
  },
  financialPlan: {
    salary: 15000000,
    sideIncome: 3000000,
    allocations: {
      cicilan: 20,
      daily: 40,
      self_reward: 10,
      emergency: 10,
      offering: 10,
    },
    journalEntry: {
      type: 'credit',
      label: '[QA-DUMMY] Bonus Proyek',
      amount: 2500000,
    },
    assets: [
      { type: 'stock', symbol: 'BBCA.JK', qty: 100 },
      { type: 'crypto', symbol: 'BTC-USD', qty: 0.01 },
    ],
    futureTarget: {
      name: '[QA-DUMMY] Dana Rumah',
      amount: 500000000,
      targetYear: 2030,
    },
  },
  itineraryActive: {
    title: '[QA-DUMMY] Tokyo Trip 2027',
    currency: 'JPY',
    startDate: '2027-05-10',
    endDate: '2027-05-15',
    agenda1: { name: 'Tiket Pesawat PP', planCost: 80000, paid: true },
    agenda2: { name: 'Hotel Shinjuku', planCost: 60000, paid: false },
  },
  itineraryExpired: {
    title: '[QA-DUMMY] Bali Trip Lalu',
    currency: 'IDR',
    startDate: '2025-01-10',
    endDate: '2025-01-12',
  },
};

function loadUseCaseJson() {
  try {
    const mdPath = path.join(process.cwd(), 'USE_CASE.md');
    const content = fs.readFileSync(mdPath, 'utf8');
    const match = content.match(/```json\s*([\s\S]*?)```/);
    if (match && match[1]) {
      const parsed = JSON.parse(match[1]);
      return { ...DEFAULT_USE_CASE_SEED, ...parsed };
    }
  } catch (err) {
    console.warn('[dev-dummy-store] Fallback ke default seed USE_CASE.md:', err?.message);
  }
  return DEFAULT_USE_CASE_SEED;
}

function buildInitialUserState() {
  const seed = loadUseCaseJson();
  const todayYm = new Date().toISOString().slice(0, 7);
  const todayDate = new Date().toISOString().slice(0, 10);

  const rm = seed.receiptManual || DEFAULT_USE_CASE_SEED.receiptManual;
  const rc = seed.receiptClaim || DEFAULT_USE_CASE_SEED.receiptClaim;
  const w = seed.wallet || DEFAULT_USE_CASE_SEED.wallet;
  const inst = seed.installment || DEFAULT_USE_CASE_SEED.installment;
  const fp = seed.financialPlan || DEFAULT_USE_CASE_SEED.financialPlan;
  const itAct = seed.itineraryActive || DEFAULT_USE_CASE_SEED.itineraryActive;
  const itExp = seed.itineraryExpired || DEFAULT_USE_CASE_SEED.itineraryExpired;

  const transactions = [
    {
      id: 'dev_tx_1',
      date: rm.date || todayDate,
      struk_name: rm.merchant,
      merchant: rm.merchant,
      category: rm.category || 'Self Reward',
      payment_method: 'QRIS',
      paymentMethod: 'QRIS',
      total: Number(rm.amount) || 65000,
      tax: 0,
      service: 0,
      notes: rm.note || 'Dummy data dari USE_CASE.md',
      status: 'expense',
      synced: true,
      items: [{ name: rm.merchant, qty: 1, price: Number(rm.amount) || 65000, amount: Number(rm.amount) || 65000, owner: 'Saya' }],
    },
    {
      id: 'dev_tx_2',
      date: rc.date || todayDate,
      struk_name: rc.merchant,
      merchant: rc.merchant,
      category: rc.category || 'Pengeluaran Sehari-hari',
      payment_method: 'Kartu Kredit',
      paymentMethod: 'Kartu Kredit',
      total: Number(rc.amount) || 85000,
      tax: 0,
      service: 0,
      isReimburse: true,
      reimburseStatus: 'unclaimed',
      notes: 'Dummy klaim dana dari USE_CASE.md',
      status: 'expense',
      synced: true,
      items: [{ name: rc.merchant, qty: 1, price: Number(rc.amount) || 85000, amount: Number(rc.amount) || 85000, owner: 'Saya' }],
    },
    {
      id: 'dev_tx_3',
      date: todayDate,
      struk_name: '[QA-DUMMY] Grand Lucky Groceries',
      merchant: '[QA-DUMMY] Grand Lucky Groceries',
      category: 'Pengeluaran Sehari-hari',
      payment_method: 'Debit',
      paymentMethod: 'Debit',
      total: 245000,
      tax: 0,
      service: 0,
      notes: 'Belanja mingguan dummy',
      status: 'expense',
      synced: true,
      items: [{ name: 'Kebutuhan Dapur', qty: 1, price: 245000, amount: 245000, owner: 'Saya' }],
    },
    {
      id: 'dev_tx_4',
      date: todayDate,
      struk_name: '[QA-DUMMY] Listrik & Internet',
      merchant: '[QA-DUMMY] Listrik & Internet',
      category: 'Utility',
      payment_method: 'Transfer Bank',
      paymentMethod: 'Transfer Bank',
      total: 350000,
      tax: 0,
      service: 0,
      notes: 'Tagihan bulanan dummy',
      status: 'expense',
      synced: true,
      items: [{ name: 'PLN & WiFi', qty: 1, price: 350000, amount: 350000, owner: 'Saya' }],
    },
  ];

  const wallets = [
    {
      id: 'dev_wallet_1',
      icon: '💚',
      name: w.name || '[QA-DUMMY] GoPay Harian',
      allocated: Number(w.allocated) || 1000000,
      used: Number(w.spendAmount) || 125000,
      note: 'Dummy dompet dari USE_CASE.md',
      owner: '',
      entries: [
        {
          id: 'dev_wh_1',
          date: todayDate,
          merchant: w.spendMerchant || '[QA-DUMMY] Makan Siang GoPay',
          amount: Number(w.spendAmount) || 125000,
          category: w.spendCategory || 'Pengeluaran Sehari-hari',
        },
      ],
    },
    {
      id: 'dev_wallet_2',
      icon: '💜',
      name: '[QA-DUMMY] OVO Transport',
      allocated: 500000,
      used: 85000,
      note: 'Dompet transportasi dummy',
      owner: '',
      entries: [],
    },
  ];

  const installments = [
    {
      id: 'dev_inst_1',
      name: inst.name || '[QA-DUMMY] Cicilan Laptop',
      lender: inst.provider || 'BCA Paylater',
      interestType: 'simple',
      principal: (Number(inst.monthlyAmount) || 1500000) * (Number(inst.tenorMonths) || 6),
      monthlyAmount: Number(inst.monthlyAmount) || 1500000,
      totalTenor: Number(inst.tenorMonths) || 6,
      startMonth: inst.startMonth || todayYm,
      dueDay: Number(inst.dueDay) || 25,
      hasFloating: false,
      fixedMonths: 0,
      fixedRatePct: 0,
      floatingRatePct: 0,
      floatingMonthlyAmount: 0,
      paidMonths: [],
      note: 'Dummy cicilan dari USE_CASE.md',
    },
    {
      id: 'dev_inst_2',
      name: '[QA-DUMMY] KPR Rumah Anuitas',
      lender: 'BCA',
      interestType: 'annuity',
      principal: 500000000,
      monthlyAmount: 5181919,
      totalTenor: 120,
      startMonth: todayYm,
      dueDay: 10,
      hasFloating: true,
      fixedMonths: 36,
      fixedRatePct: 4.5,
      floatingRatePct: 11,
      floatingMonthlyAmount: 0,
      paidMonths: [],
      note: 'Dummy KPR Anuitas Fixed 3 thn + Floating',
    },
  ];

  const financialPlan = {
    birthDate: '1996-06-15',
    monthlySalary: Number(fp.salary) || 15000000,
    sideIncome: Number(fp.sideIncome) || 3000000,
    monthlyInstallment: Number(inst.monthlyAmount) || 1500000,
    monthlyOffering: Math.round(((Number(fp.salary) || 15000000) * (Number(fp.allocations?.offering ?? 10))) / 100),
    targetSavingPct: 10,
    capNeedsPct: Number(fp.allocations?.daily ?? 40),
    capDebtPct: Number(fp.allocations?.cicilan ?? 20),
    capRewardPct: Number(fp.allocations?.self_reward ?? 10),
    capOfferingPct: Number(fp.allocations?.offering ?? 10),
    plannedMaxBudget: Math.round((Number(fp.salary) || 15000000) * 0.7),
    dreamHousePrice: Number(fp.futureTarget?.amount) || 500000000,
    dreamHouseTenorMonths: 180,
    dreamCarPrice: 250000000,
    dreamCarTenorMonths: 60,
    childrenCount: 0,
    schoolCostPerChild: 0,
    futureLivingMonthly: 8000000,
    targetAge: 40,
    futureTargetYear: Number(fp.futureTarget?.targetYear) || 2030,
    weddingBudget: 150000000,
    dreamCustomItems: fp.futureTarget
      ? [{ id: 'dev_target_1', name: fp.futureTarget.name, price: Number(fp.futureTarget.amount) || 500000000, tenorMonths: 60 }]
      : [],
    txOverrides: {},
    itineraryTargets: {},
    salaryJourney: [
      { id: 'dev_sj_1', year: 2022, label: 'Kerja Pertama', salary: 6500000, expense: 4500000 },
      { id: 'dev_sj_2', year: 2024, label: 'Mid-Level', salary: 10500000, expense: 6500000 },
      { id: 'dev_sj_3', year: 2026, label: 'Sekarang (Dummy)', salary: Number(fp.salary) || 15000000, expense: 8500000 },
    ],
    assets: (Array.isArray(fp.assets) ? fp.assets : []).map((a, idx) => ({
      id: `dev_asset_${idx + 1}`,
      type: a.type || 'stock',
      symbol: a.symbol,
      name: a.symbol,
      qty: Number(a.qty) || 1,
      avgPrice: a.type === 'crypto' ? 1400000000 : 9500,
    })),
    assetHistory: [],
    updatedAt: new Date().toISOString(),
  };

  const itineraries = [
    {
      id: 'dev_itin_active',
      title: itAct.title || '[QA-DUMMY] Tokyo Trip 2027',
      limit: 150000,
      groupName: '',
      currency: itAct.currency || 'JPY',
      startDate: itAct.startDate || '2027-05-10',
      endDate: itAct.endDate || '2027-05-15',
      dateRange: `${itAct.startDate || '2027-05-10'} - ${itAct.endDate || '2027-05-15'}`,
      items: [
        {
          id: 'dev_ag_1',
          name: itAct.agenda1?.name || 'Tiket Pesawat PP',
          planCost: Number(itAct.agenda1?.planCost) || 80000,
          actualCost: Number(itAct.agenda1?.planCost) || 80000,
          paid: Boolean(itAct.agenda1?.paid ?? true),
          confirmed: true,
        },
        {
          id: 'dev_ag_2',
          name: itAct.agenda2?.name || 'Hotel Shinjuku',
          planCost: Number(itAct.agenda2?.planCost) || 60000,
          actualCost: 0,
          paid: Boolean(itAct.agenda2?.paid ?? false),
          confirmed: false,
        },
      ],
    },
    {
      id: 'dev_itin_expired',
      title: itExp.title || '[QA-DUMMY] Bali Trip Lalu',
      limit: 5000000,
      groupName: '',
      currency: itExp.currency || 'IDR',
      startDate: itExp.startDate || '2025-01-10',
      endDate: itExp.endDate || '2025-01-12',
      dateRange: `${itExp.startDate || '2025-01-10'} - ${itExp.endDate || '2025-01-12'}`,
      items: [
        { id: 'dev_ag_exp_1', name: 'Hotel Seminyak', planCost: 2500000, actualCost: 2500000, paid: true, confirmed: true },
      ],
    },
  ];

  return { transactions, wallets, installments, financialPlan, itineraries };
}

function getRootStore() {
  if (!globalThis.__JOURNIPAY_DEV_DUMMY_STORE__) {
    globalThis.__JOURNIPAY_DEV_DUMMY_STORE__ = new Map();
  }
  return globalThis.__JOURNIPAY_DEV_DUMMY_STORE__;
}

export function getDevUserStore(username) {
  const key = String(username || 'dev_user').trim().toLowerCase();
  const root = getRootStore();
  if (!root.has(key)) {
    root.set(key, buildInitialUserState());
  }
  return root.get(key);
}

export function resetDevUserStore(username) {
  const key = String(username || 'dev_user').trim().toLowerCase();
  const root = getRootStore();
  const fresh = buildInitialUserState();
  root.set(key, fresh);
  return fresh;
}
