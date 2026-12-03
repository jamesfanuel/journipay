'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import AppNavigation from '@/components/AppNavigation';
import CustomDatePicker from '@/components/CustomDatePicker';
import LoadingOverlay from '@/components/LoadingOverlay';
import { TrashIcon } from '@/components/AppIcons';
import { I18N, getSavedLang } from '@/lib/i18n';
import { CurrencyHelper, formatRp, formatRupiahInput } from '@/lib/currency';
import { isDemoSession, DEMO_USER, startVisitorImpressionTracker } from '@/lib/demo-data';

function getInstallmentsStorageKey(username = 'guest') {
  return `catatstruk_installments_v1_${username || 'guest'}`;
}

const DEMO_INSTALLMENTS = [
  {
    id: 'demo-inst-1',
    name: 'KPR Rumah BCA',
    lender: 'BCA',
    principal: 650000000,
    monthlyAmount: 4972000,
    totalTenor: 180,
    startMonth: '2025-01',
    dueDay: 10,
    hasFloating: true,
    fixedMonths: 36,
    fixedRatePct: 4.5,
    floatingRatePct: 11.0,
    floatingMonthlyAmount: 0,
    paidMonths: ['2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06'],
    note: 'Fixed 3 tahun 4.5%, lalu floating 11%',
  },
  {
    id: 'demo-inst-2',
    name: 'SPayLater Gadget',
    lender: 'Shopee PayLater',
    principal: 2700000,
    monthlyAmount: 450000,
    totalTenor: 6,
    startMonth: '2026-10',
    dueDay: 25,
    hasFloating: false,
    fixedMonths: 0,
    fixedRatePct: 0,
    floatingRatePct: 0,
    floatingMonthlyAmount: 0,
    paidMonths: ['2026-10', '2026-11'],
    note: 'Cicilan 0% 6 bulan',
  },
];

function addMonthsYM(ym, delta) {
  const [y, m] = String(ym || '').split('-').map((n) => parseInt(n, 10));
  if (!y || !m) return ym;
  const total = (y * 12 + (m - 1)) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

function diffMonthsYM(startYm, targetYm) {
  const [sy, sm] = String(startYm || '').split('-').map((n) => parseInt(n, 10));
  const [ty, tm] = String(targetYm || '').split('-').map((n) => parseInt(n, 10));
  if (!sy || !sm || !ty || !tm) return 0;
  return (ty - sy) * 12 + (tm - sm);
}

function formatMonthLabel(ym, isEn = false) {
  const [y, m] = String(ym || '').split('-');
  const idx = (parseInt(m, 10) || 1) - 1;
  const names = isEn
    ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    : ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];
  return y && m ? `${names[idx] || m} ${y}` : ym;
}

/**
 * Kalkulasi jadwal amortisasi cicilan dengan metode bunga bank:
 * - 'annuity': Metode Anuitas Bank (KPR Rumah — Fixed + Floating)
 * - 'flat': Metode Flat Leasing / KKB Mobil & Motor (Pokok/bln + Bunga tetap dari pokok awal)
 * - 'simple': Cicilan biasa tanpa breakdown bunga (PayLater / 0%)
 */
function computeAnnuityPMT(principal, annualRatePct, months) {
  const P = Math.max(0, Number(principal) || 0);
  const n = Math.max(1, parseInt(months, 10) || 1);
  const r = Math.max(0, Number(annualRatePct) || 0) / 100 / 12;
  if (P <= 0) return 0;
  if (r <= 0) return Math.round(P / n);
  const f = Math.pow(1 + r, n);
  return Math.round(P * ((r * f) / (f - 1)));
}

function buildAmortizationSchedule({
  interestType = 'simple',
  hasFloating = false,
  principal = 0,
  monthlyAmount = 0,
  totalTenor = 12,
  fixedMonths = 0,
  fixedRatePct = 0,
  floatingRatePct = 0,
  floatingMonthlyAmount = 0,
  startMonth = '',
}) {
  const n = Math.max(1, parseInt(totalTenor, 10) || 1);
  const mode = interestType === 'flat'
    ? 'flat'
    : (interestType === 'annuity' || hasFloating ? 'annuity' : 'simple');

  // Mode Flat (KKB / Mobil & Motor / Leasing)
  if (mode === 'flat') {
    const P = Math.max(0, Number(principal) || 0);
    const rate = Math.max(0, Number(fixedRatePct) || 0);
    const principalPerMonth = P > 0 ? Math.round(P / n) : Math.max(0, Math.round(Number(monthlyAmount) || 0));
    const interestPerMonth = P > 0 ? Math.round(P * (rate / 100 / 12)) : 0;
    const pmt = P > 0 ? (principalPerMonth + interestPerMonth) : Math.max(0, Math.round(Number(monthlyAmount) || 0));
    let balance = P;
    const rows = [];
    let totalInterest = 0;
    let totalPrincipal = 0;
    for (let idx = 0; idx < n; idx += 1) {
      const term = idx + 1;
      const ym = startMonth ? addMonthsYM(startMonth, idx) : '';
      const pPart = idx === n - 1 && P > 0 ? Math.max(0, balance) : principalPerMonth;
      const iPart = interestPerMonth;
      const amount = pPart + iPart;
      balance = Math.max(0, balance - pPart);
      totalPrincipal += pPart;
      totalInterest += iPart;
      rows.push({
        term,
        ym,
        amount,
        principalPart: pPart,
        interestPart: iPart,
        remainingPrincipal: balance,
        isFloatingTerm: false,
        phase: 'flat',
        ratePct: rate,
      });
    }
    return {
      mode: 'flat',
      fixedMonths: n,
      floatingMonths: 0,
      fixedMonthly: pmt,
      floatingMonthly: 0,
      principalMonthly: principalPerMonth,
      interestMonthly: interestPerMonth,
      totalPrincipal: P > 0 ? P : totalPrincipal,
      totalInterest,
      totalPayable: totalPrincipal + totalInterest,
      rows,
    };
  }

  // Mode Anuitas Bank (KPR Fixed + Floating)
  if (mode === 'annuity') {
    const k = Math.max(0, Math.min(n, parseInt(fixedMonths, 10) || 0));
    const remTotal = Math.max(0, n - k);
    const rFix = Math.max(0, Number(fixedRatePct) || 0) / 100 / 12;
    const rFloat = Math.max(0, Number(floatingRatePct) || 0) / 100 / 12;
    const manualFloat = Math.max(0, Math.round(Number(floatingMonthlyAmount) || 0));
    let P = Math.max(0, Number(principal) || 0);
    let fixedPmt = Math.max(0, Math.round(Number(monthlyAmount) || 0));

    if (P > 0) {
      fixedPmt = computeAnnuityPMT(P, fixedRatePct, n);
    } else if (fixedPmt > 0) {
      if (rFix > 0) {
        const f = Math.pow(1 + rFix, n);
        P = Math.round(fixedPmt * ((f - 1) / (rFix * f)));
      } else {
        P = fixedPmt * n;
      }
    }

    let balance = P;
    let floatPmt = manualFloat;
    const rows = [];
    let totalInterest = 0;
    let totalPrincipal = 0;

    for (let idx = 0; idx < n; idx += 1) {
      const term = idx + 1;
      const ym = startMonth ? addMonthsYM(startMonth, idx) : '';
      const isFloatingTerm = remTotal > 0 && term > k;

      if (isFloatingTerm && term === k + 1 && floatPmt <= 0) {
        floatPmt = computeAnnuityPMT(balance, floatingRatePct, remTotal);
      }

      const r = isFloatingTerm ? rFloat : rFix;
      const pmt = isFloatingTerm ? (floatPmt || fixedPmt) : fixedPmt;
      const interestPart = balance > 0 ? Math.round(balance * r) : 0;
      let principalPart = Math.max(0, pmt - interestPart);
      if (idx === n - 1 && balance > 0) {
        principalPart = balance;
      } else if (principalPart > balance && balance > 0) {
        principalPart = balance;
      }
      const amount = P > 0 ? (principalPart + interestPart) : pmt;
      balance = Math.max(0, balance - principalPart);
      totalPrincipal += principalPart;
      totalInterest += interestPart;

      rows.push({
        term,
        ym,
        amount,
        principalPart,
        interestPart,
        remainingPrincipal: balance,
        isFloatingTerm,
        phase: isFloatingTerm ? 'floating' : 'fixed',
        ratePct: isFloatingTerm ? Number(floatingRatePct) || 0 : Number(fixedRatePct) || 0,
      });
    }

    return {
      mode: 'annuity',
      fixedMonths: k,
      floatingMonths: remTotal,
      fixedMonthly: fixedPmt,
      floatingMonthly: remTotal > 0 ? (floatPmt || fixedPmt) : 0,
      principalMonthly: 0,
      interestMonthly: 0,
      totalPrincipal: P > 0 ? P : totalPrincipal,
      totalInterest,
      totalPayable: totalPrincipal + totalInterest,
      rows,
    };
  }

  // Mode Biasa (PayLater / Cicilan 0% / Flat Manual)
  const baseAmt = Math.max(0, Math.round(Number(monthlyAmount) || 0));
  const rows = Array.from({ length: n }, (_, idx) => ({
    term: idx + 1,
    ym: startMonth ? addMonthsYM(startMonth, idx) : '',
    amount: baseAmt,
    principalPart: baseAmt,
    interestPart: 0,
    remainingPrincipal: Math.max(0, baseAmt * (n - idx - 1)),
    isFloatingTerm: false,
    phase: 'simple',
    ratePct: 0,
  }));
  return {
    mode: 'simple',
    fixedMonths: n,
    floatingMonths: 0,
    fixedMonthly: baseAmt,
    floatingMonthly: 0,
    principalMonthly: baseAmt,
    interestMonthly: 0,
    totalPrincipal: baseAmt * n,
    totalInterest: 0,
    totalPayable: baseAmt * n,
    rows,
  };
}

export default function InstallmentsPageView() {
  const [authReady, setAuthReady] = useState(false);
  const [lang, setLang] = useState('id');
  const [username, setUsername] = useState('');
  const [installments, setInstallments] = useState([]);
  const [activeTabId, setActiveTabId] = useState('');
  const [scheduleFilter, setScheduleFilter] = useState('all'); // 'all' | 'unpaid' | 'paid'
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [showAddForm, setShowAddForm] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');

  // Form states
  const [nameInput, setNameInput] = useState('');
  const [lenderInput, setLenderInput] = useState('');
  const [principalInput, setPrincipalInput] = useState('0');
  const [amountInput, setAmountInput] = useState('0');
  const [tenorInput, setTenorInput] = useState('12');
  const [startMonthInput, setStartMonthInput] = useState(() => new Date().toISOString().slice(0, 7));
  const [dueDayInput, setDueDayInput] = useState('25');
  const [hasFloatingInput, setHasFloatingInput] = useState(false);
  const [interestMethod, setInterestMethod] = useState('annuity'); // 'annuity' (KPR Fixed+Floating) | 'flat' (KKB Mobil/Motor)
  const [fixedMonthsInput, setFixedMonthsInput] = useState('36');
  const [fixedRateInput, setFixedRateInput] = useState('4.5');
  const [floatingRateInput, setFloatingRateInput] = useState('11');
  const [floatingAmountInput, setFloatingAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');

  // AI Scan PDF / Photo states
  const [scanBusy, setScanBusy] = useState(false);
  const [scanMsg, setScanMsg] = useState('');
  const [scanIsErr, setScanIsErr] = useState(false);
  const fileInputRef = useRef(null);
  const dbLoadedRef = useRef(false);

  useEffect(() => {
    setLang(getSavedLang());
    const onLangChanged = (e) => {
      if (e?.detail) setLang(e.detail);
    };
    window.addEventListener('catatstruk-lang-changed', onLangChanged);
    return () => window.removeEventListener('catatstruk-lang-changed', onLangChanged);
  }, []);

  useEffect(() => {
    try {
      const demoMode = isDemoSession();
      const authRaw = localStorage.getItem('catatstruk_auth_v1');
      const auth = authRaw ? JSON.parse(authRaw) : null;
      if (!demoMode && (!auth?.token || !auth?.user?.username)) {
        window.location.replace('/login');
        return;
      }
      setAuthReady(true);
      const uname = demoMode ? DEMO_USER.username : auth.user.username;
      setUsername(uname);

      try {
        const raw = localStorage.getItem(getInstallmentsStorageKey(uname));
        const parsed = raw ? JSON.parse(raw) : null;
        if (Array.isArray(parsed) && parsed.length > 0) {
          setInstallments(parsed);
        } else if (demoMode) {
          setInstallments(DEMO_INSTALLMENTS);
        }
      } catch {
        if (demoMode) setInstallments(DEMO_INSTALLMENTS);
      }

      if (demoMode) {
        startVisitorImpressionTracker({
          isDemo: true,
          path: window.location.pathname || '/installments',
          visitorLabel: 'Demo Guest',
        });
      } else if (auth?.token) {
        fetch('/api/installments', {
          headers: { Authorization: `Bearer ${auth.token}` },
        })
          .then((r) => r.json())
          .then((d) => {
            if (d?.ok && Array.isArray(d.installments) && d.installments.length > 0) {
              setInstallments(d.installments);
            }
          })
          .catch(() => { })
          .finally(() => {
            dbLoadedRef.current = true;
          });
      }
    } catch { }
  }, []);

  useEffect(() => {
    if (!authReady || !username) return;
    try {
      localStorage.setItem(getInstallmentsStorageKey(username), JSON.stringify(installments));
    } catch { }
    if (isDemoSession() || !dbLoadedRef.current) return;
    const timer = setTimeout(async () => {
      try {
        const authRaw = localStorage.getItem('catatstruk_auth_v1');
        const auth = authRaw ? JSON.parse(authRaw) : null;
        if (!auth?.token) return;
        await fetch('/api/installments', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${auth.token}`,
          },
          body: JSON.stringify({ installments }),
        });
      } catch { }
    }, 600);
    return () => clearTimeout(timer);
  }, [authReady, username, installments]);

  const isEn = lang === 'en';
  const t = I18N[lang] || I18N.en;

  const computedList = useMemo(() => {
    return installments.map((inst) => {
      const tenor = Math.max(1, Number(inst.totalTenor) || 1);
      const endMonth = addMonthsYM(inst.startMonth, tenor - 1);
      const paidSet = new Set(Array.isArray(inst.paidMonths) ? inst.paidMonths : []);
      const paidCount = paidSet.size;
      const remainingCount = Math.max(0, tenor - paidCount);
      const monthIndex = diffMonthsYM(inst.startMonth, selectedMonth) + 1;
      const isDueInSelectedMonth = monthIndex >= 1 && monthIndex <= tenor;
      const isPaidInSelectedMonth = paidSet.has(selectedMonth);
      const isFullyPaid = paidCount >= tenor;

      const interestType = inst.interestType || (inst.hasFloating ? 'annuity' : 'simple');
      const hasBankInterest = interestType === 'annuity' || interestType === 'flat';
      const hasFloating = interestType === 'annuity';
      const schedule = buildAmortizationSchedule({
        interestType,
        hasFloating,
        principal: inst.principal,
        monthlyAmount: inst.monthlyAmount,
        totalTenor: tenor,
        fixedMonths: inst.fixedMonths,
        fixedRatePct: inst.fixedRatePct,
        floatingRatePct: inst.floatingRatePct,
        floatingMonthlyAmount: inst.floatingMonthlyAmount,
        startMonth: inst.startMonth,
      });

      const fixedMonths = schedule.fixedMonths;
      const floatingMonths = schedule.floatingMonths;
      const floatingStartMonth = hasFloating && floatingMonths > 0 ? addMonthsYM(inst.startMonth, fixedMonths) : '';
      const computedFloatingMonthly = schedule.floatingMonthly || schedule.fixedMonthly;

      const selectedRow = monthIndex >= 1 && monthIndex <= tenor ? schedule.rows[monthIndex - 1] : null;
      const isFloatingInSelectedMonth = Boolean(selectedRow?.isFloatingTerm);
      const activeMonthlyAmount = selectedRow
        ? selectedRow.amount
        : (Number(schedule.fixedMonthly) || Number(inst.monthlyAmount) || 0);

      let remainingAmount = 0;
      for (const r of schedule.rows) {
        if (!paidSet.has(r.ym)) {
          remainingAmount += r.amount;
        }
      }

      return {
        ...inst,
        interestType,
        hasBankInterest,
        endMonth,
        paidCount,
        remainingCount,
        remainingAmount,
        monthIndex,
        isDueInSelectedMonth,
        isPaidInSelectedMonth,
        isFullyPaid,
        hasFloating,
        fixedMonths,
        floatingMonths,
        floatingStartMonth,
        computedFloatingMonthly,
        isFloatingInSelectedMonth,
        activeMonthlyAmount,
        schedule,
      };
    });
  }, [installments, selectedMonth]);

  const dueThisMonth = useMemo(
    () => computedList.filter((i) => i.isDueInSelectedMonth).sort((a, b) => (a.dueDay || 25) - (b.dueDay || 25)),
    [computedList]
  );

  const summary = useMemo(() => {
    const monthlyTotal = dueThisMonth.reduce((s, i) => s + (Number(i.activeMonthlyAmount) || 0), 0);
    const paidThisMonthList = dueThisMonth.filter((i) => i.isPaidInSelectedMonth);
    const paidThisMonthAmount = paidThisMonthList.reduce((s, i) => s + (Number(i.activeMonthlyAmount) || 0), 0);
    const totalRemainingObligation = computedList.reduce((s, i) => s + i.remainingAmount, 0);
    return {
      monthlyTotal,
      paidCount: paidThisMonthList.length,
      dueCount: dueThisMonth.length,
      paidThisMonthAmount,
      totalRemainingObligation,
    };
  }, [dueThisMonth, computedList]);

  const handleScanSimulationFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setScanIsErr(true);
      setScanMsg(isEn ? 'File is too large (max 8 MB).' : 'Ukuran file terlalu besar (maks 8 MB).');
      return;
    }

    setScanBusy(true);
    setScanIsErr(false);
    setScanMsg(isEn ? 'Reading bank/leasing simulation with AI…' : 'Membaca dokumen simulasi bank/leasing dengan AI…');
    try {
      const fileBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/installments/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileBase64 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok || !data.extracted) {
        throw new Error(data?.error || 'Gagal mengekstrak simulasi.');
      }

      const ex = data.extracted;
      if (ex.name) setNameInput(ex.name);
      if (ex.lender) setLenderInput(ex.lender);
      if (ex.principal > 0) setPrincipalInput(formatRupiahInput(ex.principal));
      if (ex.monthlyAmount > 0) setAmountInput(formatRupiahInput(ex.monthlyAmount));
      if (ex.totalTenor > 0) setTenorInput(String(ex.totalTenor));
      if (ex.startMonth) setStartMonthInput(ex.startMonth);
      if (ex.dueDay) setDueDayInput(String(ex.dueDay));
      setHasFloatingInput(Boolean(ex.hasFloating));
      if (ex.fixedMonths > 0) setFixedMonthsInput(String(ex.fixedMonths));
      if (ex.fixedRatePct > 0) setFixedRateInput(String(ex.fixedRatePct));
      if (ex.floatingRatePct > 0) setFloatingRateInput(String(ex.floatingRatePct));
      if (ex.floatingMonthlyAmount > 0) setFloatingAmountInput(formatRupiahInput(ex.floatingMonthlyAmount));
      if (ex.note) setNoteInput(ex.note);

      setScanIsErr(false);
      setScanMsg(
        isEn
          ? '✅ Simulation extracted! Review the values below and click Save.'
          : '✅ Simulasi berhasil dibaca! Periksa data di bawah lalu klik Simpan Cicilan.'
      );
    } catch (err) {
      setScanIsErr(true);
      setScanMsg(err?.message || (isEn ? 'Failed to scan file.' : 'Gagal scan file simulasi.'));
    } finally {
      setScanBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddInstallment = (e) => {
    e.preventDefault();
    const nm = nameInput.trim();
    const pr = CurrencyHelper.parse(principalInput);
    const tn = Math.max(1, parseInt(tenorInput, 10) || 12);
    const dd = Math.min(31, Math.max(1, parseInt(dueDayInput, 10) || 25));
    const activeMode = hasFloatingInput ? interestMethod : 'simple';
    const rawAmt = CurrencyHelper.parse(amountInput);
    const calcSchedule = buildAmortizationSchedule({
      interestType: activeMode,
      hasFloating: activeMode === 'annuity',
      principal: pr,
      monthlyAmount: rawAmt,
      totalTenor: tn,
      fixedMonths: activeMode === 'annuity' ? Math.max(0, Math.min(tn, parseInt(fixedMonthsInput, 10) || 0)) : tn,
      fixedRatePct: hasFloatingInput ? Math.max(0, Number(fixedRateInput) || 0) : 0,
      floatingRatePct: activeMode === 'annuity' ? Math.max(0, Number(floatingRateInput) || 0) : 0,
      floatingMonthlyAmount: activeMode === 'annuity' ? CurrencyHelper.parse(floatingAmountInput) : 0,
      startMonth: startMonthInput,
    });
    const amt = hasFloatingInput && pr > 0 ? calcSchedule.fixedMonthly : rawAmt;
    if (!nm || amt <= 0) return;

    const newItem = {
      id: `inst_${Date.now()}`,
      name: nm,
      lender: lenderInput.trim(),
      interestType: activeMode,
      principal: pr,
      monthlyAmount: amt,
      totalTenor: tn,
      startMonth: /^\d{4}-\d{2}$/.test(startMonthInput) ? startMonthInput : new Date().toISOString().slice(0, 7),
      dueDay: dd,
      hasFloating: activeMode === 'annuity',
      fixedMonths: activeMode === 'annuity' ? Math.max(0, Math.min(tn, parseInt(fixedMonthsInput, 10) || 0)) : 0,
      fixedRatePct: hasFloatingInput ? Math.max(0, Number(fixedRateInput) || 0) : 0,
      floatingRatePct: activeMode === 'annuity' ? Math.max(0, Number(floatingRateInput) || 0) : 0,
      floatingMonthlyAmount: activeMode === 'annuity' ? CurrencyHelper.parse(floatingAmountInput) : 0,
      paidMonths: [],
      note: noteInput.trim(),
    };
    setInstallments((prev) => [...prev, newItem]);
    setActiveTabId(newItem.id);
    setScheduleFilter('all');
    setNameInput('');
    setLenderInput('');
    setPrincipalInput('0');
    setAmountInput('0');
    setTenorInput('12');
    setHasFloatingInput(false);
    setInterestMethod('annuity');
    setFloatingAmountInput('');
    setNoteInput('');
    setScanMsg('');
    setShowAddForm(false);
  };

  const handleTogglePaidMonth = (inst, targetYm = selectedMonth, overrideAmount = null, overrideTerm = null) => {
    const ym = targetYm || selectedMonth;
    const paidSet = new Set(Array.isArray(inst.paidMonths) ? inst.paidMonths : []);
    const wasPaid = paidSet.has(ym);
    setInstallments((prev) =>
      prev.map((item) => {
        if (item.id !== inst.id) return item;
        const set = new Set(Array.isArray(item.paidMonths) ? item.paidMonths : []);
        if (wasPaid) set.delete(ym);
        else set.add(ym);
        return { ...item, paidMonths: Array.from(set).sort() };
      })
    );

    if (!wasPaid) {
      const todayIso = new Date().toISOString().slice(0, 10);
      const txDate = todayIso.startsWith(ym)
        ? todayIso
        : `${ym}-${String(Math.min(28, inst.dueDay || 1)).padStart(2, '0')}`;
      const termNum = overrideTerm != null ? overrideTerm : inst.monthIndex;
      const isFloatingTerm = Boolean(inst.hasFloating && inst.fixedMonths > 0 && termNum > inst.fixedMonths);
      const payAmt = overrideAmount != null
        ? Number(overrideAmount)
        : (isFloatingTerm ? Number(inst.computedFloatingMonthly || inst.monthlyAmount) : Number(inst.monthlyAmount)) || 0;
      const rateTag = inst.hasFloating
        ? (isFloatingTerm ? ` • Floating ${inst.floatingRatePct}%` : ` • Fixed ${inst.fixedRatePct}%`)
        : '';
      const txObj = {
        id: `tx_inst_${inst.id}_${ym}`,
        date: txDate,
        merchant: `${inst.name}${inst.lender ? ` (${inst.lender})` : ''}`,
        category: 'Cicilan / Paylater',
        paymentMethod: 'Transfer Bank',
        total: payAmt,
        tax: 0,
        service: 0,
        notes: `Cicilan ke-${termNum}/${inst.totalTenor} (${formatMonthLabel(ym, isEn)})${rateTag}`,
        status: 'confirmed',
        items: [
          {
            name: `${inst.name} (${termNum}/${inst.totalTenor})`,
            qty: 1,
            price: payAmt,
            amount: payAmt,
            owner: 'Saya',
          },
        ],
      };

      try {
        const rawTx = localStorage.getItem('catatstruk_transactions_v1');
        const prevTx = rawTx ? JSON.parse(rawTx) : [];
        const list = Array.isArray(prevTx) ? prevTx.filter((x) => x?.id !== txObj.id) : [];
        localStorage.setItem('catatstruk_transactions_v1', JSON.stringify([txObj, ...list]));
      } catch { }

      if (!isDemoSession()) {
        try {
          const authRaw = localStorage.getItem('catatstruk_auth_v1');
          const auth = authRaw ? JSON.parse(authRaw) : null;
          if (auth?.token) {
            fetch('/api/transactions', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${auth.token}`,
              },
              body: JSON.stringify({ transactions: [txObj] }),
            }).catch(() => { });
          }
        } catch { }
      }

      setSyncNotice(
        isEn
          ? `✅ "${inst.name}" (${formatRp(payAmt)}) marked paid and synced to Dashboard Expenses.`
          : `✅ "${inst.name}" (${formatRp(payAmt)}) ditandai lunas bulan ini & otomatis tercatat ke Pengeluaran Beranda.`
      );
      setTimeout(() => setSyncNotice(''), 4500);
    }
  };

  if (!authReady) {
    return (
      <LoadingOverlay
        visible={true}
        text={t.navLoading || 'Memeriksa sesi…'}
        ariaLabel={t.navLoading || 'Memeriksa sesi'}
      />
    );
  }

  const parsedTenor = Math.max(1, parseInt(tenorInput, 10) || 12);
  const previewEndMonth = addMonthsYM(startMonthInput, parsedTenor - 1);
  const previewFixedMonths = Math.max(0, Math.min(parsedTenor, parseInt(fixedMonthsInput, 10) || 0));
  const previewFloatingMonths = Math.max(0, parsedTenor - previewFixedMonths);
  const previewFloatStart = hasFloatingInput && interestMethod === 'annuity' && previewFloatingMonths > 0
    ? addMonthsYM(startMonthInput, previewFixedMonths)
    : '';
  const previewSchedule = buildAmortizationSchedule({
    interestType: hasFloatingInput ? interestMethod : 'simple',
    hasFloating: hasFloatingInput && interestMethod === 'annuity',
    principal: CurrencyHelper.parse(principalInput),
    monthlyAmount: CurrencyHelper.parse(amountInput),
    totalTenor: parsedTenor,
    fixedMonths: previewFixedMonths,
    fixedRatePct: Number(fixedRateInput) || 0,
    floatingRatePct: Number(floatingRateInput) || 0,
    floatingMonthlyAmount: CurrencyHelper.parse(floatingAmountInput),
    startMonth: startMonthInput,
  });
  const previewFloatMonthly = previewSchedule.floatingMonthly;

  return (
    <div className="app-shell">
      <AppNavigation />

      <div className="route-page-head">
        <div>
          <span className="auth-badge">🧾 {t.navInstallmentsSub || 'Daftar cicilan, jadwal lunas & to-do bayar'}</span>
          <h2>{t.navInstallments || 'Catatan Cicilan'}</h2>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={() => setShowAddForm((v) => !v)}>
            {showAddForm ? (isEn ? 'Close Form' : 'Tutup Form') : (isEn ? '+ Add Installment' : '+ Tambah Cicilan')}
          </button>
          <Link href="/" className="btn btn-secondary route-back-desktop-only">{t.backDashboard}</Link>
        </div>
      </div>

      {/* Summary Banner */}
      <div
        style={{
          padding: '18px 20px',
          borderRadius: '18px',
          background: 'linear-gradient(135deg, #0f766e 0%, #0d9488 100%)',
          color: '#fff',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px',
          marginBottom: '18px',
        }}
      >
        <div>
          <span style={{ fontSize: '0.74rem', fontWeight: 700, opacity: 0.85, letterSpacing: '0.04em' }}>
            {isEn ? `INSTALLMENTS DUE — ${formatMonthLabel(selectedMonth, true).toUpperCase()}` : `TOTAL CICILAN — ${formatMonthLabel(selectedMonth, false).toUpperCase()}`}
          </span>
          <div style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: '2px' }}>
            {formatRp(summary.monthlyTotal)}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ padding: '8px 14px', borderRadius: '12px', background: 'rgba(255,255,255,0.14)' }}>
            <span style={{ fontSize: '0.7rem', display: 'block', opacity: 0.85 }}>
              {isEn ? 'Paid This Month' : 'Sudah Dibayar Bulan Ini'}
            </span>
            <strong>{summary.paidCount} / {summary.dueCount} ({formatRp(summary.paidThisMonthAmount)})</strong>
          </div>
          <div style={{ padding: '8px 14px', borderRadius: '12px', background: 'rgba(255,255,255,0.14)' }}>
            <span style={{ fontSize: '0.7rem', display: 'block', opacity: 0.85 }}>
              {isEn ? 'Total Remaining Debt' : 'Sisa Kewajiban Total'}
            </span>
            <strong>{formatRp(summary.totalRemainingObligation)}</strong>
          </div>
        </div>
      </div>

      {syncNotice && (
        <div
          style={{
            marginBottom: '14px',
            padding: '10px 14px',
            borderRadius: '12px',
            background: '#ecfdf5',
            border: '1px solid #6ee7b7',
            color: '#065f46',
            fontSize: '0.84rem',
            fontWeight: 600,
          }}
        >
          {syncNotice}
        </div>
      )}

      {/* Add Installment Form */}
      {showAddForm && (
        <form onSubmit={handleAddInstallment} className="card" style={{ display: 'grid', gap: '14px', marginBottom: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>
              ➕ {isEn ? 'Add New Installment / Paylater' : 'Tambah Catatan Cicilan / Paylater Baru'}
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,image/*"
                onChange={handleScanSimulationFile}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={scanBusy}
                onClick={() => fileInputRef.current?.click()}
                style={{ fontSize: '0.8rem', padding: '7px 12px' }}
              >
                {scanBusy
                  ? (isEn ? '⏳ Scanning…' : '⏳ Memindai…')
                  : (isEn ? '📄 Scan Bank / Leasing PDF or Photo' : '📄 Scan PDF / Foto Simulasi Bank')}
              </button>
            </div>
          </div>

          {scanMsg && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: '10px',
                fontSize: '0.8rem',
                fontWeight: 600,
                background: scanIsErr ? '#fef2f2' : '#ecfdf5',
                border: `1px solid ${scanIsErr ? '#fca5a5' : '#6ee7b7'}`,
                color: scanIsErr ? '#b91c1c' : '#065f46',
              }}
            >
              {scanMsg}
            </div>
          )}

          {/* STEP 1: Pilih Jenis Cicilan (3 Kartu Jelas — Tanpa Checkbox Membingungkan) */}
          <div style={{ display: 'grid', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ width: '20px', height: '20px', borderRadius: '999px', background: 'var(--primary)', color: '#fff', fontSize: '0.7rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>1</span>
              <strong style={{ fontSize: '0.86rem' }}>{isEn ? 'Choose Installment Type' : 'Pilih Jenis Cicilan'}</strong>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '8px' }}>
              {[
                {
                  key: 'simple',
                  icon: '💳',
                  title: isEn ? 'Regular / PayLater' : 'Cicilan Biasa / PayLater',
                  desc: isEn ? 'Fixed monthly amount without bank interest math (0%, SPayLater).' : 'Nominal tetap tiap bulan tanpa hitung bunga bank (PayLater, 0%).',
                  active: !hasFloatingInput,
                  onSelect: () => { setHasFloatingInput(false); },
                },
                {
                  key: 'annuity',
                  icon: '🏠',
                  title: isEn ? 'Mortgage / Bank Annuity' : 'KPR / Anuitas Bank',
                  desc: isEn ? 'Fixed rate then Floating rate. Auto-calculates Principal vs Interest.' : 'Bunga Fixed lalu Floating. Otomatis hitung porsi Pokok & Bunga.',
                  active: hasFloatingInput && interestMethod === 'annuity',
                  onSelect: () => { setHasFloatingInput(true); setInterestMethod('annuity'); },
                },
                {
                  key: 'flat',
                  icon: '🚗',
                  title: isEn ? 'Car / Bike (Flat Rate)' : 'Mobil / Motor (Bunga Flat)',
                  desc: isEn ? 'Standard leasing flat rate calculated from principal after DP.' : 'Hitungan standar leasing (BCA Finance, FIF, ACC) dari pokok setelah DP.',
                  active: hasFloatingInput && interestMethod === 'flat',
                  onSelect: () => { setHasFloatingInput(true); setInterestMethod('flat'); },
                },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={opt.onSelect}
                  style={{
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: '12px',
                    border: opt.active ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                    background: opt.active ? 'rgba(13, 148, 136, 0.08)' : 'var(--surface-alt)',
                    cursor: 'pointer',
                    display: 'grid',
                    gap: '3px',
                    transition: 'all 0.16s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                    <strong style={{ fontSize: '0.82rem', color: opt.active ? 'var(--primary)' : 'var(--text)' }}>
                      {opt.icon} {opt.title}
                    </strong>
                    {opt.active && <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--primary)' }}>✓</span>}
                  </div>
                  <small className="muted" style={{ fontSize: '0.71rem', lineHeight: 1.38 }}>
                    {opt.desc}
                  </small>
                </button>
              ))}
            </div>
          </div>

          {/* STEP 2: Info Cicilan & Jadwal */}
          <div style={{ display: 'grid', gap: '10px', paddingTop: '6px', borderTop: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ width: '20px', height: '20px', borderRadius: '999px', background: 'var(--primary)', color: '#fff', fontSize: '0.7rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>2</span>
              <strong style={{ fontSize: '0.86rem' }}>{isEn ? 'Installment Info & Schedule' : 'Info Cicilan & Jadwal'}</strong>
            </div>

            <div className="form-grid">
              <div className="field">
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>{isEn ? 'Installment Name' : 'Nama Cicilan'}</span>
                  <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: '#fee2e2', color: '#b91c1c' }}>
                    {isEn ? 'Required' : 'Wajib'}
                  </span>
                </label>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder={isEn ? 'e.g. Home Mortgage, Car Loan, PayLater' : 'cth: KPR Rumah, Cicilan Mobil, SPayLater'}
                  required
                />
                <small className="muted" style={{ fontSize: '0.71rem' }}>
                  {isEn ? 'Displayed as a separate tab name for this installment.' : 'Akan muncul sebagai nama tab khusus untuk cicilan ini.'}
                </small>
              </div>
              <div className="field">
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>{isEn ? 'Bank / Leasing / Provider' : 'Bank / Leasing / Penyedia'}</span>
                  <span style={{ fontSize: '0.64rem', fontWeight: 700, padding: '1px 6px', borderRadius: '999px', background: 'var(--surface-alt)', color: 'var(--muted)', border: '1px solid var(--border)' }}>
                    {isEn ? 'Optional' : 'Opsional'}
                  </span>
                </label>
                <input
                  type="text"
                  value={lenderInput}
                  onChange={(e) => setLenderInput(e.target.value)}
                  placeholder={isEn ? 'e.g. BCA, Mandiri, ACC, Kredivo' : 'cth: BCA, Mandiri, BCA Finance, FIF, Kredivo'}
                />
                <small className="muted" style={{ fontSize: '0.71rem' }}>
                  {isEn ? 'Optional label to remember where this loan is from.' : 'Boleh dikosongkan, berguna untuk pengingat nama bank/leasing.'}
                </small>
              </div>
            </div>

            <div className="form-grid">
              <div className="field">
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>{isEn ? 'First Payment Date' : 'Tanggal Mulai Cicilan'}</span>
                  <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: '#fee2e2', color: '#b91c1c' }}>
                    {isEn ? 'Required' : 'Wajib'}
                  </span>
                </label>
                <CustomDatePicker
                  id="inst-start-date"
                  value={`${startMonthInput}-${String(Math.min(28, Math.max(1, parseInt(dueDayInput, 10) || 1))).padStart(2, '0')}`}
                  placeholder={isEn ? 'Pick start date' : 'Pilih tanggal mulai'}
                  ariaLabel={isEn ? 'First Payment Date' : 'Tanggal Mulai Cicilan'}
                  onChange={(val) => {
                    if (!val) return;
                    if (val.length >= 7) setStartMonthInput(val.slice(0, 7));
                    const day = parseInt(val.slice(8, 10), 10);
                    if (day >= 1 && day <= 31) setDueDayInput(String(day));
                  }}
                />
                <small className="muted" style={{ fontSize: '0.71rem' }}>
                  {isEn ? 'Month of installment #1 (day auto-fills due date).' : 'Bulan cicilan ke-1 mulai berjalan (tanggal otomatis isi jatuh tempo).'}
                </small>
              </div>
              <div className="field">
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>{isEn ? 'Monthly Due Day (1–31)' : 'Tanggal Jatuh Tempo Tiap Bulan'}</span>
                  <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: '#fee2e2', color: '#b91c1c' }}>
                    {isEn ? 'Required' : 'Wajib'}
                  </span>
                </label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={dueDayInput}
                  onChange={(e) => setDueDayInput(e.target.value)}
                />
                <small className="muted" style={{ fontSize: '0.71rem' }}>
                  {isEn ? 'Day of the month this bill is due (1–31).' : 'Tanggal batas bayar rutin setiap bulannya (angka 1–31).'}
                </small>
              </div>
            </div>
          </div>

          {/* STEP 3: Nominal & Hitungan Bunga */}
          <div
            style={{
              display: 'grid',
              gap: '10px',
              padding: '14px',
              borderRadius: '14px',
              background: 'var(--surface-alt)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ width: '20px', height: '20px', borderRadius: '999px', background: 'var(--primary)', color: '#fff', fontSize: '0.7rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>3</span>
              <strong style={{ fontSize: '0.86rem' }}>
                {!hasFloatingInput
                  ? (isEn ? 'Monthly Amount & Duration' : 'Nominal & Lama Cicilan')
                  : interestMethod === 'annuity'
                    ? (isEn ? 'Bank Annuity Details (KPR Fixed + Floating)' : 'Detail Pinjaman & Bunga KPR (Anuitas Bank)')
                    : (isEn ? 'Leasing Details (Car / Bike Flat Rate)' : 'Detail Pinjaman & Bunga Flat (Mobil / Motor)')}
              </strong>
            </div>

            {!hasFloatingInput ? (
              <div className="form-grid">
                <div className="field">
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>{isEn ? 'Monthly Installment (Rp)' : 'Cicilan per Bulan (Rp)'}</span>
                    <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: '#fee2e2', color: '#b91c1c' }}>
                      {isEn ? 'Required' : 'Wajib'}
                    </span>
                  </label>
                  <div className="currency-input">
                    <span className="currency-prefix">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={amountInput}
                      onChange={(e) => setAmountInput(formatRupiahInput(e.target.value))}
                      placeholder="0"
                      required
                    />
                  </div>
                  <small className="muted" style={{ fontSize: '0.71rem' }}>
                    {isEn ? 'Fixed amount you pay each month.' : 'Nominal tetap yang harus dibayar setiap bulan.'}
                  </small>
                </div>
                <div className="field">
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>{isEn ? 'Duration / Tenor (Months)' : 'Lama Cicilan / Tenor (Bulan)'}</span>
                    <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: '#fee2e2', color: '#b91c1c' }}>
                      {isEn ? 'Required' : 'Wajib'}
                    </span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="360"
                    value={tenorInput}
                    onChange={(e) => setTenorInput(e.target.value)}
                  />
                  <small className="muted" style={{ fontSize: '0.71rem' }}>
                    {isEn ? 'Total number of monthly payments (e.g. 6, 12, 24).' : 'Total berapa kali bayar dalam bulan (misal: 6, 12, 24).'}
                  </small>
                </div>
              </div>
            ) : (
              <>
                <div className="form-grid">
                  <div className="field">
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span>
                        {interestMethod === 'flat'
                          ? (isEn ? 'Loan Principal after DP (Rp)' : 'Pokok Hutang setelah DP (Rp)')
                          : (isEn ? 'Loan Principal / Plafon (Rp)' : 'Plafon / Pokok Pinjaman (Rp)')}
                      </span>
                      <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: '#fee2e2', color: '#b91c1c' }}>
                        {isEn ? 'Required' : 'Wajib'}
                      </span>
                    </label>
                    <div className="currency-input">
                      <span className="currency-prefix">Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={principalInput}
                        onChange={(e) => setPrincipalInput(formatRupiahInput(e.target.value))}
                        placeholder="0"
                        required
                      />
                    </div>
                    <small className="muted" style={{ fontSize: '0.71rem' }}>
                      {interestMethod === 'flat'
                        ? (isEn ? 'Vehicle price minus your down payment (DP).' : 'Harga mobil/motor dikurangi uang muka (DP).')
                        : (isEn ? 'Total amount borrowed from the bank (price minus DP).' : 'Total uang yang dipinjam dari bank (harga rumah dikurangi DP).')}
                    </small>
                  </div>
                  <div className="field">
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span>{isEn ? 'Total Tenor (Months)' : 'Total Tenor (Bulan)'}</span>
                      <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: '#fee2e2', color: '#b91c1c' }}>
                        {isEn ? 'Required' : 'Wajib'}
                      </span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="360"
                      value={tenorInput}
                      onChange={(e) => setTenorInput(e.target.value)}
                    />
                    <small className="muted" style={{ fontSize: '0.71rem' }}>
                      {interestMethod === 'flat'
                        ? (isEn ? 'e.g. 3 yrs = 36 mos, 5 yrs = 60 mos.' : 'Contoh: 3 thn = 36 bln, 5 thn = 60 bln.')
                        : (isEn ? 'e.g. 10 yrs = 120 mos, 15 yrs = 180 mos.' : 'Contoh: 10 thn = 120 bln, 15 thn = 180 bln.')}
                    </small>
                  </div>
                </div>

                {interestMethod === 'annuity' ? (
                  <>
                    <div className="form-grid">
                      <div className="field">
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span>{isEn ? 'Fixed Rate Duration (Months)' : 'Lama Masa Fixed (Bulan)'}</span>
                          <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: '#fee2e2', color: '#b91c1c' }}>
                            {isEn ? 'Required' : 'Wajib'}
                          </span>
                        </label>
                        <input
                          type="number"
                          min="0"
                          max={parsedTenor}
                          value={fixedMonthsInput}
                          onChange={(e) => setFixedMonthsInput(e.target.value)}
                          placeholder="36"
                        />
                        <small className="muted" style={{ fontSize: '0.71rem' }}>
                          {isEn ? 'Promo fixed-rate period (e.g. 3 yrs = 36 mos).' : 'Lama bunga tetap di awal (misal: 3 thn = 36 bln).'}
                        </small>
                      </div>
                      <div className="field">
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span>{isEn ? 'Floating Duration' : 'Lama Masa Floating'}</span>
                          <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: 'rgba(13, 148, 136, 0.14)', color: 'var(--primary)' }}>
                            {isEn ? 'Auto' : 'Otomatis'}
                          </span>
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={`${previewFloatingMonths} ${isEn ? 'months' : 'bulan'}`}
                          style={{ background: 'var(--surface)', color: 'var(--primary)', fontWeight: 700 }}
                        />
                        <small className="muted" style={{ fontSize: '0.71rem' }}>
                          {isEn ? 'Calculated automatically (Total Tenor − Fixed).' : 'Dihitung otomatis dari Total Tenor dikurangi Masa Fixed.'}
                        </small>
                      </div>
                    </div>

                    <div className="form-grid">
                      <div className="field">
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span>{isEn ? 'Fixed Interest (%/year)' : 'Bunga Fixed (%/tahun)'}</span>
                          <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: '#fee2e2', color: '#b91c1c' }}>
                            {isEn ? 'Required' : 'Wajib'}
                          </span>
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="40"
                          value={fixedRateInput}
                          onChange={(e) => setFixedRateInput(e.target.value)}
                          placeholder="4.5"
                        />
                        <small className="muted" style={{ fontSize: '0.71rem' }}>
                          {isEn ? 'Annual fixed rate from the bank (e.g. 4.5).' : 'Suku bunga tetap per tahun dari bank (misal: 4.5).'}
                        </small>
                      </div>
                      <div className="field">
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span>{isEn ? 'Floating Interest (%/year)' : 'Bunga Floating (%/tahun)'}</span>
                          <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: '#fee2e2', color: '#b91c1c' }}>
                            {isEn ? 'Required' : 'Wajib'}
                          </span>
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="40"
                          value={floatingRateInput}
                          onChange={(e) => setFloatingRateInput(e.target.value)}
                          placeholder="11.0"
                        />
                        <small className="muted" style={{ fontSize: '0.71rem' }}>
                          {isEn ? 'Estimated floating rate after fixed period ends (e.g. 11).' : 'Estimasi bunga mengambang setelah masa fixed selesai (misal: 11).'}
                        </small>
                      </div>
                    </div>

                    <details style={{ fontSize: '0.78rem' }}>
                      <summary style={{ cursor: 'pointer', color: 'var(--primary)', fontWeight: 700, userSelect: 'none' }}>
                        ⚙️ {isEn ? 'Advanced (Optional): Set custom floating monthly amount' : 'Opsi Lanjutan (Opsional): Isi nominal floating manual jika sudah tahu dari bank'}
                      </summary>
                      <div className="field" style={{ marginTop: '8px' }}>
                        <div className="currency-input">
                          <span className="currency-prefix">Rp</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={floatingAmountInput}
                            onChange={(e) => setFloatingAmountInput(formatRupiahInput(e.target.value))}
                            placeholder={isEn ? 'Leave blank to auto-calculate' : 'Biarkan kosong agar dihitung otomatis'}
                          />
                        </div>
                      </div>
                    </details>
                  </>
                ) : (
                  <div className="form-grid">
                    <div className="field">
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{isEn ? 'Flat Interest Rate (%/year)' : 'Bunga Flat (%/tahun)'}</span>
                        <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: '#fee2e2', color: '#b91c1c' }}>
                          {isEn ? 'Required' : 'Wajib'}
                        </span>
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="40"
                        value={fixedRateInput}
                        onChange={(e) => setFixedRateInput(e.target.value)}
                        placeholder="5.0"
                      />
                      <small className="muted" style={{ fontSize: '0.71rem' }}>
                        {isEn ? 'Flat rate per year from leasing (e.g. 3.5 – 6.5%).' : 'Suku bunga flat per tahun dari leasing (umumnya 3.5 – 6.5%).'}
                      </small>
                    </div>
                    <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'var(--surface)', border: '1px dashed var(--border)', fontSize: '0.74rem', color: 'var(--muted)', lineHeight: 1.45, alignSelf: 'center' }}>
                      💡 {isEn
                        ? 'Formula: Monthly Principal = Principal ÷ Tenor, Monthly Interest = Principal × (Flat % ÷ 12).'
                        : 'Rumus Leasing: Pokok/bln = Pokok ÷ Tenor, Bunga/bln = Pokok × (Bunga Flat % ÷ 12).'}
                    </div>
                  </div>
                )}

                {/* Live Calculation Preview Card */}
                {previewSchedule.totalPrincipal > 0 && (
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: '12px',
                      background: 'var(--surface)',
                      border: '1.5px solid rgba(13, 148, 136, 0.3)',
                      display: 'grid',
                      gap: '8px',
                    }}
                  >
                    <strong style={{ fontSize: '0.78rem', color: 'var(--primary)' }}>
                      📊 {isEn ? 'Live Simulation Result' : 'Hasil Simulasi Hitungan Bank'}
                    </strong>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px' }}>
                      {interestMethod === 'annuity' ? (
                        <>
                          <div style={{ padding: '8px 10px', borderRadius: '9px', background: 'rgba(13, 148, 136, 0.08)' }}>
                            <small className="muted" style={{ display: 'block', fontSize: '0.68rem' }}>
                              🔒 Fixed ({previewFixedMonths} {isEn ? 'mos' : 'bln'})
                            </small>
                            <strong style={{ fontSize: '0.88rem', color: 'var(--primary)' }}>
                              {formatRp(previewSchedule.fixedMonthly)}/bln
                            </strong>
                          </div>
                          {previewFloatingMonths > 0 && (
                            <div style={{ padding: '8px 10px', borderRadius: '9px', background: '#fffbeb' }}>
                              <small style={{ display: 'block', fontSize: '0.68rem', color: '#92400e' }}>
                                ⚡ Floating ({previewFloatingMonths} {isEn ? 'mos' : 'bln'} • {previewFloatStart ? formatMonthLabel(previewFloatStart, isEn) : ''})
                              </small>
                              <strong style={{ fontSize: '0.88rem', color: '#b45309' }}>
                                ~{formatRp(previewFloatMonthly)}/bln
                              </strong>
                            </div>
                          )}
                        </>
                      ) : (
                        <div style={{ padding: '8px 10px', borderRadius: '9px', background: 'rgba(13, 148, 136, 0.08)' }}>
                          <small className="muted" style={{ display: 'block', fontSize: '0.68rem' }}>
                            🚗 {isEn ? 'Monthly Installment' : 'Cicilan / Bulan'}
                          </small>
                          <strong style={{ fontSize: '0.9rem', color: 'var(--primary)' }}>
                            {formatRp(previewSchedule.fixedMonthly)}/bln
                          </strong>
                          <small className="muted" style={{ display: 'block', fontSize: '0.67rem' }}>
                            Pokok {formatRp(previewSchedule.principalMonthly)} + Bunga {formatRp(previewSchedule.interestMonthly)}
                          </small>
                        </div>
                      )}
                      <div style={{ padding: '8px 10px', borderRadius: '9px', background: 'var(--surface-alt)' }}>
                        <small className="muted" style={{ display: 'block', fontSize: '0.68rem' }}>
                          {isEn ? 'Total Interest' : 'Total Estimasi Bunga'}
                        </small>
                        <strong style={{ fontSize: '0.88rem', color: '#c2410c' }}>
                          {formatRp(previewSchedule.totalInterest)}
                        </strong>
                      </div>
                      <div style={{ padding: '8px 10px', borderRadius: '9px', background: 'var(--surface-alt)' }}>
                        <small className="muted" style={{ display: 'block', fontSize: '0.68rem' }}>
                          {isEn ? 'Total Payable (Principal + Interest)' : 'Total Bayar (Pokok + Bunga)'}
                        </small>
                        <strong style={{ fontSize: '0.88rem' }}>
                          {formatRp(previewSchedule.totalPayable)}
                        </strong>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <small className="muted" style={{ fontWeight: 600 }}>
              📅 {isEn ? 'Estimated Payoff Date:' : 'Estimasi Selesai / Lunas:'}{' '}
              <strong style={{ color: 'var(--primary)' }}>{formatMonthLabel(previewEndMonth, isEn)}</strong>
            </small>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setShowAddForm(false)}>
                {isEn ? 'Cancel' : 'Batal'}
              </button>
              <button type="submit" className="btn btn-primary">
                {isEn ? 'Save Installment' : 'Simpan Cicilan'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* PER-INSTALLMENT TABS & FULL SCHEDULE CHECKLIST */}
      {computedList.length === 0 ? (
        <section className="card" style={{ textAlign: 'center', padding: '28px 18px' }}>
          <p className="muted" style={{ margin: '0 0 12px', fontSize: '0.88rem' }}>
            {isEn
              ? 'No installments recorded yet. Click "+ Add Installment" above to create your first tab.'
              : 'Belum ada catatan cicilan. Klik "+ Tambah Cicilan" di atas untuk membuat tab cicilan pertama Anda.'}
          </p>
          <button type="button" className="btn btn-primary" onClick={() => setShowAddForm(true)}>
            {isEn ? '+ Add Installment' : '+ Tambah Cicilan'}
          </button>
        </section>
      ) : (() => {
        const activeInst = computedList.find((c) => c.id === activeTabId) || computedList[0];
        const activePct = Math.min(100, Math.round((activeInst.paidCount / Math.max(1, activeInst.totalTenor)) * 100));
        const paidSet = new Set(Array.isArray(activeInst.paidMonths) ? activeInst.paidMonths : []);
        const totalLoanAmount = activeInst.schedule.totalPrincipal;
        const totalInterestAmount = activeInst.schedule.totalInterest;

        const fullSchedule = activeInst.schedule.rows.map((r) => ({
          ...r,
          isPaid: paidSet.has(r.ym),
          isCurrent: r.ym === selectedMonth,
        }));

        const totalPaidAmount = fullSchedule.reduce((s, r) => s + (r.isPaid ? r.amount : 0), 0);
        const filteredSchedule = fullSchedule.filter((r) => {
          if (scheduleFilter === 'paid') return r.isPaid;
          if (scheduleFilter === 'unpaid') return !r.isPaid;
          return true;
        });

        return (
          <div style={{ display: 'grid', gap: '14px' }}>
            {/* Dynamic Tab Bar — 1 Tab per Installment Name */}
            <div
              role="tablist"
              aria-label={isEn ? 'Installment Tabs' : 'Tab Daftar Cicilan'}
              style={{
                display: 'flex',
                gap: '8px',
                overflowX: 'auto',
                paddingBottom: '4px',
              }}
            >
              {computedList.map((inst) => {
                const isActive = inst.id === activeInst.id;
                return (
                  <button
                    key={inst.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setActiveTabId(inst.id);
                      setScheduleFilter('all');
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '9px 14px',
                      borderRadius: '12px',
                      border: isActive ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                      background: isActive ? 'var(--primary)' : 'var(--surface)',
                      color: isActive ? '#ffffff' : 'var(--text)',
                      fontWeight: 700,
                      fontSize: '0.84rem',
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                      boxShadow: isActive ? '0 6px 14px rgba(13, 148, 136, 0.22)' : 'none',
                      transition: 'all 0.18s ease',
                    }}
                  >
                    <span>{inst.name}</span>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        padding: '1px 7px',
                        borderRadius: '999px',
                        background: isActive ? 'rgba(255,255,255,0.22)' : 'var(--surface-alt)',
                        color: isActive ? '#ffffff' : 'var(--muted)',
                      }}
                    >
                      {inst.paidCount}/{inst.totalTenor}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Active Installment Detail & Full Payment Checklist */}
            <section className="card" style={{ display: 'grid', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '1.15rem' }}>{activeInst.name}</h3>
                    {activeInst.lender && (
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '2px 9px',
                          borderRadius: '999px',
                          background: 'rgba(13, 148, 136, 0.12)',
                          color: 'var(--primary)',
                        }}
                      >
                        {activeInst.lender}
                      </span>
                    )}
                    {activeInst.isFullyPaid && (
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          padding: '2px 9px',
                          borderRadius: '999px',
                          background: '#d1fae5',
                          color: '#047857',
                        }}
                      >
                        ✓ {isEn ? 'PAID OFF' : 'LUNAS'}
                      </span>
                    )}
                  </div>
                  <small className="muted" style={{ display: 'block', marginTop: '4px', fontSize: '0.8rem' }}>
                    {isEn ? `Due day ${activeInst.dueDay}` : `Jatuh tempo tgl ${activeInst.dueDay}`} •{' '}
                    {isEn ? 'Start:' : 'Mulai:'} <strong>{formatMonthLabel(activeInst.startMonth, isEn)}</strong> •{' '}
                    {isEn ? 'Payoff:' : 'Estimasi Selesai:'} <strong style={{ color: 'var(--primary)' }}>{formatMonthLabel(activeInst.endMonth, isEn)}</strong>
                  </small>
                  {activeInst.interestType === 'annuity' && activeInst.floatingStartMonth && (
                    <small style={{ display: 'block', marginTop: '3px', fontSize: '0.76rem', color: '#b45309', fontWeight: 600 }}>
                      ⚡ {isEn ? 'Fixed' : 'Bunga Fixed'} {activeInst.fixedRatePct}% ({activeInst.fixedMonths} {isEn ? 'mos' : 'bln'}) → Floating {activeInst.floatingRatePct}% ({activeInst.floatingMonths} {isEn ? 'mos' : 'bln'}, {isEn ? 'starts' : 'mulai'} {formatMonthLabel(activeInst.floatingStartMonth, isEn)}: ~{formatRp(activeInst.computedFloatingMonthly)}/bln)
                    </small>
                  )}
                  {activeInst.interestType === 'flat' && (
                    <small style={{ display: 'block', marginTop: '3px', fontSize: '0.76rem', color: 'var(--primary)', fontWeight: 600 }}>
                      🚗 {isEn ? `Flat Leasing Rate ${activeInst.fixedRatePct}%/yr` : `Bunga Flat Leasing ${activeInst.fixedRatePct}%/thn`} • {isEn ? 'Total Interest:' : 'Total Bunga:'} {formatRp(totalInterestAmount)}
                    </small>
                  )}
                </div>

                <button
                  type="button"
                  className="btn btn-danger-outline"
                  style={{ padding: '6px 12px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  onClick={() => {
                    const remaining = installments.filter((x) => x.id !== activeInst.id);
                    setInstallments(remaining);
                    setActiveTabId(remaining[0]?.id || '');
                  }}
                >
                  <TrashIcon size={14} />
                  <span>{isEn ? 'Delete Installment' : 'Hapus Cicilan'}</span>
                </button>
              </div>

              {/* 4-Box Detail Metrics */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '10px',
                }}
              >
                <div style={{ padding: '10px 12px', borderRadius: '12px', background: 'var(--surface-alt)', border: '1px solid var(--border)' }}>
                  <span className="muted" style={{ fontSize: '0.72rem', display: 'block' }}>
                    {activeInst.hasBankInterest ? (isEn ? 'Loan Principal' : 'Pokok Pinjaman') : (isEn ? 'Total Loan' : 'Total Pinjaman')}
                  </span>
                  <strong style={{ fontSize: '0.98rem' }}>{formatRp(totalLoanAmount)}</strong>
                  {activeInst.hasBankInterest && totalInterestAmount > 0 && (
                    <small style={{ display: 'block', fontSize: '0.68rem', color: '#c2410c', fontWeight: 700, marginTop: '2px' }}>
                      + {isEn ? 'Interest' : 'Bunga'} {formatRp(totalInterestAmount)}
                    </small>
                  )}
                </div>
                <div style={{ padding: '10px 12px', borderRadius: '12px', background: 'rgba(13, 148, 136, 0.08)', border: '1px solid rgba(13, 148, 136, 0.25)' }}>
                  <span className="muted" style={{ fontSize: '0.72rem', display: 'block' }}>
                    {isEn ? 'Per Month' : 'Cicilan / Bulan'}
                  </span>
                  <strong style={{ fontSize: '0.98rem', color: 'var(--primary)' }}>{formatRp(activeInst.activeMonthlyAmount)}</strong>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                  <span className="muted" style={{ fontSize: '0.72rem', display: 'block' }}>
                    {isEn ? `Paid (${activeInst.paidCount}/${activeInst.totalTenor})` : `Sudah Dibayar (${activeInst.paidCount}/${activeInst.totalTenor} bln)`}
                  </span>
                  <strong style={{ fontSize: '0.98rem', color: '#047857' }}>{formatRp(totalPaidAmount)}</strong>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: '12px', background: 'rgba(251, 146, 60, 0.1)', border: '1px solid rgba(251, 146, 60, 0.35)' }}>
                  <span className="muted" style={{ fontSize: '0.72rem', display: 'block' }}>
                    {isEn ? `Remaining (${activeInst.remainingCount} mos)` : `Sisa Kewajiban (${activeInst.remainingCount} bln)`}
                  </span>
                  <strong style={{ fontSize: '0.98rem', color: '#c2410c' }}>{formatRp(activeInst.remainingAmount)}</strong>
                </div>
              </div>

              {/* Overall Progress Bar */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ flex: 1, height: '8px', borderRadius: '999px', background: 'rgba(15, 23, 42, 0.08)', overflow: 'hidden' }}>
                  <div style={{ width: `${activePct}%`, height: '100%', borderRadius: '999px', background: activeInst.isFullyPaid ? '#10b981' : 'var(--primary)', transition: 'width 0.3s ease' }} />
                </div>
                <strong style={{ fontSize: '0.78rem', color: 'var(--primary)', whiteSpace: 'nowrap' }}>
                  {activeInst.paidCount}/{activeInst.totalTenor} {isEn ? 'paid' : 'lunas'} ({activePct}%)
                </strong>
              </div>

              {/* Checklist Filter Bar */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '6px', borderTop: '1px solid var(--border)' }}>
                <div>
                  <strong style={{ fontSize: '0.9rem' }}>
                    ✅ {isEn ? 'Monthly Payment Checklist' : 'Checklist Pembayaran per Bulan'}
                  </strong>
                  <small className="muted" style={{ display: 'block', fontSize: '0.75rem' }}>
                    {isEn
                      ? 'Check any month once paid to automatically record it in Dashboard Expenses.'
                      : 'Centang bulan yang sudah dibayar agar otomatis masuk ke Pengeluaran Beranda.'}
                  </small>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {[
                    { key: 'all', label: isEn ? `All (${fullSchedule.length})` : `Semua (${fullSchedule.length})` },
                    { key: 'unpaid', label: isEn ? `Unpaid (${activeInst.remainingCount})` : `Belum (${activeInst.remainingCount})` },
                    { key: 'paid', label: isEn ? `Paid (${activeInst.paidCount})` : `Lunas (${activeInst.paidCount})` },
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      className={scheduleFilter === f.key ? 'btn btn-primary' : 'btn btn-secondary'}
                      style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                      onClick={() => setScheduleFilter(f.key)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Per-Month Checklist Rows */}
              <div style={{ display: 'grid', gap: '8px', maxHeight: '420px', overflowY: 'auto', paddingRight: '2px' }}>
                {filteredSchedule.length === 0 ? (
                  <p className="muted" style={{ margin: '8px 0', fontSize: '0.82rem', textAlign: 'center' }}>
                    {isEn ? 'No rows match this filter.' : 'Tidak ada jadwal pada filter ini.'}
                  </p>
                ) : (
                  filteredSchedule.map((row) => (
                    <div
                      key={`${activeInst.id}_${row.ym}`}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '12px',
                        background: row.isPaid
                          ? 'rgba(16, 185, 129, 0.08)'
                          : row.isCurrent
                            ? 'rgba(13, 148, 136, 0.06)'
                            : 'var(--surface-alt)',
                        border: `1px solid ${row.isPaid ? 'rgba(16, 185, 129, 0.35)' : row.isCurrent ? 'var(--primary)' : 'var(--border)'}`,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', flex: 1, minWidth: '180px' }}>
                        <input
                          type="checkbox"
                          checked={row.isPaid}
                          onChange={() => handleTogglePaidMonth(activeInst, row.ym, row.amount, row.term)}
                          style={{ width: '18px', height: '18px', accentColor: 'var(--primary)', cursor: 'pointer' }}
                        />
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <strong
                              style={{
                                fontSize: '0.86rem',
                                textDecoration: row.isPaid ? 'line-through' : 'none',
                                color: row.isPaid ? '#047857' : 'var(--text)',
                              }}
                            >
                              {isEn ? `Term #${row.term}` : `Cicilan ke-${row.term}`} • {formatMonthLabel(row.ym, isEn)}
                            </strong>
                            {row.isCurrent && (
                              <span
                                style={{
                                  fontSize: '0.66rem',
                                  fontWeight: 800,
                                  padding: '1px 7px',
                                  borderRadius: '999px',
                                  background: 'var(--primary)',
                                  color: '#fff',
                                }}
                              >
                                {isEn ? 'Selected Month' : 'Bulan Ini'}
                              </span>
                            )}
                            {activeInst.hasBankInterest && (
                              <span
                                style={{
                                  fontSize: '0.64rem',
                                  fontWeight: 800,
                                  padding: '1px 6px',
                                  borderRadius: '999px',
                                  background: row.phase === 'floating' ? '#fef3c7' : 'rgba(13, 148, 136, 0.12)',
                                  color: row.phase === 'floating' ? '#b45309' : 'var(--primary)',
                                }}
                              >
                                {row.phase === 'flat'
                                  ? `FLAT ${row.ratePct}%`
                                  : row.phase === 'floating'
                                    ? `FLOATING ${row.ratePct}%`
                                    : `FIXED ${row.ratePct}%`}
                              </span>
                            )}
                          </div>
                          <small className="muted" style={{ fontSize: '0.74rem', display: 'block' }}>
                            {isEn ? `Due ${activeInst.dueDay} ${formatMonthLabel(row.ym, true)}` : `Jatuh tempo ${activeInst.dueDay} ${formatMonthLabel(row.ym, false)}`}
                            {activeInst.hasBankInterest && (
                              <> • {isEn ? 'Principal' : 'Pokok'} <strong>{formatRp(row.principalPart)}</strong> • {isEn ? 'Interest' : 'Bunga'} <strong style={{ color: '#c2410c' }}>{formatRp(row.interestPart)}</strong></>
                            )}
                          </small>
                        </div>
                      </label>

                      <div style={{ textAlign: 'right' }}>
                        <strong style={{ fontSize: '0.9rem', display: 'block', color: row.isPaid ? '#059669' : 'var(--text)' }}>
                          {formatRp(row.amount)}
                        </strong>
                        <span style={{ fontSize: '0.7rem', fontWeight: 700, color: row.isPaid ? '#059669' : '#d97706' }}>
                          {row.isPaid
                            ? (isEn ? '✓ Paid & Synced' : '✓ Lunas & Masuk Beranda')
                            : (isEn ? 'Unpaid' : 'Belum Dibayar')}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        );
      })()}
    </div>
  );
}
