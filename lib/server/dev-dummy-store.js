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
  return process.env.APP_ENV === 'development';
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

  const makeTx = (id, date, merchant, category, total, paymentMethod, items, extra = {}) => ({
    id,
    date,
    struk_name: merchant,
    merchant,
    category,
    payment_method: paymentMethod,
    paymentMethod,
    total,
    tax: 0,
    service: 0,
    notes: extra.notes || 'Dummy data (dev mode)',
    status: extra.status || 'expense',
    synced: true,
    isReimburse: Boolean(extra.isReimburse),
    reimburseStatus: extra.reimburseStatus || '',
    items: items || [{ name: merchant, qty: 1, price: total, amount: total, owner: 'Saya' }],
  });

  // Generator data transaksi realistis dari Jan 2016 s/d Des 2026
  // Total pengeluaran per bulan bervariasi antara 80% - 120% dari gaji tahun tersebut
  const YEARLY_SALARY = {
    2016: 3800000,
    2017: 4500000,
    2018: 5500000,
    2019: 6800000,
    2020: 8500000,
    2021: 9800000,
    2022: 11500000,
    2023: 13000000,
    2024: 14500000,
    2025: 16000000,
    2026: (Number(fp.salary) || 15000000) + (Number(fp.sideIncome) || 3000000),
  };

  // Pola rasio deterministik (0.80 - 1.20) per bulan agar ada bulan hemat (<100%) dan bulan jebol (>100%)
  const RATIO_PATTERN = [0.84, 0.92, 1.08, 0.81, 0.88, 1.15, 0.86, 0.94, 1.05, 0.82, 0.91, 1.18];

  const generatedTxs = [];
  let txSeq = 1;

  for (let yr = 2026; yr >= 2016; yr -= 1) {
    const sal = YEARLY_SALARY[yr] || 10000000;
    const maxMonth = yr === 2026 ? 12 : 12;
    for (let mo = maxMonth; mo >= 1; mo -= 1) {
      const ym = `${yr}-${String(mo).padStart(2, '0')}`;
      const ratio = RATIO_PATTERN[(yr * 7 + mo - 1) % RATIO_PATTERN.length];
      const monthlyTarget = Math.round((sal * ratio) / 1000) * 1000;

      // Distribusi realistis ke 6 kategori global
      const isSpike = ratio > 1.0;
      const dailyAmt1 = Math.round((monthlyTarget * 0.28) / 1000) * 1000; // Groceries / Superstore
      const dailyAmt2 = Math.round((monthlyTarget * 0.14) / 1000) * 1000; // Indomaret / GrabFood
      const cicilanAmt = Math.round((monthlyTarget * 0.24) / 1000) * 1000; // Cicilan / KPR / Paylater
      const utilityAmt = Math.round((monthlyTarget * 0.10) / 1000) * 1000; // PLN & Biznet
      const rewardAmt = Math.round((monthlyTarget * (isSpike ? 0.12 : 0.09)) / 1000) * 1000; // Kopi / Starbucks
      const offeringAmt = Math.round((monthlyTarget * 0.08) / 1000) * 1000; // Persembahan
      const extraAmt = Math.max(25000, monthlyTarget - (dailyAmt1 + dailyAmt2 + cicilanAmt + utilityAmt + rewardAmt + offeringAmt));

      const maxDay = yr === 2026 && mo === 12 ? 3 : 28;
      const d = (day) => `${ym}-${String(Math.min(maxDay, day)).padStart(2, '0')}`;

      // 1. Groceries (Grand Lucky Superstore)
      generatedTxs.push(
        makeTx(`dev_tx_${txSeq++}`, d(24), 'Grand Lucky Superstore', 'Pengeluaran Sehari-hari', dailyAmt1, 'Debit', [
          { name: 'Belanja Bahan Masak & Dapur', qty: 1, price: Math.round(dailyAmt1 * 0.65), amount: Math.round(dailyAmt1 * 0.65), owner: 'Saya' },
          { name: 'Kebutuhan Rumah Tangga', qty: 1, price: dailyAmt1 - Math.round(dailyAmt1 * 0.65), amount: dailyAmt1 - Math.round(dailyAmt1 * 0.65), owner: 'Saya' },
        ], { notes: `Belanja bulanan ${ym}` })
      );

      // 2. Cicilan / Paylater
      generatedTxs.push(
        makeTx(`dev_tx_${txSeq++}`, d(20), yr >= 2022 ? 'Cicilan KPR & Paylater' : 'Cicilan Motor / Leasing', 'Cicilan / Paylater', cicilanAmt, 'Transfer Bank', [
          { name: `Angsuran Bulanan ${ym}`, qty: 1, price: cicilanAmt, amount: cicilanAmt, owner: 'Saya' },
        ])
      );

      // 3. Daily / Transport / Minimarket (bergantian antara Indomaret, Blue Bird, GrabFood)
      const dailyMerchant = mo % 3 === 0 ? 'Blue Bird Taxi' : (mo % 3 === 1 ? 'Indomaret Point' : 'GrabFood — Makan Harian');
      generatedTxs.push(
        makeTx(`dev_tx_${txSeq++}`, d(16), dailyMerchant, 'Pengeluaran Sehari-hari', dailyAmt2, 'QRIS', [
          { name: dailyMerchant === 'Blue Bird Taxi' ? 'Transportasi Harian & Meeting' : 'Kebutuhan Harian & Minum', qty: 1, price: dailyAmt2, amount: dailyAmt2, owner: 'Saya' },
        ], dailyMerchant === 'Blue Bird Taxi' ? { isReimburse: true, reimburseStatus: yr === 2026 && mo >= 11 ? 'unclaimed' : 'claimed' } : {})
      );

      // 4. Self Reward (Kopi Kenangan / Starbucks Reserve)
      const coffeeMerchant = mo % 2 === 0 ? 'Kopi Kenangan' : 'Starbucks Reserve';
      generatedTxs.push(
        makeTx(`dev_tx_${txSeq++}`, d(12), coffeeMerchant, 'Self Reward', rewardAmt, 'QRIS', [
          { name: coffeeMerchant === 'Kopi Kenangan' ? 'Kopi Kenangan Mantan & Roti' : 'Caramel Macchiato & Pastry', qty: 2, price: Math.round(rewardAmt / 2), amount: rewardAmt, owner: 'Saya' },
        ])
      );

      // 5. Utility (PLN & Biznet)
      generatedTxs.push(
        makeTx(`dev_tx_${txSeq++}`, d(8), 'PLN & Biznet Internet', 'Utility', utilityAmt, 'Transfer Bank', [
          { name: 'Listrik PLN & Internet Rumah', qty: 1, price: utilityAmt, amount: utilityAmt, owner: 'Saya' },
        ])
      );

      // 6. Persembahan / Donasi
      generatedTxs.push(
        makeTx(`dev_tx_${txSeq++}`, d(5), 'Persembahan / Donasi Rutin', 'Persembahan', offeringAmt, 'Transfer Bank')
      );

      // 7. Emergency / Pengeluaran Tak Terduga (lebih besar di bulan spike >100%)
      generatedTxs.push(
        makeTx(
          `dev_tx_${txSeq++}`,
          d(isSpike ? 26 : 10),
          isSpike ? 'RS / Apotek Guardian & Servis' : 'Apotek Guardian',
          'Emergency',
          extraAmt,
          'Kartu Kredit',
          [{ name: isSpike ? 'Biaya Kesehatan / Servis Mendadak' : 'Vitamin & Obat Rutin', qty: 1, price: extraAmt, amount: extraAmt, owner: 'Saya' }],
          { notes: isSpike ? `Bulan pengeluaran tinggi (${Math.round(ratio * 100)}% gaji)` : 'Dana cadangan kesehatan' }
        )
      );
    }
  }

  // Tambahkan 2 transaksi uji dari USE_CASE.md di posisi teratas (Des 2026)
  const transactions = [
    makeTx('dev_tx_qa_1', rm.date || todayDate, rm.merchant, rm.category || 'Self Reward', Number(rm.amount) || 65000, 'QRIS', [
      { name: 'Kopi Kenangan Mantan (L)', qty: 2, price: 32500, amount: Number(rm.amount) || 65000, owner: 'Saya' },
    ], { notes: rm.note || 'Automated test receipt' }),
    makeTx('dev_tx_qa_2', rc.date || todayDate, rc.merchant, rc.category || 'Pengeluaran Sehari-hari', Number(rc.amount) || 85000, 'Kartu Kredit', [
      { name: 'Blue Bird ke Kantor Klien', qty: 1, price: Number(rc.amount) || 85000, amount: Number(rc.amount) || 85000, owner: 'Saya' },
    ], { isReimburse: true, reimburseStatus: 'unclaimed', notes: 'Klaim transport dinas' }),
    ...generatedTxs,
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

  // Helper generate list bulan YYYY-MM untuk cicilan yang sudah lunas dari 2020 -> 2026
  const makePaidMonthsRange = (startYm, count) => {
    const [sy, sm] = startYm.split('-').map(Number);
    const list = [];
    for (let i = 0; i < count; i += 1) {
      const totalM = sy * 12 + (sm - 1) + i;
      const y = Math.floor(totalM / 12);
      const m = (totalM % 12) + 1;
      list.push(`${y}-${String(m).padStart(2, '0')}`);
    }
    return list;
  };
  const paidOff2020Months = makePaidMonthsRange('2020-07', 72); // Jul 2020 s/d Jun 2026 (Lunas 2026!)
  const paidOff2020Ts = Object.fromEntries(paidOff2020Months.map((ym) => [ym, `${ym}-15T10:00:00.000Z`]));

  const installments = [
    {
      id: 'dev_inst_paid_2020',
      name: '[QA-DUMMY] KKB Mobil Avanza',
      lender: 'BCA Finance',
      interestType: 'flat',
      principal: 180000000,
      monthlyAmount: 3250000,
      totalTenor: 72,
      startMonth: '2020-07',
      dueDay: 15,
      hasFloating: false,
      fixedMonths: 72,
      fixedRatePct: 5.0,
      floatingRatePct: 0,
      floatingMonthlyAmount: 0,
      paidMonths: paidOff2020Months,
      paidTimestamps: paidOff2020Ts,
      note: 'Cicilan mobil dari 2020 — Lunas Juni 2026',
    },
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
      paidTimestamps: {},
      note: 'Dummy cicilan berjalan s/d Mei 2027',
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
      paidTimestamps: {},
      note: 'Dummy KPR berjalan s/d 2036',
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
      { id: 'dev_sj_2016', year: 2016, label: 'Gaji Pertama (Fresh Grad)', salary: 3800000, monthlyExpense: 3650000 },
      { id: 'dev_sj_2018', year: 2018, label: 'Junior Staff', salary: 5500000, monthlyExpense: 5940000 },
      { id: 'dev_sj_2020', year: 2020, label: 'Mid-Level Specialist', salary: 8500000, monthlyExpense: 7650000 },
      { id: 'dev_sj_2022', year: 2022, label: 'Senior Specialist', salary: 11500000, monthlyExpense: 10350000 },
      { id: 'dev_sj_2024', year: 2024, label: 'Team Lead', salary: 14500000, monthlyExpense: 12470000 },
      { id: 'dev_sj_2025', year: 2025, label: 'Senior Lead', salary: 16000000, monthlyExpense: 13600000 },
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
      limit: 180000,
      groupName: '',
      currency: itAct.currency || 'JPY',
      startDate: itAct.startDate || '2027-05-10',
      endDate: itAct.endDate || '2027-05-15',
      dateRange: `${itAct.startDate || '2027-05-10'} - ${itAct.endDate || '2027-05-15'}`,
      items: [
        {
          id: 'dev_ag_1',
          day: 1,
          time: '08:00',
          activity: itAct.agenda1?.name || 'Tiket Pesawat PP (Haneda)',
          cost: Number(itAct.agenda1?.planCost) || 80000,
          actualCost: Number(itAct.agenda1?.planCost) || 80000,
          paid: Boolean(itAct.agenda1?.paid ?? true),
          confirmed: 'match',
        },
        {
          id: 'dev_ag_2',
          day: 1,
          time: '15:00',
          activity: itAct.agenda2?.name || 'Check-in Hotel Shinjuku',
          cost: Number(itAct.agenda2?.planCost) || 60000,
          actualCost: 0,
          paid: Boolean(itAct.agenda2?.paid ?? false),
          confirmed: '',
        },
        {
          id: 'dev_ag_3',
          day: 2,
          time: '10:00',
          activity: 'Shibuya Sky & Ichiran Ramen',
          cost: 12000,
          actualCost: 0,
          paid: false,
          confirmed: '',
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
        {
          id: 'dev_ag_exp_1',
          day: 1,
          time: '14:00',
          activity: 'Hotel Seminyak',
          cost: 2500000,
          actualCost: 2500000,
          paid: true,
          confirmed: 'match',
        },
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
