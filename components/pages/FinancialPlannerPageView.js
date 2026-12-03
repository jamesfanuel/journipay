'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import AppNavigation from '@/components/AppNavigation';
import CustomSelect from '@/components/CustomSelect';
import CustomDatePicker from '@/components/CustomDatePicker';
import ConfirmModal from '@/components/ConfirmModal';
import { RefreshIcon, TrashIcon } from '@/components/AppIcons';
import InfoCallout from '@/components/InfoCallout';
import { DatePickerHelper } from '@/lib/date-picker';
import LoadingOverlay from '@/components/LoadingOverlay';
import { I18N, getSavedLang } from '@/lib/i18n';
import { CurrencyHelper, formatRp, formatRupiahInput } from '@/lib/currency';
import {
  ADVISOR_CATEGORIES,
  analyzeFinancialPlan,
  classifyRatioLevel,
  mapTxToAdvisorCategory,
} from '@/lib/financial-advisor';
import {
  isDemoSession,
  DEMO_USER,
  DEMO_TRANSACTIONS,
  DEMO_ASSETS,
  DEMO_ITINERARIES,
  startVisitorImpressionTracker,
} from '@/lib/demo-data';
import { resolvePlanCurrency, formatItineraryMoney, computeConfirmedAgendaActual, isItineraryExpired } from '@/lib/itinerary-currency';

const APPROX_FX_TO_IDR = {
  IDR: 1,
  JPY: 105,
  USD: 16000,
  SGD: 12000,
  MYR: 3600,
  THB: 470,
  KRW: 11.5,
  EUR: 17200,
  AUD: 10500,
};

function getFinPlanStorageKey(username = 'guest') {
  return `catatstruk_finplan_v1_${username || 'guest'}`;
}

function getAssetsStorageKey(username = 'guest') {
  return `catatstruk_assets_v1_${username || 'guest'}`;
}

function getAssetHistoryStorageKey(username = 'guest') {
  return `catatstruk_asset_history_v1_${username || 'guest'}`;
}

function formatHistoryDate() {
  return new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeStockTicker(raw = '') {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return '';
  return /^[A-Z]{4}$/.test(clean) ? `${clean}.JK` : clean;
}

function calculateAgeInfo(birthDateStr) {
  if (!birthDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(birthDateStr)) {
    return { valid: false, years: 0, months: 0 };
  }
  const [y, m, d] = birthDateStr.split('-').map(Number);
  const birth = new Date(y, m - 1, d);
  const now = new Date();
  if (Number.isNaN(birth.getTime()) || birth > now) {
    return { valid: false, years: 0, months: 0 };
  }
  let years = now.getFullYear() - birth.getFullYear();
  let months = now.getMonth() - birth.getMonth();
  if (now.getDate() < birth.getDate()) months -= 1;
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0 || years > 120) return { valid: false, years: 0, months: 0 };
  return { valid: true, years, months };
}

const ASSET_TYPES = [
  { value: 'stock', icon: '📈', labelId: 'Saham (Stock)', labelEn: 'Stock (Saham)' },
  { value: 'gold', icon: '🪙', labelId: 'Emas (Gold)', labelEn: 'Gold (Emas)' },
  { value: 'bitcoin', icon: '₿', labelId: 'Bitcoin (BTC)', labelEn: 'Bitcoin (BTC)' },
  { value: 'mutual_fund', icon: '📊', labelId: 'Reksadana', labelEn: 'Mutual Fund' },
  { value: 'cash', icon: '🏦', labelId: 'Deposito / Kas', labelEn: 'Deposit / Cash' },
  { value: 'other', icon: '💎', labelId: 'Aset Lainnya', labelEn: 'Other Asset' },
];

const LEVEL_STYLES = {
  low: { bg: 'rgba(16, 185, 129, 0.14)', color: '#059669', border: 'rgba(16, 185, 129, 0.35)' },
  medium: { bg: 'rgba(245, 158, 11, 0.14)', color: '#d97706', border: 'rgba(245, 158, 11, 0.35)' },
  high: { bg: 'rgba(239, 68, 68, 0.14)', color: '#dc2626', border: 'rgba(239, 68, 68, 0.35)' },
};

export default function FinancialPlannerPageView() {
  const [authReady, setAuthReady] = useState(false);
  const [lang, setLang] = useState('en');
  const [username, setUsername] = useState('guest');
  const [transactions, setTransactions] = useState([]);
  const [selectedPeriod, setSelectedPeriod] = useState('2026-12');
  const [activeTab, setActiveTab] = useState('current'); // 'current' | 'future'

  // Required Date of Birth
  const [birthDate, setBirthDate] = useState('');

  // Current State inputs
  const [monthlySalary, setMonthlySalary] = useState(12000000);
  const [sideIncome, setSideIncome] = useState(0);
  const [monthlyInstallment, setMonthlyInstallment] = useState(0);
  const [monthlyOffering, setMonthlyOffering] = useState(0);
  const [targetSavingPct, setTargetSavingPct] = useState(10);
  const [capNeedsPct, setCapNeedsPct] = useState(50);
  const [capDebtPct, setCapDebtPct] = useState(30);
  const [capRewardPct, setCapRewardPct] = useState(10);
  const [capOfferingPct, setCapOfferingPct] = useState(0);
  const [ratioWarnMsg, setRatioWarnMsg] = useState('');
  const [txOverrides, setTxOverrides] = useState({});
  const [advisorModalOpen, setAdvisorModalOpen] = useState(false);
  const [confirmState, setConfirmState] = useState(null);

  // Future State dream-goal inputs (calculates required salary!)
  const [dreamHousePrice, setDreamHousePrice] = useState(1500000000);
  const [dreamHouseTenorMonths, setDreamHouseTenorMonths] = useState(180);
  const [dreamCarPrice, setDreamCarPrice] = useState(350000000);
  const [dreamCarTenorMonths, setDreamCarTenorMonths] = useState(60);
  const [childrenCount, setChildrenCount] = useState(2);
  const [schoolCostPerChild, setSchoolCostPerChild] = useState(2000000);
  const [futureLivingMonthly, setFutureLivingMonthly] = useState(8000000);
  const [targetAge, setTargetAge] = useState(40);
  const [futureTargetYear, setFutureTargetYear] = useState(new Date().getFullYear() + 5);
  const [weddingBudget, setWeddingBudget] = useState(0);
  const [dreamCustomItems, setDreamCustomItems] = useState([]);
  const [customDreamName, setCustomDreamName] = useState('');
  const [customDreamPrice, setCustomDreamPrice] = useState(0);
  const [customDreamTenor, setCustomDreamTenor] = useState(12);
  const [itineraryPlans, setItineraryPlans] = useState([]);
  const [itineraryTargets, setItineraryTargets] = useState({});
  const [salaryJourney, setSalaryJourney] = useState([]);
  const [journeyFormOpen, setJourneyFormOpen] = useState(false);
  const [journeyYear, setJourneyYear] = useState('2019');
  const [journeyLabel, setJourneyLabel] = useState('');
  const [journeySalary, setJourneySalary] = useState(0);
  const [journeyExpense, setJourneyExpense] = useState(0);

  // Assets (Current State net worth)
  const [assets, setAssets] = useState([]);
  const [assetType, setAssetType] = useState('stock');
  const [assetName, setAssetName] = useState('');
  const [assetSymbol, setAssetSymbol] = useState('');
  const [assetQty, setAssetQty] = useState('');
  const [assetBuyPrice, setAssetBuyPrice] = useState('');
  const [assetCurrentPrice, setAssetCurrentPrice] = useState('');
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteMsg, setQuoteMsg] = useState('');
  const [quoteIsError, setQuoteIsError] = useState(false);
  const [liveSyncBusy, setLiveSyncBusy] = useState(false);
  const [lastLiveSyncAt, setLastLiveSyncAt] = useState('');
  const [assetHistory, setAssetHistory] = useState([]);
  const [sellTargetId, setSellTargetId] = useState('');
  const [sellQtyInput, setSellQtyInput] = useState('');
  const [sellPriceInput, setSellPriceInput] = useState('');
  const lastAutoCheckMsRef = useRef(0);
  const assetsRef = useRef([]);
  const dbLoadedRef = useRef(false);

  useEffect(() => {
    setLang(getSavedLang());
    const onLangChanged = (e) => {
      if (e?.detail) setLang(e.detail);
    };
    const onBirthDateUpdated = (e) => {
      if (typeof e?.detail === 'string') setBirthDate(e.detail);
    };
    window.addEventListener('catatstruk-lang-changed', onLangChanged);
    window.addEventListener('catatstruk-birthdate-updated', onBirthDateUpdated);
    return () => {
      window.removeEventListener('catatstruk-lang-changed', onLangChanged);
      window.removeEventListener('catatstruk-birthdate-updated', onBirthDateUpdated);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const demoMode = isDemoSession();
        const authRaw = localStorage.getItem('catatstruk_auth_v1');
        const auth = authRaw ? JSON.parse(authRaw) : null;
        if (!demoMode && (!auth?.token || !auth?.user?.username)) {
          window.location.replace('/login');
          return;
        }
        if (!active) return;
        setAuthReady(true);

        const uname = demoMode ? DEMO_USER.username : auth.user.username;
        setUsername(uname);

        try {
          const savedPlanRaw = localStorage.getItem(getFinPlanStorageKey(uname));
          if (savedPlanRaw) {
            const parsed = JSON.parse(savedPlanRaw);
            if (typeof parsed.birthDate === 'string') setBirthDate(parsed.birthDate);
            else if (demoMode) setBirthDate('1997-05-14');
            if (typeof parsed.monthlySalary === 'number') setMonthlySalary(parsed.monthlySalary);
            if (typeof parsed.sideIncome === 'number') setSideIncome(parsed.sideIncome);
            if (typeof parsed.monthlyInstallment === 'number') setMonthlyInstallment(parsed.monthlyInstallment);
            if (typeof parsed.monthlyOffering === 'number') setMonthlyOffering(parsed.monthlyOffering);
            if (typeof parsed.targetSavingPct === 'number') setTargetSavingPct(parsed.targetSavingPct);
            if (typeof parsed.capNeedsPct === 'number') setCapNeedsPct(parsed.capNeedsPct);
            if (typeof parsed.capDebtPct === 'number') setCapDebtPct(parsed.capDebtPct);
            if (typeof parsed.capRewardPct === 'number') setCapRewardPct(parsed.capRewardPct);
            if (typeof parsed.capOfferingPct === 'number') setCapOfferingPct(parsed.capOfferingPct);
            if (parsed.txOverrides && typeof parsed.txOverrides === 'object') setTxOverrides(parsed.txOverrides);
            if (typeof parsed.dreamHousePrice === 'number') setDreamHousePrice(parsed.dreamHousePrice);
            if (typeof parsed.dreamHouseTenorMonths === 'number') setDreamHouseTenorMonths(parsed.dreamHouseTenorMonths);
            if (typeof parsed.dreamCarPrice === 'number') setDreamCarPrice(parsed.dreamCarPrice);
            if (typeof parsed.dreamCarTenorMonths === 'number') setDreamCarTenorMonths(parsed.dreamCarTenorMonths);
            if (typeof parsed.childrenCount === 'number') setChildrenCount(parsed.childrenCount);
            if (typeof parsed.schoolCostPerChild === 'number') setSchoolCostPerChild(parsed.schoolCostPerChild);
            if (typeof parsed.futureLivingMonthly === 'number') setFutureLivingMonthly(parsed.futureLivingMonthly);
            if (typeof parsed.targetAge === 'number') setTargetAge(parsed.targetAge);
            if (typeof parsed.futureTargetYear === 'number') setFutureTargetYear(parsed.futureTargetYear);
            if (typeof parsed.weddingBudget === 'number') setWeddingBudget(parsed.weddingBudget);
            if (Array.isArray(parsed.dreamCustomItems)) setDreamCustomItems(parsed.dreamCustomItems);
            if (parsed.itineraryTargets && typeof parsed.itineraryTargets === 'object') setItineraryTargets(parsed.itineraryTargets);
            if (Array.isArray(parsed.salaryJourney)) setSalaryJourney(parsed.salaryJourney);
          } else if (demoMode) {
            setBirthDate('1997-05-14');
            setMonthlySalary(12000000);
            setMonthlyInstallment(2800000);
            setDreamHousePrice(1500000000);
            setDreamCarPrice(350000000);
            setChildrenCount(2);
            setSchoolCostPerChild(2000000);
            setFutureLivingMonthly(8000000);
            setTargetAge(40);
            setSalaryJourney([
              { id: 'sj-demo-1', year: 2019, label: 'Gaji Pertama (Fresh Grad)', salary: 4800000, monthlyExpense: 3900000 },
              { id: 'sj-demo-2', year: 2022, label: 'Naik Level / Pindah Kerja', salary: 8500000, monthlyExpense: 5800000 },
            ]);
          } else {
            setMonthlySalary(10000000);
            setMonthlyInstallment(0);
          }
        } catch { }

        if (demoMode) {
          setTransactions(DEMO_TRANSACTIONS.map((tx) => ({ ...tx })));
          setSelectedPeriod('2026-12');
          try {
            const savedAssetsRaw = localStorage.getItem(getAssetsStorageKey(uname));
            const parsedAssets = savedAssetsRaw ? JSON.parse(savedAssetsRaw) : null;
            setAssets(Array.isArray(parsedAssets) && parsedAssets.length > 0 ? parsedAssets : DEMO_ASSETS.map((a) => ({ ...a })));
          } catch {
            setAssets(DEMO_ASSETS.map((a) => ({ ...a })));
          }
          try {
            const savedHistRaw = localStorage.getItem(getAssetHistoryStorageKey(uname));
            const parsedHist = savedHistRaw ? JSON.parse(savedHistRaw) : null;
            if (Array.isArray(parsedHist)) setAssetHistory(parsedHist);
          } catch { }
          try {
            const rawItin = localStorage.getItem(`catatstruk_itineraries_v1_${uname}`);
            const cachedItin = rawItin ? JSON.parse(rawItin) : null;
            setItineraryPlans(Array.isArray(cachedItin) && cachedItin.length > 0 ? cachedItin : DEMO_ITINERARIES.map((p) => ({ ...p })));
          } catch {
            setItineraryPlans(DEMO_ITINERARIES.map((p) => ({ ...p })));
          }
          startVisitorImpressionTracker({
            isDemo: true,
            path: window.location.pathname || '/financial-planner',
            visitorLabel: 'Demo Guest',
          });
          return;
        }

        try {
          const savedAssetsRaw = localStorage.getItem(getAssetsStorageKey(uname));
          const parsedAssets = savedAssetsRaw ? JSON.parse(savedAssetsRaw) : null;
          if (Array.isArray(parsedAssets)) setAssets(parsedAssets);
        } catch { }
        try {
          const savedHistRaw = localStorage.getItem(getAssetHistoryStorageKey(uname));
          const parsedHist = savedHistRaw ? JSON.parse(savedHistRaw) : null;
          if (Array.isArray(parsedHist)) setAssetHistory(parsedHist);
        } catch { }

        const rawTx = localStorage.getItem('catatstruk_transactions_v1');
        const cachedTx = rawTx ? JSON.parse(rawTx) : [];
        if (Array.isArray(cachedTx) && cachedTx.length > 0) {
          setTransactions(cachedTx);
        }

        const res = await fetch('/api/transactions', {
          headers: { Authorization: `Bearer ${auth.token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (active && res.ok && data?.ok && Array.isArray(data.transactions)) {
          setTransactions(data.transactions);
        }

        try {
          const rawItin = localStorage.getItem(`catatstruk_itineraries_v1_${uname}`);
          const cachedItin = rawItin ? JSON.parse(rawItin) : null;
          if (Array.isArray(cachedItin) && cachedItin.length > 0) setItineraryPlans(cachedItin);
        } catch { }
        try {
          const itinRes = await fetch('/api/itineraries', {
            headers: { Authorization: `Bearer ${auth.token}` },
          });
          const itinData = await itinRes.json().catch(() => ({}));
          if (active && itinRes.ok && itinData?.ok && Array.isArray(itinData.itineraries)) {
            setItineraryPlans(itinData.itineraries);
          }
        } catch { }

        try {
          const fpRes = await fetch('/api/financial-plan', {
            headers: { Authorization: `Bearer ${auth.token}` },
          });
          const fpData = await fpRes.json().catch(() => ({}));
          if (active && fpRes.ok && fpData?.ok && fpData.plan) {
            const p = fpData.plan;
            if (p.birthDate) setBirthDate(p.birthDate);
            if (typeof p.monthlySalary === 'number') setMonthlySalary(p.monthlySalary);
            if (typeof p.sideIncome === 'number') setSideIncome(p.sideIncome);
            if (typeof p.monthlyInstallment === 'number') setMonthlyInstallment(p.monthlyInstallment);
            if (typeof p.monthlyOffering === 'number') setMonthlyOffering(p.monthlyOffering);
            if (typeof p.targetSavingPct === 'number') setTargetSavingPct(p.targetSavingPct);
            if (typeof p.capNeedsPct === 'number') setCapNeedsPct(p.capNeedsPct);
            if (typeof p.capDebtPct === 'number') setCapDebtPct(p.capDebtPct);
            if (typeof p.capRewardPct === 'number') setCapRewardPct(p.capRewardPct);
            if (typeof p.capOfferingPct === 'number') setCapOfferingPct(p.capOfferingPct);
            if (p.txOverrides && typeof p.txOverrides === 'object') setTxOverrides(p.txOverrides);
            if (typeof p.dreamHousePrice === 'number') setDreamHousePrice(p.dreamHousePrice);
            if (typeof p.dreamHouseTenorMonths === 'number') setDreamHouseTenorMonths(p.dreamHouseTenorMonths);
            if (typeof p.dreamCarPrice === 'number') setDreamCarPrice(p.dreamCarPrice);
            if (typeof p.dreamCarTenorMonths === 'number') setDreamCarTenorMonths(p.dreamCarTenorMonths);
            if (typeof p.childrenCount === 'number') setChildrenCount(p.childrenCount);
            if (typeof p.schoolCostPerChild === 'number') setSchoolCostPerChild(p.schoolCostPerChild);
            if (typeof p.futureLivingMonthly === 'number') setFutureLivingMonthly(p.futureLivingMonthly);
            if (typeof p.targetAge === 'number') setTargetAge(p.targetAge);
            if (typeof p.futureTargetYear === 'number') setFutureTargetYear(p.futureTargetYear);
            if (typeof p.weddingBudget === 'number') setWeddingBudget(p.weddingBudget);
            if (Array.isArray(p.dreamCustomItems)) setDreamCustomItems(p.dreamCustomItems);
            if (p.itineraryTargets && typeof p.itineraryTargets === 'object') setItineraryTargets(p.itineraryTargets);
            if (Array.isArray(p.salaryJourney)) setSalaryJourney(p.salaryJourney);
            if (Array.isArray(p.assets)) setAssets(p.assets);
            if (Array.isArray(p.assetHistory)) setAssetHistory(p.assetHistory);
          }
        } catch { }
        if (active) dbLoadedRef.current = true;
      } catch { }
    };
    init();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!authReady || !username) return;
    const plannedMaxBudget = Math.round(
      ((Math.max(0, Number(monthlySalary) || 0) + Math.max(0, Number(sideIncome) || 0)) * (capNeedsPct + capDebtPct + capRewardPct)) / 100
    );
    try {
      localStorage.setItem(
        getFinPlanStorageKey(username),
        JSON.stringify({
          birthDate,
          monthlySalary,
          sideIncome,
          monthlyInstallment,
          monthlyOffering,
          targetSavingPct,
          capNeedsPct,
          capDebtPct,
          capRewardPct,
          capOfferingPct,
          plannedMaxBudget,
          txOverrides,
          dreamHousePrice,
          dreamHouseTenorMonths,
          dreamCarPrice,
          dreamCarTenorMonths,
          childrenCount,
          schoolCostPerChild,
          futureLivingMonthly,
          targetAge,
          futureTargetYear,
          weddingBudget,
          dreamCustomItems,
          itineraryTargets,
          salaryJourney,
        })
      );
      if (plannedMaxBudget > 0) {
        const rawSettings = localStorage.getItem('catatstruk_settings_v1');
        const prevSettings = rawSettings ? JSON.parse(rawSettings) : {};
        localStorage.setItem(
          'catatstruk_settings_v1',
          JSON.stringify({ ...prevSettings, monthlyBudget: plannedMaxBudget })
        );
      }
    } catch { }
  }, [
    authReady,
    username,
    birthDate,
    monthlySalary,
    sideIncome,
    monthlyInstallment,
    monthlyOffering,
    targetSavingPct,
    capNeedsPct,
    capDebtPct,
    capRewardPct,
    capOfferingPct,
    txOverrides,
    dreamHousePrice,
    dreamHouseTenorMonths,
    dreamCarPrice,
    dreamCarTenorMonths,
    childrenCount,
    schoolCostPerChild,
    futureLivingMonthly,
    targetAge,
    futureTargetYear,
    weddingBudget,
    dreamCustomItems,
    itineraryTargets,
    salaryJourney,
  ]);

  useEffect(() => {
    if (!authReady || !username || isDemoSession() || !dbLoadedRef.current) return;
    const timer = setTimeout(async () => {
      try {
        const authRaw = localStorage.getItem('catatstruk_auth_v1');
        const auth = authRaw ? JSON.parse(authRaw) : null;
        if (!auth?.token) return;
        const plannedMaxBudget = Math.round(
          ((Math.max(0, Number(monthlySalary) || 0) + Math.max(0, Number(sideIncome) || 0)) * (capNeedsPct + capDebtPct + capRewardPct)) / 100
        );
        await fetch('/api/financial-plan', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${auth.token}`,
          },
          body: JSON.stringify({
            birthDate,
            monthlySalary,
            sideIncome,
            monthlyInstallment,
            monthlyOffering,
            targetSavingPct,
            capNeedsPct,
            capDebtPct,
            capRewardPct,
            capOfferingPct,
            plannedMaxBudget,
            txOverrides,
            dreamHousePrice,
            dreamHouseTenorMonths,
            dreamCarPrice,
            dreamCarTenorMonths,
            childrenCount,
            schoolCostPerChild,
            futureLivingMonthly,
            targetAge,
            futureTargetYear,
            weddingBudget,
            dreamCustomItems,
            itineraryTargets,
            salaryJourney,
            assets,
            assetHistory,
          }),
        });
      } catch { }
    }, 700);
    return () => clearTimeout(timer);
  }, [
    authReady,
    username,
    birthDate,
    monthlySalary,
    sideIncome,
    monthlyInstallment,
    monthlyOffering,
    targetSavingPct,
    capNeedsPct,
    capDebtPct,
    capRewardPct,
    capOfferingPct,
    txOverrides,
    dreamHousePrice,
    dreamHouseTenorMonths,
    dreamCarPrice,
    dreamCarTenorMonths,
    childrenCount,
    schoolCostPerChild,
    futureLivingMonthly,
    targetAge,
    futureTargetYear,
    weddingBudget,
    dreamCustomItems,
    itineraryTargets,
    salaryJourney,
    assets,
    assetHistory,
  ]);

  useEffect(() => {
    assetsRef.current = assets;
    if (!authReady || !username) return;
    try {
      localStorage.setItem(getAssetsStorageKey(username), JSON.stringify(assets));
    } catch { }
  }, [authReady, username, assets]);

  useEffect(() => {
    if (!authReady || !username) return;
    try {
      localStorage.setItem(getAssetHistoryStorageKey(username), JSON.stringify(assetHistory));
    } catch { }
  }, [authReady, username, assetHistory]);

  const syncAllLiveAssets = async ({ force = false } = {}) => {
    const currentList = assetsRef.current || [];
    const liveTargets = currentList.filter((a) => a.type === 'stock' || a.type === 'gold' || a.type === 'bitcoin');
    if (liveTargets.length === 0) return;

    const now = Date.now();
    if (!force && now - lastAutoCheckMsRef.current < 29000) return;
    lastAutoCheckMsRef.current = now;
    setLiveSyncBusy(true);

    try {
      const stockTickers = Array.from(
        new Set(
          liveTargets
            .filter((a) => a.type === 'stock')
            .map((a) => String(a.symbol || a.name || '').trim().toUpperCase())
            .filter(Boolean)
        )
      );
      const hasGold = liveTargets.some((a) => a.type === 'gold');
      const hasBitcoin = liveTargets.some((a) => a.type === 'bitcoin');

      const priceMap = {};
      // Loop through each owned stock ticker
      for (const ticker of stockTickers) {
        try {
          const res = await fetch(`/api/assets/quote?type=stock&symbol=${encodeURIComponent(ticker)}`);
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.ok && data.price > 0) {
            priceMap[`stock:${ticker}`] = {
              price: Math.round(data.price),
              symbol: data.symbol || ticker,
              source: data.source || 'Live API',
            };
          }
        } catch { }
      }

      if (hasGold) {
        try {
          const res = await fetch('/api/assets/quote?type=gold');
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.ok && data.price > 0) {
            priceMap.gold = {
              price: Math.round(data.price),
              source: data.source || 'Live API',
            };
          }
        } catch { }
      }

      if (hasBitcoin) {
        try {
          const res = await fetch('/api/assets/quote?type=bitcoin');
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.ok && data.price > 0) {
            priceMap.bitcoin = {
              price: Math.round(data.price),
              source: data.source || 'Live API',
            };
          }
        } catch { }
      }

      if (Object.keys(priceMap).length > 0) {
        setAssets((prev) =>
          prev.map((item) => {
            if (item.type === 'stock') {
              const key = `stock:${String(item.symbol || item.name || '').trim().toUpperCase()}`;
              const hit = priceMap[key];
              if (hit) {
                return { ...item, currentPrice: hit.price, symbol: hit.symbol || item.symbol, source: hit.source };
              }
            } else if (item.type === 'gold' && priceMap.gold) {
              return { ...item, currentPrice: priceMap.gold.price, source: priceMap.gold.source };
            } else if (item.type === 'bitcoin' && priceMap.bitcoin) {
              return { ...item, currentPrice: priceMap.bitcoin.price, source: priceMap.bitcoin.source };
            }
            return item;
          })
        );
        setLastLiveSyncAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      }
    } finally {
      setLiveSyncBusy(false);
    }
  };

  useEffect(() => {
    if (!authReady) return;
    const initTimer = setTimeout(() => {
      syncAllLiveAssets({ force: false });
    }, 600);
    const intervalId = setInterval(() => {
      syncAllLiveAssets({ force: false });
    }, 30000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(intervalId);
    };
  }, [authReady]);

  const ageInfo = useMemo(() => calculateAgeInfo(birthDate), [birthDate]);

  useEffect(() => {
    if (ageInfo.valid && targetAge <= ageInfo.years) {
      setTargetAge(ageInfo.years + 5);
    }
  }, [ageInfo, targetAge]);

  const periodOptions = useMemo(() => {
    const set = new Set();
    (transactions || []).forEach((tx) => {
      const ym = String(tx?.date || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    });
    const sorted = Array.from(set).sort((a, b) => b.localeCompare(a));
    return sorted.length > 0 ? sorted : ['2026-12'];
  }, [transactions]);

  useEffect(() => {
    if (periodOptions.length > 0 && !periodOptions.includes(selectedPeriod)) {
      setSelectedPeriod(periodOptions[0]);
    }
  }, [periodOptions, selectedPeriod]);

  const availableYears = useMemo(() => {
    const set = new Set();
    periodOptions.forEach((ym) => {
      const y = String(ym || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    });
    const curY = String(new Date().getFullYear());
    if (set.size === 0) set.add(curY);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [periodOptions]);

  const selectedYearStr = String(selectedPeriod || '').slice(0, 4) || availableYears[0];
  const selectedMonthStr = String(selectedPeriod || '').slice(5, 7) || '01';

  const availableMonthsForYear = useMemo(() => {
    const months = periodOptions
      .filter((ym) => ym.startsWith(`${selectedYearStr}-`))
      .map((ym) => ym.slice(5, 7));
    const unique = Array.from(new Set(months)).sort((a, b) => a.localeCompare(b));
    return unique.length > 0 ? unique : ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
  }, [periodOptions, selectedYearStr]);

  const MONTH_LABELS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const MONTH_LABELS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const periodIncome = useMemo(() => {
    const curYear = new Date().getFullYear();
    const selYear = parseInt(selectedYearStr, 10) || curYear;
    if (selYear < curYear && Array.isArray(salaryJourney) && salaryJourney.length > 0) {
      const match = [...salaryJourney]
        .filter((j) => Number(j?.year) > 0 && Number(j?.year) <= selYear && Number(j?.salary) > 0)
        .sort((a, b) => Number(b.year) - Number(a.year))[0];
      if (match) {
        return {
          salary: Number(match.salary) || 0,
          sideIncome: 0,
          isHistorical: true,
          sourceYear: Number(match.year),
        };
      }
    }
    return {
      salary: monthlySalary,
      sideIncome,
      isHistorical: false,
      sourceYear: curYear,
    };
  }, [selectedYearStr, salaryJourney, monthlySalary, sideIncome]);

  const analysis = useMemo(
    () =>
      analyzeFinancialPlan({
        monthlySalary: periodIncome.salary,
        sideIncome: periodIncome.sideIncome,
        monthlyInstallment,
        monthlyOffering,
        transactions,
        txOverrides,
        period: selectedPeriod,
        targetSavingPct,
        capNeedsPct,
        capDebtPct,
        capRewardPct,
        capOfferingPct,
      }),
    [periodIncome, monthlyInstallment, monthlyOffering, transactions, txOverrides, selectedPeriod, targetSavingPct, capNeedsPct, capDebtPct, capRewardPct, capOfferingPct]
  );

  const assetSummary = useMemo(() => {
    let totalValue = 0;
    let totalCost = 0;
    const byType = {};
    (assets || []).forEach((a) => {
      const qty = Math.max(0, Number(a.qty) || 0);
      const cur = Math.max(0, Number(a.currentPrice) || 0);
      const buy = Math.max(0, Number(a.buyPrice) || cur);
      const val = qty * cur;
      const cost = qty * buy;
      totalValue += val;
      totalCost += cost;
      const tKey = a.type || 'other';
      byType[tKey] = (byType[tKey] || 0) + val;
    });
    const gainLoss = totalValue - totalCost;
    const gainLossPct = totalCost > 0 ? Math.round((gainLoss / totalCost) * 1000) / 10 : 0;
    return { totalValue, totalCost, gainLoss, gainLossPct, byType };
  }, [assets]);

  const futureAnalysis = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const safeTargetYear = Math.max(currentYear + 1, Math.min(currentYear + 45, parseInt(futureTargetYear, 10) || currentYear + 5));
    const yearsToGoal = Math.max(1, safeTargetYear - currentYear);
    const monthsToGoal = yearsToGoal * 12;
    const projectedAge = ageInfo.valid ? ageInfo.years + yearsToGoal : null;
    const maxHouseTenor = ageInfo.valid ? Math.max(1, 65 - ageInfo.years) : 25;
    const maxHouseTenorMonths = maxHouseTenor * 12;
    const maxCarTenorMonths = 60;
    const houseTenorMonths = Math.max(1, Math.min(maxHouseTenorMonths, Math.round(Number(dreamHouseTenorMonths) || maxHouseTenorMonths)));
    const carTenorMonths = Math.max(1, Math.min(maxCarTenorMonths, Math.round(Number(dreamCarTenorMonths) || maxCarTenorMonths)));
    const houseTenorYears = Math.round((houseTenorMonths / 12) * 10) / 10;
    const carTenorYears = Math.round((carTenorMonths / 12) * 10) / 10;

    const housePrice = Math.max(0, Number(dreamHousePrice) || 0);
    const carPrice = Math.max(0, Number(dreamCarPrice) || 0);
    const weddingTotal = Math.max(0, Number(weddingBudget) || 0);
    const kids = Math.max(0, Number(childrenCount) || 0);
    const schoolPerKid = Math.max(0, Number(schoolCostPerChild) || 0);
    const livingMonthly = Math.max(0, Number(futureLivingMonthly) || 0);

    const houseMonthly = Math.round(housePrice / houseTenorMonths);
    const carMonthly = Math.round(carPrice / carTenorMonths);
    const weddingMonthlySaving = weddingTotal > 0 ? Math.ceil(weddingTotal / monthsToGoal) : 0;
    const customItemsBreakdown = (Array.isArray(dreamCustomItems) ? dreamCustomItems : []).map((it) => {
      const p = Math.max(0, Number(it.price) || 0);
      const t = Math.max(1, parseInt(it.tenorMonths, 10) || 12);
      return { ...it, price: p, tenorMonths: t, monthly: Math.round(p / t) };
    });
    const customItemsMonthly = customItemsBreakdown.reduce((s, it) => s + it.monthly, 0);
    const schoolMonthlyTotal = Math.round(kids * schoolPerKid);
    const totalInstallmentsMonthly = houseMonthly + carMonthly + customItemsMonthly;
    const totalMonthlyDreamsOutflow = totalInstallmentsMonthly + weddingMonthlySaving + schoolMonthlyTotal + livingMonthly;

    // Required salary (THP) so that all dreams + living costs fit within (100 - targetSavingPct)% and installments ≤ 30%
    const allowedOutflowRatio = Math.max(0.2, (100 - targetSavingPct) / 100);
    const salaryByOutflow = totalMonthlyDreamsOutflow > 0 ? Math.ceil(totalMonthlyDreamsOutflow / allowedOutflowRatio) : 0;
    const salaryByDebt30 = totalInstallmentsMonthly > 0 ? Math.ceil(totalInstallmentsMonthly / 0.3) : 0;
    const requiredSalary = Math.max(salaryByOutflow, salaryByDebt30);
    const salaryGap = requiredSalary - analysis.salary;

    return {
      currentYear,
      targetYear: safeTargetYear,
      yearsToGoal,
      monthsToGoal,
      projectedAge,
      maxHouseTenor,
      maxHouseTenorMonths,
      maxCarTenorMonths,
      houseTenorMonths,
      carTenorMonths,
      houseTenorYears,
      carTenorYears,
      housePrice,
      carPrice,
      weddingTotal,
      weddingMonthlySaving,
      customItemsBreakdown,
      customItemsMonthly,
      kids,
      schoolPerKid,
      livingMonthly,
      houseMonthly,
      carMonthly,
      schoolMonthlyTotal,
      totalMonthlyDreamsOutflow,
      requiredSalary,
      salaryGap,
    };
  }, [dreamHousePrice, dreamHouseTenorMonths, dreamCarPrice, dreamCarTenorMonths, weddingBudget, dreamCustomItems, childrenCount, schoolCostPerChild, futureLivingMonthly, futureTargetYear, targetSavingPct, analysis.salary, ageInfo]);

  const handleFetchLiveQuote = async () => {
    if (assetType !== 'stock' && assetType !== 'gold' && assetType !== 'bitcoin') {
      setQuoteIsError(false);
      setQuoteMsg(isEn ? 'Manual input is used for this asset type.' : 'Jenis aset ini menggunakan input harga manual.');
      return;
    }
    const tickerQuery = assetSymbol.trim() || assetName.trim();
    if (assetType === 'stock' && !tickerQuery) {
      setQuoteIsError(true);
      setQuoteMsg(isEn ? 'Please enter a stock ticker first (e.g. BBCA).' : 'Masukkan kode saham terlebih dahulu (cth: BBCA).');
      return;
    }
    setQuoteBusy(true);
    setQuoteMsg('');
    setQuoteIsError(false);
    try {
      const params = new URLSearchParams({ type: assetType });
      if (assetType === 'stock') params.set('symbol', tickerQuery);
      const res = await fetch(`/api/assets/quote?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && data.price > 0) {
        setAssetCurrentPrice(formatRupiahInput(Math.round(data.price)));
        if (data.symbol && assetType === 'stock') setAssetSymbol(data.symbol);
        setQuoteIsError(false);
        setQuoteMsg(`${isEn ? 'Live price fetched' : 'Harga live ditemukan'}: ${formatRp(data.price)} (${data.source})`);
      } else {
        setQuoteIsError(true);
        setQuoteMsg(data?.error || (isEn ? 'Live quote unavailable. Please enter price manually.' : 'Harga live tidak tersedia. Silakan input manual.'));
      }
    } catch {
      setQuoteIsError(true);
      setQuoteMsg(isEn ? 'Network error. Please enter price manually.' : 'Gagal menghubungi API harga. Silakan input manual.');
    } finally {
      setQuoteBusy(false);
    }
  };

  const handleRefreshAssetCard = async (asset) => {
    if (!asset || (asset.type !== 'stock' && asset.type !== 'gold' && asset.type !== 'bitcoin')) return;
    try {
      const params = new URLSearchParams({ type: asset.type });
      if (asset.type === 'stock') params.set('symbol', asset.symbol || asset.name);
      const res = await fetch(`/api/assets/quote?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && data.price > 0) {
        setAssets((prev) =>
          prev.map((item) =>
            item.id === asset.id
              ? { ...item, currentPrice: Math.round(data.price), source: data.source || 'Live API' }
              : item
          )
        );
      }
    } catch { }
  };

  const handleAddAsset = async (e) => {
    e.preventDefault();
    const qtyNum = Math.max(0, Number(String(assetQty).replace(',', '.')) || 0);
    const buyNum = CurrencyHelper.parse(assetBuyPrice);
    const manualCurNum = CurrencyHelper.parse(assetCurrentPrice);
    const nowLabel = formatHistoryDate();

    if (assetType === 'stock') {
      const rawTicker = (assetSymbol || assetName).trim().toUpperCase();
      const normTicker = normalizeStockTicker(rawTicker);
      const shareQty = Math.round(qtyNum * 100); // 1 lot = 100 lembar
      if (!normTicker || shareQty <= 0 || buyNum <= 0) {
        setQuoteIsError(true);
        setQuoteMsg(isEn ? 'Enter stock ticker, lot quantity, and last buy price per share.' : 'Isi kode saham, jumlah lot, dan harga beli terakhir per lembar.');
        return;
      }

      const existingStock = (assets || []).find(
        (item) =>
          item.type === 'stock' &&
          normalizeStockTicker(item.symbol || item.name) === normTicker
      );

      let targetId = existingStock?.id || `asset_${Date.now()}`;
      let avgAfterBuy = buyNum;

      if (existingStock) {
        const oldQty = Math.max(0, Number(existingStock.qty) || 0);
        const oldAvg = Math.max(0, Number(existingStock.buyPrice) || Number(existingStock.currentPrice) || 0);
        const totalQty = oldQty + shareQty;
        avgAfterBuy = totalQty > 0 ? Math.round(((oldQty * oldAvg) + (shareQty * buyNum)) / totalQty) : buyNum;
        setAssets((prev) =>
          prev.map((item) =>
            item.id === existingStock.id
              ? { ...item, qty: totalQty, buyPrice: avgAfterBuy, symbol: normTicker, name: normTicker }
              : item
          )
        );
      } else {
        const nextAsset = {
          id: targetId,
          type: 'stock',
          name: normTicker,
          symbol: normTicker,
          qty: shareQty,
          unitLabel: 'lembar',
          buyPrice: buyNum,
          currentPrice: manualCurNum > 0 ? manualCurNum : buyNum,
          source: 'Cek Realtime…',
        };
        setAssets((prev) => [nextAsset, ...prev]);
      }

      setAssetHistory((prev) => [
        {
          id: `ah_${Date.now()}`,
          action: 'BUY',
          type: 'stock',
          symbol: normTicker,
          name: normTicker,
          qty: shareQty,
          lotQty: qtyNum,
          unitLabel: 'lembar',
          price: buyNum,
          avgAfter: avgAfterBuy,
          at: nowLabel,
        },
        ...prev,
      ]);

      setAssetName('');
      setAssetSymbol('');
      setAssetQty('');
      setAssetBuyPrice('');
      setAssetCurrentPrice('');
      setQuoteMsg('');
      setQuoteIsError(false);

      try {
        const res = await fetch(`/api/assets/quote?type=stock&symbol=${encodeURIComponent(normTicker)}`);
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.ok && data.price > 0) {
          setAssets((prev) =>
            prev.map((item) =>
              item.id === targetId
                ? { ...item, currentPrice: Math.round(data.price), symbol: data.symbol || normTicker, source: data.source || 'Live API' }
                : item
            )
          );
          setLastLiveSyncAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        } else if (!existingStock) {
          setAssets((prev) =>
            prev.map((item) => (item.id === targetId ? { ...item, source: 'Harga Beli (Live N/A)' } : item))
          );
        }
      } catch { }
      return;
    }

    if (assetType === 'bitcoin') {
      if (qtyNum <= 0 || buyNum <= 0) {
        setQuoteIsError(true);
        setQuoteMsg(isEn ? 'Enter BTC amount (e.g. 0.01) and last buy price per 1 BTC.' : 'Isi jumlah BTC (cth: 0.01) dan harga beli terakhir per 1 BTC.');
        return;
      }
      const existingBtc = (assets || []).find((item) => item.type === 'bitcoin');
      const targetId = existingBtc?.id || `asset_${Date.now()}`;
      let avgAfterBuy = buyNum;

      if (existingBtc) {
        const oldQty = Math.max(0, Number(existingBtc.qty) || 0);
        const oldAvg = Math.max(0, Number(existingBtc.buyPrice) || Number(existingBtc.currentPrice) || 0);
        const totalQty = Number((oldQty + qtyNum).toFixed(8));
        avgAfterBuy = totalQty > 0 ? Math.round(((oldQty * oldAvg) + (qtyNum * buyNum)) / totalQty) : buyNum;
        setAssets((prev) =>
          prev.map((item) => (item.id === existingBtc.id ? { ...item, qty: totalQty, buyPrice: avgAfterBuy } : item))
        );
      } else {
        const nextAsset = {
          id: targetId,
          type: 'bitcoin',
          name: assetName.trim() || 'Bitcoin (BTC)',
          symbol: 'BTC/IDR',
          qty: qtyNum,
          unitLabel: 'BTC',
          buyPrice: buyNum,
          currentPrice: manualCurNum > 0 ? manualCurNum : buyNum,
          source: 'Cek Realtime…',
        };
        setAssets((prev) => [nextAsset, ...prev]);
      }

      setAssetHistory((prev) => [
        {
          id: `ah_${Date.now()}`,
          action: 'BUY',
          type: 'bitcoin',
          symbol: 'BTC/IDR',
          name: assetName.trim() || existingBtc?.name || 'Bitcoin (BTC)',
          qty: qtyNum,
          unitLabel: 'BTC',
          price: buyNum,
          avgAfter: avgAfterBuy,
          at: nowLabel,
        },
        ...prev,
      ]);

      setAssetName('');
      setAssetSymbol('');
      setAssetQty('');
      setAssetBuyPrice('');
      setAssetCurrentPrice('');
      setQuoteMsg('');
      setQuoteIsError(false);

      try {
        const res = await fetch('/api/assets/quote?type=bitcoin');
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.ok && data.price > 0) {
          setAssets((prev) =>
            prev.map((item) =>
              item.id === targetId
                ? { ...item, currentPrice: Math.round(data.price), source: data.source || 'Live API' }
                : item
            )
          );
          setLastLiveSyncAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        } else if (!existingBtc) {
          setAssets((prev) =>
            prev.map((item) => (item.id === targetId ? { ...item, source: 'Harga Beli (Live N/A)' } : item))
          );
        }
      } catch { }
      return;
    }

    if (assetType === 'gold') {
      if (qtyNum <= 0 || buyNum <= 0) {
        setQuoteIsError(true);
        setQuoteMsg(isEn ? 'Enter gold weight (gram) and last buy price per gram.' : 'Isi berat emas (gram) dan harga beli terakhir per gram.');
        return;
      }
      const existingGold = (assets || []).find((item) => item.type === 'gold');
      const targetId = existingGold?.id || `asset_${Date.now()}`;
      let avgAfterBuy = buyNum;

      if (existingGold) {
        const oldQty = Math.max(0, Number(existingGold.qty) || 0);
        const oldAvg = Math.max(0, Number(existingGold.buyPrice) || Number(existingGold.currentPrice) || 0);
        const totalQty = oldQty + qtyNum;
        avgAfterBuy = totalQty > 0 ? Math.round(((oldQty * oldAvg) + (qtyNum * buyNum)) / totalQty) : buyNum;
        setAssets((prev) =>
          prev.map((item) => (item.id === existingGold.id ? { ...item, qty: totalQty, buyPrice: avgAfterBuy } : item))
        );
      } else {
        const nextAsset = {
          id: targetId,
          type: 'gold',
          name: assetName.trim() || 'Emas (XAU/IDR)',
          symbol: 'XAU/IDR',
          qty: qtyNum,
          unitLabel: 'gram',
          buyPrice: buyNum,
          currentPrice: manualCurNum > 0 ? manualCurNum : buyNum,
          source: 'Cek Realtime…',
        };
        setAssets((prev) => [nextAsset, ...prev]);
      }

      setAssetHistory((prev) => [
        {
          id: `ah_${Date.now()}`,
          action: 'BUY',
          type: 'gold',
          symbol: 'XAU/IDR',
          name: assetName.trim() || existingGold?.name || 'Emas (XAU/IDR)',
          qty: qtyNum,
          unitLabel: 'gram',
          price: buyNum,
          avgAfter: avgAfterBuy,
          at: nowLabel,
        },
        ...prev,
      ]);

      setAssetName('');
      setAssetSymbol('');
      setAssetQty('');
      setAssetBuyPrice('');
      setAssetCurrentPrice('');
      setQuoteMsg('');
      setQuoteIsError(false);

      try {
        const res = await fetch('/api/assets/quote?type=gold');
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.ok && data.price > 0) {
          setAssets((prev) =>
            prev.map((item) =>
              item.id === targetId
                ? { ...item, currentPrice: Math.round(data.price), source: data.source || 'Live API' }
                : item
            )
          );
          setLastLiveSyncAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        } else if (!existingGold) {
          setAssets((prev) =>
            prev.map((item) => (item.id === targetId ? { ...item, source: 'Harga Beli (Live N/A)' } : item))
          );
        }
      } catch { }
      return;
    }

    const curNum = manualCurNum;
    const effectiveBuy = buyNum || curNum;
    if (!assetName.trim() || qtyNum <= 0 || curNum <= 0) {
      setQuoteIsError(true);
      setQuoteMsg(isEn ? 'Fill asset name, quantity, and current price.' : 'Lengkapi nama aset, jumlah, dan harga saat ini.');
      return;
    }
    const nextAsset = {
      id: `asset_${Date.now()}`,
      type: assetType,
      name: assetName.trim(),
      symbol: (assetSymbol || assetName).trim().toUpperCase(),
      qty: qtyNum,
      unitLabel: 'unit',
      buyPrice: effectiveBuy,
      currentPrice: curNum,
      source: 'Manual',
    };
    setAssets((prev) => [nextAsset, ...prev]);
    setAssetHistory((prev) => [
      {
        id: `ah_${Date.now()}`,
        action: 'BUY',
        type: assetType,
        symbol: nextAsset.symbol,
        name: nextAsset.name,
        qty: qtyNum,
        unitLabel: 'unit',
        price: effectiveBuy,
        avgAfter: effectiveBuy,
        at: nowLabel,
      },
      ...prev,
    ]);
    setAssetName('');
    setAssetSymbol('');
    setAssetQty('');
    setAssetBuyPrice('');
    setAssetCurrentPrice('');
    setQuoteMsg('');
    setQuoteIsError(false);
  };

  const handleConfirmSellAsset = (asset) => {
    if (!asset) return;
    const rawInputQty = Math.max(0, Number(String(sellQtyInput).replace(',', '.')) || 0);
    const convertedQty = asset.type === 'stock' ? Math.round(rawInputQty * 100) : rawInputQty;
    const sellQty = Math.min(Number(asset.qty) || 0, convertedQty);
    const sellPrice = CurrencyHelper.parse(sellPriceInput) || Number(asset.currentPrice) || 0;
    if (sellQty <= 0 || sellPrice <= 0) return;

    const avgCost = Number(asset.buyPrice) || Number(asset.currentPrice) || 0;
    const realizedPl = Math.round((sellPrice - avgCost) * sellQty);
    const remainingQty = Math.max(0, (Number(asset.qty) || 0) - sellQty);

    setAssetHistory((prev) => [
      {
        id: `ah_${Date.now()}`,
        action: 'SELL',
        type: asset.type,
        symbol: asset.symbol,
        name: asset.name,
        qty: sellQty,
        lotQty: asset.type === 'stock' ? rawInputQty : undefined,
        unitLabel: asset.unitLabel || 'unit',
        price: sellPrice,
        realizedPl,
        at: formatHistoryDate(),
      },
      ...prev,
    ]);

    if (remainingQty <= 0) {
      setAssets((prev) => prev.filter((item) => item.id !== asset.id));
    } else {
      setAssets((prev) =>
        prev.map((item) => (item.id === asset.id ? { ...item, qty: remainingQty } : item))
      );
    }
    setSellTargetId('');
    setSellQtyInput('');
    setSellPriceInput('');
  };

  const isEn = lang !== 'id';
  const t = I18N[lang] || I18N.en;

  const levelLabel = (lvl) => {
    if (lvl === 'low') return isEn ? 'LOW • Healthy' : 'RENDAH • Sehat';
    if (lvl === 'medium') return isEn ? 'MEDIUM • Caution' : 'SEDANG • Waspada';
    return isEn ? 'HIGH • Over Limit' : 'TINGGI • Melebihi Batas';
  };

  const advisorTips = useMemo(() => {
    const tips = [];
    if (analysis.salary <= 0) {
      tips.push(
        isEn
          ? 'Enter your monthly salary to calculate your debt ratio, spending tier, and minimum income recommendation.'
          : 'Masukkan gaji bulanan Anda untuk menghitung rasio cicilan, kategori pengeluaran, dan rekomendasi gaji minimal.'
      );
      return tips;
    }

    if (analysis.debtLevel === 'high') {
      tips.push(
        isEn
          ? `Your installment ratio is ${analysis.debtRatioPct}% (above the 30% max rule). Trim or refinance ${formatRp(analysis.installment - analysis.maxSafeInstallment)}/mo or avoid new debt.`
          : `Rasio cicilan Anda ${analysis.debtRatioPct}% (melebihi batas aman 30%). Kurangi beban cicilan sebesar ${formatRp(analysis.installment - analysis.maxSafeInstallment)}/bulan atau tunda kredit baru.`
      );
    } else if (analysis.debtLevel === 'medium') {
      tips.push(
        isEn
          ? `Your installment ratio is ${analysis.debtRatioPct}% — within the 30% cap, but avoid taking additional installments.`
          : `Rasio cicilan Anda ${analysis.debtRatioPct}% — masih di bawah batas maksimal 30%, namun sebaiknya jangan menambah cicilan baru.`
      );
    } else if (analysis.installment > 0) {
      tips.push(
        isEn
          ? `Great debt control! Installments are ${analysis.debtRatioPct}% of salary (well below the 30% ceiling).`
          : `Rasio cicilan sangat sehat (${analysis.debtRatioPct}% dari gaji, jauh di bawah batas maksimal 30%).`
      );
    }

    if (analysis.wantsLevel === 'high') {
      tips.push(
        isEn
          ? `Lifestyle/Wants spending (${formatRp(analysis.wantsSpent)} / ${analysis.wantsRatioPct}%) exceeds 30%. Consider trimming ~${formatRp(analysis.wantsSpent - analysis.maxSafeWants)} from F&B or Self Reward.`
          : `Pengeluaran gaya hidup/Wants (${formatRp(analysis.wantsSpent)} / ${analysis.wantsRatioPct}%) melewati batas 30%. Pertimbangkan hemat sekitar ${formatRp(analysis.wantsSpent - analysis.maxSafeWants)} di F&B / Self Reward.`
      );
    }

    if (analysis.savingRatioPct < analysis.savingGoalPct) {
      tips.push(
        isEn
          ? `Current free cashflow is ${analysis.savingRatioPct}% (${formatRp(analysis.netCashflow)}), below your ${analysis.savingGoalPct}% saving target.`
          : `Sisa cashflow saat ini ${analysis.savingRatioPct}% (${formatRp(analysis.netCashflow)}), di bawah target tabungan ${analysis.savingGoalPct}% (${formatRp(analysis.targetMonthlySaving)}).`
      );
    } else {
      tips.push(
        isEn
          ? `Strong savings surplus! You can allocate ${formatRp(analysis.netCashflow)}/mo toward investments or your ${formatRp(analysis.recommendedEmergencyFund)} (6-month) emergency fund.`
          : `Surplus tabungan sangat baik! Anda bisa mengalokasikan ${formatRp(analysis.netCashflow)}/bulan ke investasi atau dana darurat ideal ${formatRp(analysis.recommendedEmergencyFund)} (6× pengeluaran pokok).`
      );
    }

    return tips;
  }, [analysis, isEn]);

  if (!authReady) {
    return (
      <LoadingOverlay
        visible={true}
        text={t.navLoading || 'Memeriksa sesi…'}
        ariaLabel={t.navLoading || 'Memeriksa sesi'}
      />
    );
  }

  const overallStyle = LEVEL_STYLES[analysis.overallLevel];
  const debtStyle = LEVEL_STYLES[analysis.debtLevel];

  return (
    <div className="app-shell">
      <AppNavigation />

      <div className="route-page-head">
        <div>
          <span className="auth-badge">⛰️ {t.navFinancialSub || 'Histori perjalanan & rencanakan keuangan di masa depan'}</span>
          <h2>{t.navFinancial || 'Jalur Keuangan'}</h2>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ minWidth: '105px' }}>
            <CustomSelect
              value={selectedYearStr}
              onChange={(yr) => {
                const candidate = `${yr}-${selectedMonthStr}`;
                if (periodOptions.includes(candidate)) {
                  setSelectedPeriod(candidate);
                } else {
                  const firstInYear = periodOptions.find((p) => p.startsWith(`${yr}-`));
                  setSelectedPeriod(firstInYear || `${yr}-01`);
                }
              }}
              ariaLabel={isEn ? 'Select Year' : 'Pilih Tahun'}
              options={availableYears.map((y) => ({ value: y, label: y }))}
            />
          </div>
          <div style={{ minWidth: '138px' }}>
            <CustomSelect
              value={selectedMonthStr}
              onChange={(mo) => setSelectedPeriod(`${selectedYearStr}-${mo}`)}
              ariaLabel={isEn ? 'Select Month' : 'Pilih Bulan'}
              options={availableMonthsForYear.map((mo) => {
                const idx = Math.max(0, Math.min(11, parseInt(mo, 10) - 1));
                const lbl = isEn ? MONTH_LABELS_EN[idx] : MONTH_LABELS_ID[idx];
                return { value: mo, label: lbl };
              })}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setAdvisorModalOpen(true)}
          >
            🧮 {isEn ? 'Calculate & Advisor' : 'Kalkulasi & Saran'}
          </button>
        </div>
      </div>

      {/* Required Date of Birth Banner if empty */}
      {!ageInfo.valid && (
        <InfoCallout
          variant="warning"
          title={isEn ? 'Birth Date Required' : 'Tanggal Lahir Wajib Diisi'}
          style={{ marginBottom: '16px' }}
          action={(
            <button
              type="button"
              className="btn btn-primary"
              style={{ padding: '6px 14px', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
              onClick={() => window.dispatchEvent(new CustomEvent('catatstruk-open-settings', { detail: { focusBirthDate: true } }))}
            >
              📅 {isEn ? 'Fill Date of Birth' : 'Isi Tanggal Lahir'}
            </button>
          )}
        >
          {isEn
            ? 'Please enter your Date of Birth to calculate your current age & Future State timeline.'
            : 'Wajib isi Tanggal Lahir untuk menghitung umur Anda saat ini & proyeksi Target Masa Depan.'}
        </InfoCallout>
      )}

      {/* Main Current State + Assets Content */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div className="route-grid-2col" style={{ alignItems: 'stretch' }}>
            {/* LEFT: CURRENT STATE INPUTS */}
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%' }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>
                  {isEn ? 'Current State — Profile & Income' : 'Kondisi Saat Ini — Profil & Gaji'}
                </h3>
                <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                  {isEn
                    ? 'Synced with your recorded receipts for the selected month.'
                    : 'Otomatis menghitung total pengeluaran dari struk tercatat pada bulan terpilih.'}
                </p>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap',
                  padding: '10px 12px',
                  borderRadius: '12px',
                  background: 'var(--surface-alt)',
                  border: '1px solid var(--border)',
                }}
              >
                <div>
                  <span className="muted" style={{ fontSize: '0.74rem', display: 'block' }}>
                    {isEn ? 'Current Age (from User Setting)' : 'Umur Saat Ini (dari Pengaturan Akun)'}
                  </span>
                  <strong style={{ fontSize: '0.92rem', color: ageInfo.valid ? 'var(--primary)' : 'var(--text)' }}>
                    🎂 {ageInfo.valid
                      ? (isEn ? `${ageInfo.years} yrs ${ageInfo.months} mos` : `${ageInfo.years} thn ${ageInfo.months} bln`)
                      : (isEn ? 'Birth date not set' : 'Tanggal lahir belum diisi')}
                  </strong>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ fontSize: '0.76rem', padding: '5px 10px' }}
                  onClick={() => window.dispatchEvent(new CustomEvent('catatstruk-open-settings', { detail: { focusBirthDate: true } }))}
                >
                  ⚙️ {isEn ? 'Change in User Setting' : 'Ubah di Pengaturan Akun'}
                </button>
              </div>

              <div className="field">
                <label>{isEn ? 'Take-Home Pay / Monthly Salary (IDR)' : 'Gaji / Pemasukan Bersih Bulanan — THP (Rp)'}</label>
                <div className="currency-input">
                  <span className="currency-prefix">Rp</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={CurrencyHelper.formatInput(monthlySalary)}
                    onChange={(e) => setMonthlySalary(CurrencyHelper.parse(e.target.value))}
                    placeholder="12.000.000"
                  />
                </div>
              </div>

              <div className="field">
                <label>{isEn ? 'Side Income / Freelance / Business (IDR)' : 'Pemasukan Tambahan — Freelance / Bisnis Sampingan (Rp)'}</label>
                <div className="currency-input">
                  <span className="currency-prefix">Rp</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={CurrencyHelper.formatInput(sideIncome)}
                    onChange={(e) => setSideIncome(CurrencyHelper.parse(e.target.value))}
                    placeholder="0"
                  />
                </div>
                {sideIncome > 0 && (
                  <small style={{ display: 'block', marginTop: '4px', fontWeight: 700, color: '#047857' }}>
                    💰 {isEn ? `Total Monthly Income: ${formatRp(analysis.salary)}` : `Total Pemasukan Bulanan: ${formatRp(analysis.salary)}`}
                  </small>
                )}
              </div>

              {/* Interactive Ratio Sliders: 50% Needs / 30% Debt / 10% Self Reward / 0% Offering / 10% Savings */}
              {(() => {
                const totalPct = capNeedsPct + capDebtPct + capRewardPct + capOfferingPct + targetSavingPct;
                const isCustomPreset = capNeedsPct !== 50 || capDebtPct !== 30 || capRewardPct !== 10 || capOfferingPct !== 0 || targetSavingPct !== 10;
                const handleRatioSlide = (key, nextVal, setter) => {
                  const otherSum =
                    (key === 'needs' ? 0 : capNeedsPct) +
                    (key === 'debt' ? 0 : capDebtPct) +
                    (key === 'reward' ? 0 : capRewardPct) +
                    (key === 'offering' ? 0 : capOfferingPct) +
                    (key === 'saving' ? 0 : targetSavingPct);
                  const maxAllowed = Math.max(0, 100 - otherSum);
                  if (nextVal > maxAllowed) {
                    setter(maxAllowed);
                    setRatioWarnMsg(
                      key === 'saving'
                        ? (isEn
                          ? 'Total allocation cannot exceed 100%. Reduce Needs, Installments, or Self Reward first to raise Savings & Invest.'
                          : 'Total alokasi tidak boleh lebih dari 100%. Kurangi pos Kebutuhan, Cicilan, atau Self Reward dulu untuk menaikkan Tabungan & Investasi.')
                        : (isEn
                          ? 'Total allocation cannot exceed 100%. Reduce another category first.'
                          : 'Total alokasi tidak boleh lebih dari 100%. Kurangi pos lain terlebih dahulu.')
                    );
                    return;
                  }
                  setRatioWarnMsg('');
                  setter(nextVal);
                };
                return (
                  <div style={{ padding: '14px', borderRadius: '14px', background: 'var(--surface-alt)', border: '1px solid var(--border)', display: 'grid', gap: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.86rem' }}>
                        {isEn ? 'Salary Ratio Allocation (Max 100%)' : 'Rasio Alokasi Gaji (Maks 100%)'}
                      </strong>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          style={{
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: totalPct <= 100 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)',
                            color: totalPct <= 100 ? '#059669' : '#dc2626',
                          }}
                        >
                          Total: {totalPct}%
                        </span>
                        {isCustomPreset && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                            onClick={() => {
                              setCapNeedsPct(50);
                              setCapDebtPct(30);
                              setCapRewardPct(10);
                              setCapOfferingPct(0);
                              setTargetSavingPct(10);
                              setRatioWarnMsg('');
                            }}
                          >
                            Reset 50-30-10-10
                          </button>
                        )}
                      </div>
                    </div>

                    {[
                      { key: 'needs', label: isEn ? `Needs (Max 50%)` : `Kebutuhan (Maks 50%)`, val: capNeedsPct, max: 50, set: setCapNeedsPct, amt: analysis.maxSafeNeeds },
                      { key: 'debt', label: isEn ? `Installments (Max 30%)` : `Cicilan (Maks 30%)`, val: capDebtPct, max: 30, set: setCapDebtPct, amt: analysis.maxSafeInstallment },
                      { key: 'reward', label: isEn ? `Self Reward (Max 10%)` : `Self Reward (Maks 10%)`, val: capRewardPct, max: 10, set: setCapRewardPct, amt: analysis.maxSafeWants },
                      { key: 'offering', label: isEn ? `Offering / Zakat` : `Persembahan / Zakat`, val: capOfferingPct, max: 100, set: setCapOfferingPct, amt: analysis.maxSafeOffering },
                      { key: 'saving', label: isEn ? `Savings & Invest` : `Tabungan & Investasi`, val: targetSavingPct, max: 100, set: setTargetSavingPct, amt: analysis.targetMonthlySaving, accent: true },
                    ].map((s) => (
                      <div key={s.key} style={{ display: 'grid', gap: '4px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '0.78rem', flexWrap: 'wrap' }}>
                          <span className={s.accent ? '' : 'muted'} style={s.accent ? { fontWeight: 700, color: 'var(--primary)' } : undefined}>
                            {s.label}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                border: '1px solid var(--border)',
                                borderRadius: '8px',
                                background: 'var(--surface)',
                                overflow: 'hidden',
                              }}
                            >
                              <button
                                type="button"
                                aria-label={`Kurangi ${s.label}`}
                                onClick={() => handleRatioSlide(s.key, Math.max(0, s.val - 1), s.set)}
                                style={{
                                  border: 'none',
                                  background: 'transparent',
                                  padding: '2px 7px',
                                  cursor: 'pointer',
                                  fontWeight: 700,
                                  color: 'var(--text-secondary)',
                                  fontSize: '0.82rem',
                                }}
                              >
                                −
                              </button>
                              <div
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  borderLeft: '1px solid var(--border)',
                                  borderRight: '1px solid var(--border)',
                                  padding: '2px 6px',
                                  gap: '1px',
                                }}
                              >
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={String(s.val)}
                                  aria-label={`${s.label} (%)`}
                                  onChange={(e) => {
                                    const digits = e.target.value.replace(/[^\d]/g, '');
                                    if (digits === '') {
                                      handleRatioSlide(s.key, 0, s.set);
                                      return;
                                    }
                                    const num = Math.min(s.max, Math.max(0, parseInt(digits, 10) || 0));
                                    handleRatioSlide(s.key, num, s.set);
                                  }}
                                  style={{
                                    width: '26px',
                                    border: 'none',
                                    borderRadius: 0,
                                    boxShadow: 'none',
                                    textAlign: 'center',
                                    fontSize: '0.78rem',
                                    fontWeight: 700,
                                    padding: 0,
                                    background: 'transparent',
                                    color: 'var(--text)',
                                    outline: 'none',
                                  }}
                                />
                                <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--muted)' }}>%</span>
                              </div>
                              <button
                                type="button"
                                aria-label={`Tambah ${s.label}`}
                                onClick={() => handleRatioSlide(s.key, Math.min(s.max, s.val + 1), s.set)}
                                style={{
                                  border: 'none',
                                  background: 'transparent',
                                  padding: '2px 7px',
                                  cursor: 'pointer',
                                  fontWeight: 700,
                                  color: 'var(--primary)',
                                  fontSize: '0.82rem',
                                }}
                              >
                                +
                              </button>
                            </div>
                            <strong style={{ minWidth: '88px', textAlign: 'right' }}>{formatRp(s.amt)}</strong>
                          </div>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max={s.max}
                          step="1"
                          value={s.val}
                          onChange={(e) => handleRatioSlide(s.key, Number(e.target.value), s.set)}
                          style={{ width: '100%', accentColor: 'var(--primary)' }}
                        />
                      </div>
                    ))}
                    {ratioWarnMsg && (
                      <small style={{ color: '#d97706', fontWeight: 700, lineHeight: 1.4 }}>
                        ⚠️ {ratioWarnMsg}
                      </small>
                    )}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '10px',
                        background: 'rgba(13, 148, 136, 0.08)',
                        border: '1px solid rgba(13, 148, 136, 0.2)',
                        fontSize: '0.76rem',
                        marginTop: '4px',
                      }}
                    >
                      <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                        🎯 {isEn ? 'Dashboard Max Budget (Needs + Debt + Reward)' : 'Max Budget Dashboard (Kebutuhan + Cicilan + Self Reward)'}
                      </span>
                      <strong style={{ color: 'var(--primary)', whiteSpace: 'nowrap' }}>
                        {formatRp(analysis.maxSafeNeeds + analysis.maxSafeInstallment + analysis.maxSafeWants)}
                      </strong>
                    </div>
                  </div>
                );
              })()}
            </section>

            {/* RIGHT: FINANCIAL HISTORY JOURNAL (DEBET / KREDIT) */}
            <section style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {(() => {
                const [yrPart, moPart] = String(selectedPeriod || '').split('-');
                const moIdx = (parseInt(moPart, 10) || 1) - 1;
                const fullMonthsId = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
                const fullMonthsEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
                const periodLabel = yrPart && moPart
                  ? `${(isEn ? fullMonthsEn : fullMonthsId)[moIdx] || moPart} - ${yrPart}`
                  : selectedPeriod;

                return (
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1 }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.05rem' }}>
                        📒 {isEn ? `Financial History ${periodLabel}` : `Histori Keuangan ${periodLabel}`}
                      </h3>
                      <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.82rem' }}>
                        {isEn
                          ? 'Accounting journal view: Debit (Inflow) on the left, Credit (Outflow) on the right.'
                          : 'Tampilan jurnal kas: Debet (Pemasukan) di kolom kiri, Kredit (Pengeluaran) di kolom kanan.'}
                      </p>
                    </div>

                    {/* Journal Column Headers */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr minmax(128px, auto) minmax(128px, auto)',
                        gap: '8px',
                        padding: '6px 12px',
                        borderRadius: '10px',
                        background: 'var(--surface-alt)',
                        border: '1px solid var(--border)',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.03em',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <span>{isEn ? 'Account / Category' : 'Pos / Kategori'}</span>
                      <span style={{ textAlign: 'right', color: '#059669' }}>{isEn ? 'Debit (Dr)' : 'Debet (Dr)'}</span>
                      <span style={{ textAlign: 'right', color: '#dc2626' }}>{isEn ? 'Credit (Cr)' : 'Kredit (Cr)'}</span>
                    </div>

                    <div style={{ display: 'grid', gap: '8px' }}>
                      {/* TOP ROW: INCOME (DEBET / LEFT) */}
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: '12px',
                          background: 'rgba(16, 185, 129, 0.08)',
                          border: '1px solid rgba(16, 185, 129, 0.28)',
                          display: 'grid',
                          gridTemplateColumns: '1fr minmax(128px, auto) minmax(128px, auto)',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '0.86rem', color: '#065f46' }}>
                              💰 {isEn ? 'Base Salary (THP)' : 'Gaji Pokok (THP)'}
                            </strong>
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '1px 7px',
                                borderRadius: '999px',
                                background: 'rgba(16, 185, 129, 0.16)',
                                color: '#047857',
                              }}
                            >
                              {isEn ? 'Cash In' : 'Kas Masuk'}
                            </span>
                          </div>
                          <small className="muted" style={{ fontSize: '0.75rem', display: 'block', marginTop: '2px' }}>
                            {isEn ? `Base salary for ${periodLabel}` : `Gaji utama bulan ${periodLabel}`}
                          </small>
                        </div>
                        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <strong style={{ fontSize: '0.86rem', color: '#059669' }}>
                            {formatRp(analysis.baseSalary)}
                          </strong>
                        </div>
                        <div style={{ textAlign: 'right', color: 'var(--muted)', fontSize: '0.82rem' }}>—</div>
                      </div>

                      {/* SIDE INCOME ROW (DEBET / LEFT) */}
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: '12px',
                          background: analysis.sideIncome > 0 ? 'rgba(16, 185, 129, 0.08)' : 'var(--surface-alt)',
                          border: `1px solid ${analysis.sideIncome > 0 ? 'rgba(16, 185, 129, 0.28)' : 'var(--border)'}`,
                          display: 'grid',
                          gridTemplateColumns: '1fr minmax(128px, auto) minmax(128px, auto)',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '0.86rem', color: analysis.sideIncome > 0 ? '#065f46' : 'inherit' }}>
                              💼 {isEn ? 'Side Income (Freelance / Business)' : 'Pemasukan Tambahan (Freelance / Bisnis)'}
                            </strong>
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '1px 7px',
                                borderRadius: '999px',
                                background: 'rgba(16, 185, 129, 0.16)',
                                color: '#047857',
                              }}
                            >
                              {isEn ? 'Cash In' : 'Kas Masuk'}
                            </span>
                          </div>
                          <small className="muted" style={{ fontSize: '0.75rem', display: 'block', marginTop: '2px' }}>
                            {isEn ? 'Freelance, consulting, side business, bonus' : 'Jasa freelance, bisnis sampingan, komisi / bonus'}
                          </small>
                        </div>
                        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <strong style={{ fontSize: '0.86rem', color: analysis.sideIncome > 0 ? '#059669' : 'var(--muted)' }}>
                            {formatRp(analysis.sideIncome)}
                          </strong>
                        </div>
                        <div style={{ textAlign: 'right', color: 'var(--muted)', fontSize: '0.82rem' }}>—</div>
                      </div>

                      {/* EXPENSE ROWS (KREDIT / RIGHT) */}
                      {ADVISOR_CATEGORIES.map((cat) => {
                        const amt = analysis.buckets[cat.key] || 0;
                        const pct = analysis.salary > 0 ? Math.round((amt / analysis.salary) * 1000) / 10 : (amt > 0 ? 100 : 0);
                        const hasMaxCap = cat.key !== 'offering';
                        const capPct =
                          cat.key === 'cicilan'
                            ? capDebtPct
                            : cat.key === 'daily'
                              ? capNeedsPct
                              : cat.key === 'self_reward'
                                ? capRewardPct
                                : cat.key === 'offering'
                                  ? null
                                  : cat.capPct;
                        const isOver = hasMaxCap && amt > 0 && pct > capPct;
                        const isNear = hasMaxCap && !isOver && amt > 0 && capPct > 0 && pct >= capPct * 0.8;
                        const overBy = hasMaxCap ? Math.round((pct - capPct) * 10) / 10 : 0;
                        return (
                          <div
                            key={cat.key}
                            style={{
                              padding: '10px 12px',
                              borderRadius: '12px',
                              background: isOver ? '#fef2f2' : isNear ? '#fffbeb' : 'var(--surface-alt)',
                              border: `1px solid ${isOver ? '#fca5a5' : isNear ? '#fcd34d' : 'var(--border)'}`,
                              display: 'grid',
                              gap: '6px',
                              transition: 'all 0.2s ease',
                            }}
                          >
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr minmax(128px, auto) minmax(128px, auto)', alignItems: 'center', gap: '8px' }}>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  <strong style={{ fontSize: '0.86rem' }}>
                                    {isEn ? cat.labelEn : cat.labelId}
                                  </strong>
                                  {hasMaxCap && (
                                    <span
                                      style={{
                                        fontSize: '0.7rem',
                                        fontWeight: 700,
                                        padding: '1px 7px',
                                        borderRadius: '999px',
                                        background: isOver ? '#fee2e2' : isNear ? '#fef3c7' : 'rgba(13, 148, 136, 0.1)',
                                        color: isOver ? '#b91c1c' : isNear ? '#b45309' : 'var(--primary)',
                                      }}
                                    >
                                      {isEn ? `Max ${capPct}%` : `Maks ${capPct}%`}
                                    </span>
                                  )}
                                </div>
                                <small className="muted" style={{ fontSize: '0.75rem', display: 'block', marginTop: '2px' }}>
                                  {isEn ? cat.descEn : cat.descId}
                                </small>
                              </div>
                              <div style={{ textAlign: 'right', color: 'var(--muted)', fontSize: '0.82rem' }}>—</div>
                              <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                <strong style={{ fontSize: '0.86rem', display: 'block', color: isOver ? '#b91c1c' : isNear ? '#b45309' : 'inherit' }}>
                                  {formatRp(amt)}
                                </strong>
                                <span
                                  style={{
                                    fontSize: '0.72rem',
                                    fontWeight: 700,
                                    color: isOver ? '#dc2626' : isNear ? '#d97706' : 'var(--muted)',
                                  }}
                                >
                                  {pct}% {isEn ? 'of salary' : 'dari gaji'}
                                </span>
                              </div>
                            </div>
                            {isOver && (
                              <div
                                style={{
                                  fontSize: '0.74rem',
                                  fontWeight: 600,
                                  color: '#b91c1c',
                                  background: '#fee2e2',
                                  padding: '5px 8px',
                                  borderRadius: '8px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                }}
                              >
                                <span>⚠️</span>
                                <span>
                                  {isEn
                                    ? `Exceeds ${capPct}% limit by +${overBy}% (${formatRp(Math.max(0, amt - Math.round((analysis.salary * capPct) / 100)))})`
                                    : `Melebihi batas ${capPct}% sebesar +${overBy}% (${formatRp(Math.max(0, amt - Math.round((analysis.salary * capPct) / 100)))})`}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Journal Total & Net Balance Footer */}
                    <div
                      style={{
                        marginTop: 'auto',
                        padding: '10px 12px',
                        borderRadius: '12px',
                        background: 'var(--surface-alt)',
                        border: '1px solid var(--border)',
                        display: 'grid',
                        gap: '6px',
                      }}
                    >
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr minmax(128px, auto) minmax(128px, auto)', gap: '8px', alignItems: 'center', fontSize: '0.82rem' }}>
                        <strong>{isEn ? 'Journal Total' : 'Total Jurnal'}</strong>
                        <strong style={{ textAlign: 'right', color: '#059669', whiteSpace: 'nowrap' }}>{formatRp(analysis.salary)}</strong>
                        <strong style={{ textAlign: 'right', color: '#dc2626', whiteSpace: 'nowrap' }}>{formatRp(analysis.totalOutflow)}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px', borderTop: '1px dashed var(--border)', fontSize: '0.82rem', gap: '10px' }}>
                        <span className="muted">{isEn ? 'Net Cash Balance (Dr - Cr)' : 'Saldo Bersih (Debet − Kredit)'}</span>
                        <strong style={{ color: analysis.netCashflow >= 0 ? '#059669' : '#dc2626', whiteSpace: 'nowrap' }}>
                          {formatRp(analysis.netCashflow)}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </section>
          </div>

          {/* TANJAKAN GAJI & PENGELUARAN (DULU -> SEKARANG) */}
          {(() => {
            const currentYearNum = new Date().getFullYear();
            const sortedPast = [...salaryJourney]
              .map((st) => ({
                ...st,
                salary: Math.max(0, Number(st?.salary) || 0),
                monthlyExpense: Math.max(0, Number(st?.monthlyExpense ?? st?.expense) || 0),
              }))
              .sort((a, b) => (Number(a.year) || 0) - (Number(b.year) || 0));
            const safeRatioPct = (num, den) => {
              const n = Number(num);
              const d = Number(den);
              if (!Number.isFinite(n) || !Number.isFinite(d) || d <= 0) return 0;
              return Math.round((n / d) * 100);
            };
            const currentPlannedExpense = analysis.maxSafeNeeds + analysis.maxSafeInstallment + analysis.maxSafeWants;
            const currentActualExpense = analysis.totalOutflow;
            const currentDisplayExpense = currentActualExpense > 0 ? currentActualExpense : currentPlannedExpense;
            const currentStep = {
              id: '__current__',
              year: currentYearNum,
              label: isEn ? 'Current (Now)' : 'Sekarang (Saat Ini)',
              salary: Math.max(0, (Number(monthlySalary) || 0) + (Number(sideIncome) || 0)),
              monthlyExpense: Math.max(0, Number(currentDisplayExpense) || 0),
              isCurrent: true,
              isActualExpense: currentActualExpense > 0,
            };
            const timelineSteps = [...sortedPast, currentStep];
            const maxBarVal = Math.max(1, ...timelineSteps.map((st) => Math.max(Number(st.salary) || 0, Number(st.monthlyExpense) || 0)));
            const firstPast = sortedPast[0] || null;
            const salaryGrowthPct = firstPast && firstPast.salary > 0
              ? safeRatioPct(currentStep.salary - firstPast.salary, firstPast.salary)
              : null;
            const salaryMultiple = firstPast && firstPast.salary > 0 && Number.isFinite(currentStep.salary / firstPast.salary)
              ? (currentStep.salary / firstPast.salary).toFixed(1)
              : null;
            const firstExpRatio = firstPast
              ? safeRatioPct(firstPast.monthlyExpense, firstPast.salary)
              : 0;
            const nowExpRatio = safeRatioPct(currentStep.monthlyExpense, currentStep.salary);

            const handleAddJourneyMilestone = (e) => {
              e.preventDefault();
              const yr = Math.max(1980, Math.min(currentYearNum, parseInt(journeyYear, 10) || currentYearNum - 1));
              const sal = Math.max(0, Number(journeySalary) || 0);
              const exp = Math.max(0, Number(journeyExpense) || 0);
              if (sal <= 0) return;
              const lbl = String(journeyLabel || '').trim() || (sortedPast.length === 0 ? (isEn ? 'First Salary' : 'Gaji Pertama') : (isEn ? `Career Step ${yr}` : `Tahap Karir ${yr}`));
              setSalaryJourney((prev) => [
                ...prev,
                { id: `sj_${Date.now()}`, year: yr, label: lbl, salary: sal, monthlyExpense: exp },
              ]);
              setJourneyLabel('');
              setJourneySalary(0);
              setJourneyExpense(0);
              setJourneyFormOpen(false);
            };

            return (
              <section className="card" style={{ display: 'grid', gap: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>
                      ⛰️ {isEn ? 'Financial Path — First Salary to Now' : 'Jalur Gaji & Pengeluaran (Dulu → Sekarang)'}
                    </h3>
                    <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                      {isEn
                        ? 'Compare your first salary & past spending against today to track growth and lifestyle inflation.'
                        : 'Catat perjalanan dari gaji pertama hingga sekarang serta bandingkan pengeluaran dulu vs sekarang.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.82rem', padding: '7px 12px' }}
                    onClick={() => setJourneyFormOpen((v) => !v)}
                  >
                    {journeyFormOpen
                      ? (isEn ? 'Close Form' : 'Tutup Form')
                      : (isEn ? '+ Add Past Milestone' : '+ Tambah Histori Gaji')}
                  </button>
                </div>

                {/* Add Past Milestone Form */}
                {journeyFormOpen && (
                  <form
                    onSubmit={handleAddJourneyMilestone}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '12px',
                      background: 'var(--surface-alt)',
                      border: '1px solid var(--border)',
                      display: 'grid',
                      gap: '10px',
                    }}
                  >
                    <div className="form-grid" style={{ alignItems: 'end' }}>
                      <div className="field">
                        <label>{isEn ? 'Year' : 'Tahun'}</label>
                        <input
                          type="number"
                          min="1980"
                          max={currentYearNum}
                          value={journeyYear}
                          onChange={(e) => setJourneyYear(e.target.value)}
                          placeholder="2019"
                        />
                      </div>
                      <div className="field">
                        <label>{isEn ? 'Milestone / Role' : 'Tahap / Keterangan'}</label>
                        <input
                          type="text"
                          value={journeyLabel}
                          onChange={(e) => setJourneyLabel(e.target.value)}
                          placeholder={isEn ? 'e.g. First Job / Promotion' : 'cth: Gaji Pertama / Promosi'}
                        />
                      </div>
                    </div>
                    <div className="form-grid" style={{ alignItems: 'end' }}>
                      <div className="field">
                        <label>{isEn ? 'Monthly Salary Then (Rp)' : 'Gaji / Bulan Saat Itu (Rp)'}</label>
                        <div className="currency-input">
                          <span className="currency-prefix">Rp</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={CurrencyHelper.formatInput(journeySalary)}
                            onChange={(e) => setJourneySalary(CurrencyHelper.parse(e.target.value))}
                            placeholder="4.500.000"
                          />
                        </div>
                      </div>
                      <div className="field">
                        <label>{isEn ? 'Avg Monthly Expense Then (Rp)' : 'Rata-rata Pengeluaran / Bln Saat Itu (Rp)'}</label>
                        <div className="currency-input">
                          <span className="currency-prefix">Rp</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={CurrencyHelper.formatInput(journeyExpense)}
                            onChange={(e) => setJourneyExpense(CurrencyHelper.parse(e.target.value))}
                            placeholder="3.500.000"
                          />
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                      <button type="button" className="btn btn-secondary" onClick={() => setJourneyFormOpen(false)}>
                        {isEn ? 'Cancel' : 'Batal'}
                      </button>
                      <button type="submit" className="btn btn-primary">
                        {isEn ? 'Save Milestone' : 'Simpan Histori'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Dulu vs Sekarang Comparison Cards */}
                {firstPast ? (
                  <div className="form-grid" style={{ alignItems: 'stretch' }}>
                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: '12px',
                        background: 'rgba(16, 185, 129, 0.08)',
                        border: '1px solid rgba(16, 185, 129, 0.25)',
                        display: 'grid',
                        gap: '4px',
                      }}
                    >
                      <span className="muted" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                        📈 {isEn ? `Salary Climb (${firstPast.year} → ${currentYearNum})` : `Kenaikan Gaji (${firstPast.year} → ${currentYearNum})`}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                        <span className="muted" style={{ fontSize: '0.82rem' }}>{formatRp(firstPast.salary)}</span>
                        <span>→</span>
                        <strong style={{ fontSize: '1.02rem', color: '#047857' }}>{formatRp(analysis.salary)}</strong>
                      </div>
                      {salaryGrowthPct !== null && (
                        <small style={{ fontWeight: 700, color: salaryGrowthPct >= 0 ? '#059669' : '#dc2626' }}>
                          {salaryGrowthPct >= 0 ? `+${salaryGrowthPct}% (${salaryMultiple}x lipat)` : `${salaryGrowthPct}%`}
                        </small>
                      )}
                    </div>

                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: '12px',
                        background: 'var(--surface-alt)',
                        border: '1px solid var(--border)',
                        display: 'grid',
                        gap: '4px',
                      }}
                    >
                      <span className="muted" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                        🧾 {isEn ? 'Expense Shift (Past vs Now)' : 'Perbandingan Pengeluaran (Dulu vs Sekarang)'}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                        <span className="muted" style={{ fontSize: '0.82rem' }}>
                          {formatRp(firstPast.monthlyExpense)} ({firstExpRatio ?? 0}%)
                        </span>
                        <span>→</span>
                        <strong style={{ fontSize: '1.02rem' }}>
                          {formatRp(currentDisplayExpense)} ({nowExpRatio}%)
                        </strong>
                      </div>
                      <small className="muted" style={{ fontSize: '0.74rem' }}>
                        {firstExpRatio !== null && nowExpRatio <= firstExpRatio
                          ? (isEn ? '✅ Expense ratio improved — lifestyle inflation is well controlled.' : '✅ Rasio pengeluaran membaik — gaya hidup terjaga sehat.')
                          : (isEn ? '💡 Watch lifestyle inflation as income grows.' : '💡 Pantau kenaikan gaya hidup seiring naiknya penghasilan.')}
                      </small>
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '12px',
                      background: 'var(--surface-alt)',
                      border: '1px dashed var(--border)',
                      fontSize: '0.8rem',
                    }}
                  >
                    <span className="muted">
                      {isEn
                        ? 'Add your first salary milestone above to see your income climb and past vs present spending comparison.'
                        : 'Klik "+ Tambah Histori Gaji" untuk mencatat gaji pertama & pengeluaran dulu agar terlihat perbandingan dulu vs sekarang.'}
                    </span>
                  </div>
                )}

                {/* Chronological Timeline Bars */}
                <div style={{ display: 'grid', gap: '10px' }}>
                  {timelineSteps.map((st) => {
                    const salVal = Math.max(0, Number(st.salary) || 0);
                    const expVal = Math.max(0, Number(st.monthlyExpense ?? st.expense) || 0);
                    const salPct = safeRatioPct(salVal, maxBarVal);
                    const expPct = safeRatioPct(expVal, maxBarVal);
                    const expOfSal = safeRatioPct(expVal, salVal);
                    const surplus = Math.max(0, salVal - expVal);
                    return (
                      <div
                        key={st.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '12px',
                          background: st.isCurrent ? 'rgba(13, 148, 136, 0.06)' : 'var(--surface-alt)',
                          border: `1px solid ${st.isCurrent ? 'rgba(13, 148, 136, 0.3)' : 'var(--border)'}`,
                          display: 'grid',
                          gap: '6px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span
                              style={{
                                fontSize: '0.72rem',
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: st.isCurrent ? 'var(--primary)' : 'var(--surface)',
                                color: st.isCurrent ? '#fff' : 'var(--text)',
                                border: st.isCurrent ? 'none' : '1px solid var(--border)',
                              }}
                            >
                              {st.year}
                            </span>
                            <strong style={{ fontSize: '0.86rem' }}>{st.label}</strong>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span className="muted" style={{ fontSize: '0.74rem' }}>
                              {isEn ? `Saved ~${formatRp(surplus)}/mo` : `Sisa ~${formatRp(surplus)}/bln`}
                            </span>
                            {!st.isCurrent && (
                              <button
                                type="button"
                                className="icon-btn"
                                title={isEn ? 'Delete milestone' : 'Hapus histori'}
                                aria-label="Hapus histori"
                                onClick={() =>
                                  setConfirmState({
                                    title: isEn ? 'Delete Salary Milestone?' : 'Hapus Histori Gaji?',
                                    message: isEn
                                      ? `Delete milestone "${st.label} (${st.year})"?`
                                      : `Apakah Anda yakin ingin menghapus histori "${st.label} (${st.year})"?`,
                                    onConfirm: () => {
                                      setSalaryJourney((prev) => prev.filter((item) => item.id !== st.id));
                                      setConfirmState(null);
                                    },
                                  })
                                }
                                style={{ width: '28px', height: '28px', padding: 0 }}
                              >
                                <TrashIcon size={14} />
                              </button>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'grid', gap: '4px', fontSize: '0.76rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span className="muted" style={{ width: '82px', flexShrink: 0 }}>{isEn ? 'Salary' : 'Gaji'}</span>
                            <div style={{ flex: 1, height: '8px', borderRadius: '999px', background: 'rgba(15, 23, 42, 0.08)', overflow: 'hidden' }}>
                              <div style={{ width: `${Math.min(100, salPct)}%`, height: '100%', borderRadius: '999px', background: 'var(--primary)' }} />
                            </div>
                            <strong style={{ minWidth: '100px', textAlign: 'right', color: '#047857' }}>{formatRp(st.salary)}</strong>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span className="muted" style={{ width: '82px', flexShrink: 0 }}>{isEn ? 'Expense' : 'Pengeluaran'}</span>
                            <div style={{ flex: 1, height: '8px', borderRadius: '999px', background: 'rgba(15, 23, 42, 0.08)', overflow: 'hidden' }}>
                              <div style={{ width: `${Math.min(100, expPct)}%`, height: '100%', borderRadius: '999px', background: expOfSal > 80 ? '#ef4444' : '#f59e0b' }} />
                            </div>
                            <span style={{ minWidth: '100px', textAlign: 'right', fontWeight: 700 }}>
                              {formatRp(st.monthlyExpense)} <small className="muted">({expOfSal}%)</small>
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })()}

          {/* ITINERARY SAVINGS PLANNING SECTION */}
          {(() => {
            const todayIso = DatePickerHelper.getTodayISO();
            const todayMs = Date.parse(`${todayIso}T00:00:00`);
            const monthTokenMap = {
              jan: '01', januari: '01', january: '01',
              feb: '02', februari: '02', february: '02',
              mar: '03', maret: '03', march: '03',
              apr: '04', april: '04',
              mei: '05', may: '05',
              jun: '06', juni: '06', june: '06',
              jul: '07', juli: '07', july: '07',
              agt: '08', agu: '08', agustus: '08', aug: '08', august: '08',
              sep: '09', sept: '09', september: '09',
              okt: '10', oktober: '10', oct: '10', october: '10',
              nov: '11', november: '11',
              des: '12', desember: '12', dec: '12', december: '12',
            };
            const parseDepartureFromPlan = (plan) => {
              const direct = String(plan?.startDate || plan?.departureDate || '').slice(0, 10);
              if (/^\d{4}-\d{2}-\d{2}$/.test(direct)) return direct;
              const title = String(plan?.title || '');
              const match = title.match(/(\d{1,2})(?:\s*[–\-]\s*\d{1,2})?\s+([A-Za-z]+)\s+(\d{4})/);
              if (match) {
                const dd = String(Math.min(28, Math.max(1, parseInt(match[1], 10) || 1))).padStart(2, '0');
                const mm = monthTokenMap[match[2].toLowerCase()];
                const yyyy = match[3];
                if (mm) return `${yyyy}-${mm}-${dd}`;
              }
              const yrOnly = title.match(/\b(20\d{2})\b/);
              if (yrOnly) return `${yrOnly[1]}-06-01`;
              const fallback = new Date(todayMs + 180 * 86400000);
              return fallback.toISOString().slice(0, 10);
            };
            const normalizeTargetIso = (rawVal, plan) => {
              const s = String(rawVal || '').trim();
              if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
              if (/^\d{4}-\d{2}$/.test(s)) return `${s}-01`;
              return parseDepartureFromPlan(plan);
            };

            const computedItins = itineraryPlans
              .filter((plan) => !isItineraryExpired(plan, todayIso))
              .map((plan) => {
              const currency = resolvePlanCurrency(plan);
              const itemsSum = Array.isArray(plan.items)
                ? plan.items.reduce((s, it) => s + Math.max(0, Number(it.cost) || 0), 0)
                : 0;
              const rawBudget = Number(plan.limit) > 0 ? Number(plan.limit) : itemsSum;
              const fxRate = APPROX_FX_TO_IDR[currency] || 1;
              const targetIdr = Math.round(rawBudget * fxRate);

              const confirmedPaidRaw = computeConfirmedAgendaActual(plan.items);
              const confirmedPaidIdr = Math.round(confirmedPaidRaw * fxRate);
              const linkedTxPaidIdr = (Array.isArray(transactions) ? transactions : [])
                .filter((tx) => tx && tx.status !== 'outstanding' && tx.itineraryId === plan.id)
                .reduce((s, tx) => s + Math.max(0, Number(tx.total) || 0), 0);
              const alreadyPaidIdr = Math.max(confirmedPaidIdr, linkedTxPaidIdr);
              const remainingToSaveIdr = Math.max(0, targetIdr - alreadyPaidIdr);

              const targetDateIso = normalizeTargetIso(itineraryTargets[plan.id] || plan.targetMonth, plan);
              const targetMs = Date.parse(`${targetDateIso}T00:00:00`);
              const daysLeft = Number.isFinite(targetMs) ? Math.max(0, Math.ceil((targetMs - todayMs) / 86400000)) : 30;
              const monthsLeft = Math.max(1, Math.floor(daysLeft / 30));
              const monthlyNeed = remainingToSaveIdr > 0 ? Math.ceil(remainingToSaveIdr / monthsLeft) : 0;
              return {
                ...plan,
                currency,
                rawBudget,
                targetIdr,
                alreadyPaidIdr,
                remainingToSaveIdr,
                targetDateIso,
                daysLeft,
                monthsLeft,
                monthlyNeed,
              };
            });

            const totalItinMonthlyNeed = computedItins.reduce((s, p) => s + p.monthlyNeed, 0);
            const savingShortfall = totalItinMonthlyNeed - analysis.targetMonthlySaving;

            return (
              <section className="card" style={{ display: 'grid', gap: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>
                      ✈️ {isEn ? 'Itinerary Savings Planner' : 'Rencana Tabungan Itinerary'}
                    </h3>
                    <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                      {isEn
                        ? 'Funds must be ready before your departure/flight date. Pre-paid items (e.g. flight tickets) are automatically deducted from the remaining savings target.'
                        : 'Dana dihitung agar terkumpul sebelum tanggal keberangkatan / flight. Biaya yang sudah dibayar di awal (mis. tiket pesawat) otomatis dikurangi dari sisa target nabung.'}
                    </p>
                  </div>
                  <Link href="/itinerary" className="btn btn-secondary" style={{ fontSize: '0.82rem', padding: '7px 12px', textDecoration: 'none' }}>
                    {isEn ? 'Manage Itineraries →' : 'Kelola Itinerary →'}
                  </Link>
                </div>

                {computedItins.length === 0 ? (
                  <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                    {isEn ? 'No itinerary plans yet. Create one on the Itinerary page to calculate monthly savings.' : 'Belum ada rencana itinerary. Buat rencana di halaman Itinerary untuk melihat simulasi tabungan bulanannya.'}
                  </p>
                ) : (
                  <>
                    <div style={{ display: 'grid', gap: '10px' }}>
                      {computedItins.map((p) => (
                        <div
                          key={p.id}
                          style={{
                            padding: '12px 14px',
                            borderRadius: '12px',
                            background: 'var(--surface-alt)',
                            border: '1px solid var(--border)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '12px',
                          }}
                        >
                          <div style={{ minWidth: '220px', flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: '0.92rem' }}>{p.title || (isEn ? 'Untitled Trip' : 'Rencana Trip')}</strong>
                              <span
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: p.daysLeft <= 30 ? '#fee2e2' : 'rgba(13, 148, 136, 0.12)',
                                  color: p.daysLeft <= 30 ? '#b91c1c' : 'var(--primary)',
                                }}
                              >
                                {p.daysLeft > 0
                                  ? (isEn ? `${p.monthsLeft} mos (${p.daysLeft}d) left` : `${p.monthsLeft} bln (${p.daysLeft} hr) lagi`)
                                  : (isEn ? 'Departure reached' : 'Sudah masuk tanggal')}
                              </span>
                            </div>
                            <small className="muted" style={{ fontSize: '0.78rem', display: 'block', marginTop: '3px' }}>
                              {isEn ? 'Total Budget:' : 'Total Biaya:'}{' '}
                              <strong>
                                {p.currency !== 'IDR'
                                  ? `${formatItineraryMoney(p.rawBudget, p.currency)} ≈ ${formatRp(p.targetIdr)}`
                                  : formatRp(p.targetIdr)}
                              </strong>
                              {p.alreadyPaidIdr > 0 && (
                                <>
                                  {' • '}
                                  <span style={{ color: '#047857', fontWeight: 700 }}>
                                    {isEn ? `Paid: ${formatRp(p.alreadyPaidIdr)}` : `Sudah bayar (tiket/DP): ${formatRp(p.alreadyPaidIdr)}`}
                                  </span>
                                  {' • '}
                                  <strong>
                                    {isEn ? `Remaining: ${formatRp(p.remainingToSaveIdr)}` : `Sisa target: ${formatRp(p.remainingToSaveIdr)}`}
                                  </strong>
                                </>
                              )}
                            </small>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '210px' }}>
                            <span className="muted" style={{ fontSize: '0.74rem', whiteSpace: 'nowrap' }}>
                              {isEn ? 'Departure:' : 'Tgl Berangkat:'}
                            </span>
                            <div style={{ flex: 1, minWidth: '155px' }}>
                              <CustomDatePicker
                                id={`itin-target-date-${p.id}`}
                                value={p.targetDateIso}
                                minDate={todayIso}
                                placeholder={isEn ? 'Pick departure date' : 'Pilih tgl berangkat'}
                                ariaLabel={isEn ? 'Departure Date' : 'Tanggal Keberangkatan'}
                                onChange={(val) => {
                                  if (!val) return;
                                  setItineraryTargets((prev) => ({ ...prev, [p.id]: val }));
                                }}
                              />
                            </div>
                          </div>

                          <div style={{ textAlign: 'right', minWidth: '130px' }}>
                            <span className="muted" style={{ fontSize: '0.72rem', display: 'block' }}>
                              {isEn ? 'Save / month' : 'Butuh nabung / bln'}
                            </span>
                            <strong style={{ fontSize: '0.96rem', color: p.monthlyNeed <= 0 ? '#059669' : 'var(--primary)' }}>
                              {p.monthlyNeed <= 0 ? (isEn ? 'Paid Off' : 'Lunas') : formatRp(p.monthlyNeed)}
                            </strong>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: '12px',
                        background: savingShortfall > 0 ? '#fffbeb' : '#f0fdf4',
                        border: `1px solid ${savingShortfall > 0 ? '#fcd34d' : '#86efac'}`,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '10px',
                        fontSize: '0.82rem',
                      }}
                    >
                      <span>
                        <strong>{isEn ? 'Total Itinerary Savings Needed:' : 'Total Kebutuhan Nabung Itinerary:'}</strong>{' '}
                        <strong>{formatRp(totalItinMonthlyNeed)}/bln</strong>
                        <span className="muted">
                          {' '}({isEn ? `vs ${formatRp(analysis.targetMonthlySaving)}/bln Savings & Invest` : `vs ${formatRp(analysis.targetMonthlySaving)}/bln alokasi Tabungan & Investasi`})
                        </span>
                      </span>
                      <strong style={{ color: savingShortfall > 0 ? '#b45309' : '#15803d' }}>
                        {savingShortfall > 0
                          ? (isEn ? `⚠️ Short ${formatRp(savingShortfall)}/mo` : `⚠️ Kurang ${formatRp(savingShortfall)}/bln`)
                          : (isEn ? `✅ Covered (surplus ${formatRp(Math.abs(savingShortfall))}/mo)` : `✅ Tercukupi (sisa ${formatRp(Math.abs(savingShortfall))}/bln)`)}
                      </strong>
                    </div>
                  </>
                )}
              </section>
            );
          })()}

          {/* CURRENT ASSETS SECTION INSIDE CURRENT STATE */}
          <div className="route-grid-2col" style={{ alignItems: 'stretch' }}>
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '14px', height: '100%' }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>
                  📈 {isEn ? 'Current Asset Ownership' : 'Kepemilikan Aset Saat Ini'}
                </h3>
                <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                  {isEn
                    ? 'Stocks, gold, mutual funds & cash as your financial foundation.'
                    : 'Catat saham, emas, reksadana & kas sebagai pedoman kekayaan.'}
                </p>
              </div>

              <form onSubmit={handleAddAsset} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="field">
                  <label>{isEn ? 'Asset Category' : 'Jenis Aset'}</label>
                  <CustomSelect
                    value={assetType}
                    onChange={(val) => {
                      setAssetType(val);
                      setQuoteMsg('');
                      setQuoteIsError(false);
                    }}
                    options={ASSET_TYPES.map((at) => ({
                      value: at.value,
                      label: `${at.icon} ${isEn ? at.labelEn : at.labelId}`,
                    }))}
                  />
                </div>

                {assetType === 'stock' ? (
                  <div className="field">
                    <label>{isEn ? 'Stock Ticker (e.g. BBCA, BBRI)' : 'Kode Saham / Ticker (cth: BBCA, BBRI)'}</label>
                    <input
                      type="text"
                      value={assetSymbol}
                      onChange={(e) => setAssetSymbol(e.target.value.toUpperCase())}
                      placeholder="BBCA"
                      required
                    />
                  </div>
                ) : assetType === 'gold' ? (
                  <div className="field">
                    <label>{isEn ? 'Gold Label (Optional)' : 'Label Emas (Opsional)'}</label>
                    <input
                      type="text"
                      value={assetName}
                      onChange={(e) => setAssetName(e.target.value)}
                      placeholder="Emas Antam / Logam Mulia"
                    />
                  </div>
                ) : assetType === 'bitcoin' ? (
                  <div className="field">
                    <label>{isEn ? 'Bitcoin Wallet / Label (Optional)' : 'Label Bitcoin / Exchange (Opsional)'}</label>
                    <input
                      type="text"
                      value={assetName}
                      onChange={(e) => setAssetName(e.target.value)}
                      placeholder="Bitcoin (Pintu / Indodax / Ledger)"
                    />
                  </div>
                ) : (
                  <div className="form-grid">
                    <div className="field">
                      <label>{isEn ? 'Asset Name' : 'Nama Aset'}</label>
                      <input
                        type="text"
                        value={assetName}
                        onChange={(e) => setAssetName(e.target.value)}
                        placeholder="Sucorinvest RDPU"
                        required
                      />
                    </div>
                    <div className="field">
                      <label>{isEn ? 'Code / Label' : 'Kode / Simbol'}</label>
                      <input
                        type="text"
                        value={assetSymbol}
                        onChange={(e) => setAssetSymbol(e.target.value.toUpperCase())}
                        placeholder="RDPU"
                      />
                    </div>
                  </div>
                )}

                <div className="form-grid">
                  <div className="field">
                    <label>{assetType === 'gold' ? (isEn ? 'Weight (gram)' : 'Berat (gram)') : assetType === 'bitcoin' ? (isEn ? 'Amount (BTC, e.g. 0.01)' : 'Jumlah BTC (cth: 0.01)') : assetType === 'stock' ? (isEn ? 'Lots (1 lot = 100 shares)' : 'Jumlah Lot (1 lot = 100 lbr)') : (isEn ? 'Units / Qty' : 'Jumlah Unit')}</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={assetQty}
                      onChange={(e) => setAssetQty(e.target.value)}
                      placeholder="0"
                      required
                    />
                    {assetType === 'stock' && Number(assetQty) > 0 && (
                      <small className="muted" style={{ display: 'block', marginTop: '3px', fontWeight: 600 }}>
                        = {Math.round(Number(assetQty) * 100).toLocaleString('id-ID')} {isEn ? 'shares' : 'lembar'}
                      </small>
                    )}
                  </div>
                  <div className="field">
                    <label>
                      {assetType === 'stock' || assetType === 'gold' || assetType === 'bitcoin'
                        ? (assetType === 'bitcoin'
                          ? (isEn ? 'Last Buy Price / 1 BTC (Rp)' : 'Harga Beli / 1 BTC (Rp)')
                          : (isEn ? 'Last Buy Price (Rp)' : 'Harga Beli Terakhir (Rp)'))
                        : (isEn ? 'Avg Buy Price (Rp)' : 'Harga Beli / Modal (Rp)')}
                    </label>
                    <div className="currency-input">
                      <span className="currency-prefix">Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={assetBuyPrice}
                        onChange={(e) => setAssetBuyPrice(formatRupiahInput(e.target.value))}
                        placeholder="0"
                        required={assetType === 'stock' || assetType === 'gold'}
                      />
                    </div>
                  </div>
                </div>

                {assetType !== 'stock' && assetType !== 'gold' && assetType !== 'bitcoin' && (
                  <div className="field">
                    <label>{isEn ? 'Current Price per Unit (Rp)' : 'Harga Saat Ini per Unit (Rp)'}</label>
                    <div className="currency-input">
                      <span className="currency-prefix">Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={assetCurrentPrice}
                        onChange={(e) => setAssetCurrentPrice(formatRupiahInput(e.target.value))}
                        placeholder="0"
                        required
                      />
                    </div>
                  </div>
                )}

                {quoteMsg && (
                  <small style={{ display: 'block', fontWeight: 600, color: quoteIsError ? '#dc2626' : '#059669' }}>
                    {quoteMsg}
                  </small>
                )}

                <button type="submit" className="btn btn-primary btn-full">
                  {isEn ? '+ Save Asset' : '+ Simpan Aset'}
                </button>
              </form>

              {/* Persistent Buy/Sell History moved below Add Asset form */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '14px', borderTop: '1px solid var(--border)', marginTop: '4px' }}>
                <h3 style={{ margin: 0, fontSize: '0.96rem' }}>
                  📜 {isEn ? `Asset Transaction History (${assetHistory.length})` : `Riwayat Beli / Jual Aset (${assetHistory.length})`}
                </h3>
                {assetHistory.length === 0 ? (
                  <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                    {isEn ? 'Buy or sell stocks/assets to record price history.' : 'Riwayat pembelian & penjualan aset akan tercatat di sini meskipun aset sudah terjual.'}
                  </p>
                ) : (
                  <div style={{ display: 'grid', gap: '6px', maxHeight: '220px', overflowY: 'auto' }}>
                    {assetHistory.map((h) => (
                      <div
                        key={h.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '8px 10px',
                          borderRadius: '10px',
                          background: 'var(--surface-alt)',
                          fontSize: '0.8rem',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <span
                            style={{
                              padding: '2px 7px',
                              borderRadius: '999px',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              marginRight: '6px',
                              background: h.action === 'BUY' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)',
                              color: h.action === 'BUY' ? '#059669' : '#dc2626',
                            }}
                          >
                            {h.action === 'BUY' ? (isEn ? 'BUY' : 'BELI') : (isEn ? 'SELL' : 'JUAL')}
                          </span>
                          <strong>{h.symbol}</strong> • {h.qty} {h.unitLabel} @ {formatRp(h.price)}
                          <small className="muted" style={{ display: 'block', marginTop: '2px' }}>{h.at}</small>
                        </div>
                        <div style={{ textAlign: 'right', fontWeight: 700 }}>
                          {h.action === 'BUY'
                            ? <span className="muted">Avg: {formatRp(h.avgAfter)}</span>
                            : <span style={{ color: h.realizedPl >= 0 ? '#059669' : '#dc2626' }}>
                                {h.realizedPl >= 0 ? '+' : ''}{formatRp(h.realizedPl)}
                              </span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <span className="muted" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                      {isEn ? 'TOTAL ASSET PORTFOLIO' : 'TOTAL NILAI ASET'}
                    </span>
                    <h3 style={{ margin: '2px 0 0', fontSize: '1.4rem' }}>{formatRp(assetSummary.totalValue)}</h3>
                  </div>
                  <span
                    style={{
                      padding: '6px 12px',
                      borderRadius: '999px',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      background: assetSummary.gainLoss >= 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)',
                      color: assetSummary.gainLoss >= 0 ? '#059669' : '#dc2626',
                    }}
                  >
                    {assetSummary.gainLoss >= 0 ? '▲' : '▼'} {formatRp(assetSummary.gainLoss)} ({assetSummary.gainLossPct}%)
                  </span>
                </div>

                {(() => {
                  const essentialMonthly = Math.max(
                    analysis.maxSafeNeeds + analysis.maxSafeInstallment,
                    analysis.needsSpent + analysis.installment
                  );
                  const monthsCovered = essentialMonthly > 0 ? assetSummary.totalValue / essentialMonthly : 0;
                  const calloutVariant = essentialMonthly <= 0
                    ? 'info'
                    : monthsCovered >= 6
                      ? 'success'
                      : monthsCovered >= 3
                        ? 'warning'
                        : 'danger';
                  return (
                    <InfoCallout
                      variant={calloutVariant}
                      title={isEn ? 'Asset & Emergency Coverage Guideline' : 'Pedoman Ketahanan Aset'}
                    >
                      {essentialMonthly > 0
                        ? (isEn
                          ? <>Your total assets cover <strong>~{monthsCovered.toFixed(1)} months</strong> of planned essential needs + installments (<strong>{formatRp(essentialMonthly)}/mo</strong>; benchmark: <strong>≥ 6 months</strong>).</>
                          : <>Total aset Anda menopang <strong>~{monthsCovered.toFixed(1)} bulan</strong> kebutuhan pokok + cicilan (<strong>{formatRp(essentialMonthly)}/bln</strong>; pedoman ideal: <strong>≥ 6 bulan</strong>).</>)
                        : (isEn ? 'Set salary allocation or add monthly expenses to measure coverage.' : 'Atur alokasi gaji atau tambahkan pengeluaran bulanan untuk mengukur ketahanan aset.')}
                    </InfoCallout>
                  );
                })()}
              </div>

              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1rem' }}>
                      {isEn ? `Owned Assets (${assets.length})` : `Daftar Aset Dimiliki (${assets.length})`}
                    </h3>
                    {assets.some((a) => a.type === 'stock' || a.type === 'gold' || a.type === 'bitcoin') && (
                      <small className="muted" style={{ display: 'block', fontSize: '0.73rem' }}>
                        {isEn ? 'Auto-checks realtime every 30s' : 'Auto-cek realtime tiap 30 dtk'}
                        {lastLiveSyncAt ? ` • ${isEn ? 'Last' : 'Terakhir'}: ${lastLiveSyncAt}` : ''}
                      </small>
                    )}
                  </div>
                  {assets.some((a) => a.type === 'stock' || a.type === 'gold' || a.type === 'bitcoin') && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '5px 11px', fontSize: '0.76rem', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                      disabled={liveSyncBusy}
                      onClick={() => syncAllLiveAssets({ force: true })}
                    >
                      <RefreshIcon size={14} spinning={liveSyncBusy} />
                      <span>{liveSyncBusy ? (isEn ? 'Checking…' : 'Mengecek…') : (isEn ? 'Force Check Live' : 'Cek Harga Live')}</span>
                    </button>
                  )}
                </div>
                {assets.length === 0 ? (
                  <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                    {isEn ? 'No assets recorded yet.' : 'Belum ada aset yang dicatat.'}
                  </p>
                ) : (
                  <div style={{ display: 'grid', gap: '10px' }}>
                    {assets.map((a) => {
                      const meta = ASSET_TYPES.find((tItem) => tItem.value === a.type) || ASSET_TYPES[4];
                      const val = (Number(a.qty) || 0) * (Number(a.currentPrice) || 0);
                      const cost = (Number(a.qty) || 0) * (Number(a.buyPrice) || Number(a.currentPrice) || 0);
                      const pl = val - cost;
                      const plPct = cost > 0 ? Math.round((pl / cost) * 1000) / 10 : 0;
                      return (
                        <div
                          key={a.id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '12px',
                            border: '1px solid var(--border)',
                            background: 'var(--surface-alt)',
                            display: 'grid',
                            gap: '8px',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'nowrap' }}>
                            <div style={{ minWidth: 0, flex: '1 1 auto' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'nowrap' }}>
                                <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta.icon} {a.name}</strong>
                                <span className="pill" style={{ fontSize: '0.7rem', padding: '2px 8px', flexShrink: 0 }}>{a.symbol}</span>
                              </div>
                              <small
                                className="muted"
                                title={`${a.qty} ${a.unitLabel || 'unit'} • ${formatRp(a.buyPrice || a.currentPrice)} → ${formatRp(a.currentPrice)} (${a.source || 'Manual'})`}
                                style={{ display: 'block', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                              >
                                {a.type === 'stock'
                                  ? `${(Number(a.qty) / 100).toLocaleString('id-ID')} lot (${Number(a.qty).toLocaleString('id-ID')} lbr)`
                                  : `${a.qty} ${a.unitLabel || 'unit'}`}{' '}
                                • {isEn ? 'Buy' : 'Beli'}: {formatRp(a.buyPrice || a.currentPrice)} → {formatRp(a.currentPrice)}
                              </small>
                            </div>
                            <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                              <div>
                                <strong style={{ display: 'block', fontSize: '0.9rem', whiteSpace: 'nowrap' }}>{formatRp(val)}</strong>
                                <small style={{ fontWeight: 700, color: pl >= 0 ? '#059669' : '#dc2626', whiteSpace: 'nowrap' }}>
                                  {pl >= 0 ? '+' : ''}{formatRp(pl)} ({plPct}%)
                                </small>
                              </div>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '4px 9px', fontSize: '0.74rem', whiteSpace: 'nowrap' }}
                                onClick={() => {
                                  if (sellTargetId === a.id) {
                                    setSellTargetId('');
                                  } else {
                                    setSellTargetId(a.id);
                                    setSellQtyInput(a.type === 'stock' ? String((Number(a.qty) || 0) / 100) : String(a.qty || ''));
                                    setSellPriceInput(formatRupiahInput(a.currentPrice || a.buyPrice || 0));
                                  }
                                }}
                              >
                                {sellTargetId === a.id ? (isEn ? 'Cancel' : 'Batal') : (isEn ? 'Sell' : 'Jual')}
                              </button>
                              {(a.type === 'stock' || a.type === 'gold' || a.type === 'bitcoin') && (
                                <button
                                  type="button"
                                  className="icon-btn app-icon-btn is-refresh"
                                  title={isEn ? 'Refresh live price' : 'Perbarui harga live'}
                                  onClick={() => handleRefreshAssetCard(a)}
                                >
                                  <RefreshIcon size={15} />
                                </button>
                              )}
                              <button
                                type="button"
                                className="icon-btn app-icon-btn is-delete"
                                title={isEn ? 'Remove asset' : 'Hapus aset'}
                                onClick={() =>
                                  setConfirmState({
                                    title: isEn ? 'Remove Asset?' : 'Hapus Aset?',
                                    message: isEn
                                      ? `Are you sure you want to remove "${a.name || a.symbol}" from your portfolio?`
                                      : `Apakah Anda yakin ingin menghapus aset "${a.name || a.symbol}" dari portofolio?`,
                                    onConfirm: () => {
                                      setAssets((prev) => prev.filter((item) => item.id !== a.id));
                                      setConfirmState(null);
                                    },
                                  })
                                }
                              >
                                <TrashIcon size={15} />
                              </button>
                            </div>
                          </div>

                          {sellTargetId === a.id && (
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '6px', borderTop: '1px solid var(--border)' }}>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                max={a.type === 'stock' ? (Number(a.qty) || 0) / 100 : a.qty}
                                value={sellQtyInput}
                                onChange={(e) => setSellQtyInput(e.target.value)}
                                placeholder={a.type === 'stock' ? (isEn ? 'Lot to sell' : 'Jumlah lot') : (isEn ? 'Qty to sell' : 'Jumlah jual')}
                                style={{ flex: '1 1 90px', padding: '6px 10px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)' }}
                              />
                              <div className="currency-input" style={{ flex: '1 1 140px' }}>
                                <span className="currency-prefix">Rp</span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={sellPriceInput}
                                  onChange={(e) => setSellPriceInput(formatRupiahInput(e.target.value))}
                                  placeholder={isEn ? 'Sell price' : 'Harga jual'}
                                />
                              </div>
                              <button
                                type="button"
                                className="btn btn-primary"
                                style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                                onClick={() => handleConfirmSellAsset(a)}
                              >
                                {isEn ? 'Confirm Sell' : 'Konfirmasi Jual'}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>

      {/* KALKULASI & ADVISOR POP-UP MODAL (CURRENT STATE + FUTURE STATE) */}
      {advisorModalOpen && (
        <div className="modal modal-center" role="dialog" aria-modal="true" aria-label="Kalkulasi & Advisor">
          <div className="modal-backdrop" onClick={() => setAdvisorModalOpen(false)} />
          <div className="modal-sheet dp-animated-sheet" style={{ maxWidth: '720px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0 }}>🧮 {isEn ? 'Calculate & Advisor' : 'Kalkulasi & Saran Keuangan'}</h3>
                <small className="muted">
                  {isEn ? 'Review Current State ratios and plan your Future State targets.' : 'Analisis Kondisi Saat Ini & Target Masa Depan Anda.'}
                </small>
              </div>
              <button type="button" className="icon-btn" onClick={() => setAdvisorModalOpen(false)} aria-label="Close">&times;</button>
            </div>

            <div className="modal-body" style={{ display: 'grid', gap: '16px' }}>
              <div className="view-tabs view-tabs-inline" role="tablist" style={{ maxWidth: '380px' }}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'current'}
                  className={`view-tab${activeTab === 'current' ? ' active' : ''}`}
                  onClick={() => setActiveTab('current')}
                >
                  📊 {isEn ? 'Current State' : 'Kondisi Saat Ini'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'future'}
                  className={`view-tab${activeTab === 'future' ? ' active' : ''}`}
                  onClick={() => setActiveTab('future')}
                >
                  🚀 {isEn ? 'Future State' : 'Target Masa Depan'}
                </button>
              </div>

              {activeTab === 'current' ? (
                <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <span className="muted" style={{ fontSize: '0.76rem', fontWeight: 700 }}>
                    {isEn ? 'TOTAL OUTFLOW VS TAKE-HOME PAY' : 'TOTAL PENGELUARAN VS GAJI (THP)'}
                  </span>
                  <h3 style={{ margin: '2px 0 0', fontSize: '1.35rem' }}>
                    {formatRp(analysis.totalOutflow)} <small className="muted" style={{ fontWeight: 500, fontSize: '0.82rem' }}>/ {formatRp(analysis.salary)}</small>
                  </h3>
                </div>
                <span
                  style={{
                    padding: '6px 14px',
                    borderRadius: '999px',
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    background: overallStyle.bg,
                    color: overallStyle.color,
                    border: `1px solid ${overallStyle.border}`,
                  }}
                >
                  {levelLabel(analysis.overallLevel)} ({analysis.expenseRatioPct}%)
                </span>
              </div>

              {analysis.salaryGap > 0 && (
                <InfoCallout
                  variant="danger"
                  title={isEn ? 'Minimum Salary Recommendation' : 'Rekomendasi Gaji Minimal'}
                >
                  {isEn
                    ? `Current salary (${formatRp(analysis.salary)}/mo) is below the requirement to keep all categories within your percentage limits (Needs ≤${analysis.safeNeedsPct}%, Debt ≤${analysis.safeDebtPct}%, Reward ≤${analysis.safeRewardPct}%, Savings ${analysis.savingGoalPct}%). Recommended minimum salary: `
                    : `Gaji saat ini (${formatRp(analysis.salary)}/bln) belum mencukupi agar semua persentase pos tetap masuk batas (Kebutuhan ≤${analysis.safeNeedsPct}%, Cicilan ≤${analysis.safeDebtPct}%, Self Reward ≤${analysis.safeRewardPct}%, Tabungan ${analysis.savingGoalPct}%). Gaji minimal yang disarankan: `}
                  <strong>{formatRp(analysis.recommendedMinSalary)}/bln</strong>{' '}
                  <span style={{ color: '#b91c1c', fontWeight: 700 }}>
                    ({isEn ? `short ${formatRp(analysis.salaryGap)}/mo` : `kurang ${formatRp(analysis.salaryGap)}/bln`})
                  </span>.
                </InfoCallout>
              )}

              {/* 5 Standardized Category Breakdown */}
              <div style={{ display: 'grid', gap: '10px' }}>
                {ADVISOR_CATEGORIES.map((cat) => {
                  const amt = analysis.buckets[cat.key] || 0;
                  const pct = analysis.salary > 0 ? Math.round((amt / analysis.salary) * 1000) / 10 : (amt > 0 ? 100 : 0);
                  const hasMaxCap = cat.key !== 'offering';
                  const capPct =
                    cat.key === 'cicilan'
                      ? capDebtPct
                      : cat.key === 'daily'
                        ? capNeedsPct
                        : cat.key === 'self_reward'
                          ? capRewardPct
                          : cat.key === 'offering'
                            ? null
                            : cat.capPct;
                  const isOver = hasMaxCap && amt > 0 && pct > capPct;
                  const lvl = !hasMaxCap ? 'low' : (isOver ? 'high' : classifyRatioLevel(pct, { lowMax: capPct * 0.65, mediumMax: capPct }));
                  const st = LEVEL_STYLES[lvl];
                  return (
                    <div key={cat.key}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '3px', gap: '8px' }}>
                        <span>
                          <strong>{isEn ? cat.labelEn : cat.labelId}</strong>{' '}
                          {hasMaxCap && (
                            <small className="muted">({isEn ? `Max ${capPct}%` : `Maks ${capPct}%`})</small>
                          )}
                        </span>
                        {!(cat.key === 'cicilan' && amt <= 0) && (
                          <span style={{ fontWeight: 700, color: st.color, whiteSpace: 'nowrap' }}>
                            {formatRp(amt)} ({pct}%){isOver ? ' ⚠️' : ''}
                          </span>
                        )}
                      </div>
                      <div style={{ height: '7px', borderRadius: '999px', background: 'var(--surface-alt)', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', borderRadius: '999px', background: st.color }} />
                      </div>
                      {isOver && (
                        <small style={{ color: '#dc2626', fontSize: '0.72rem', fontWeight: 600, display: 'block', marginTop: '2px' }}>
                          ⚠️ {isEn ? `Exceeds ${capPct}% allocation limit` : `Melebihi batas alokasi ${capPct}%`}
                        </small>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Advisor Tips */}
              <div style={{ padding: '12px 14px', borderRadius: '12px', background: 'var(--surface-alt)', border: '1px solid var(--border)' }}>
                <strong style={{ fontSize: '0.88rem', display: 'block', marginBottom: '6px' }}>
                  🧠 {isEn ? 'Personal Finance Advisor Notes' : 'Saran Penasihat Keuangan Pribadi'}
                </strong>
                <ul style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '6px', fontSize: '0.82rem', lineHeight: 1.5 }}>
                  {advisorTips.map((tip, i) => (
                    <li key={i}>{tip}</li>
                  ))}
                </ul>
              </div>
                </>
              ) : (
                <div style={{ display: 'grid', gap: '14px' }}>
                  <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                    {isEn
                      ? 'Pick your target year to calculate the monthly salary (THP) and savings needed to afford a house, car, wedding, custom items, and family living costs at that age.'
                      : 'Pilih target tahun untuk menghitung gaji (THP) & cicilan/tabungan per bulan jika di tahun tersebut ingin membeli rumah, mobil, barang impian, atau menyiapkan dana pernikahan.'}
                  </p>

                  <div className="form-grid" style={{ alignItems: 'end' }}>
                    <div className="field">
                      <label>{isEn ? 'Target Year' : 'Target Tahun'}</label>
                      <select
                        value={futureAnalysis.targetYear}
                        onChange={(e) => setFutureTargetYear(Number(e.target.value))}
                        style={{ padding: '9px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: '0.88rem', fontWeight: 600 }}
                      >
                        {Array.from({ length: 35 }, (_, idx) => futureAnalysis.currentYear + 1 + idx).map((yr) => {
                          const diff = yr - futureAnalysis.currentYear;
                          const ageAtYr = ageInfo.valid ? ageInfo.years + diff : null;
                          return (
                            <option key={yr} value={yr}>
                              {yr} ({diff} {isEn ? 'yrs' : 'thn'} {ageAtYr ? (isEn ? `• Age ${ageAtYr}` : `• Usia ${ageAtYr} thn`) : ''})
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div className="field">
                      <label>{isEn ? 'Number of Children' : 'Jumlah Anak'}</label>
                      <input
                        type="number"
                        min="0"
                        max="15"
                        value={childrenCount}
                        onChange={(e) => setChildrenCount(Math.max(0, Number(e.target.value) || 0))}
                      />
                    </div>
                  </div>

                  <div className="form-grid" style={{ alignItems: 'end' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 105px', gap: '8px', alignItems: 'end' }}>
                      <div className="field">
                        <label>{isEn ? 'Dream House Price (Rp)' : 'Harga Rumah Impian (Rp)'}</label>
                        <div className="currency-input">
                          <span className="currency-prefix">Rp</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={CurrencyHelper.formatInput(dreamHousePrice)}
                            onChange={(e) => setDreamHousePrice(CurrencyHelper.parse(e.target.value))}
                            placeholder="0"
                          />
                        </div>
                      </div>
                      <div className="field">
                        <label>{isEn ? 'Tenor (Mos)' : 'Tenor (Bln)'}</label>
                        <input
                          type="number"
                          min="1"
                          max={futureAnalysis.maxHouseTenorMonths}
                          value={dreamHouseTenorMonths}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(futureAnalysis.maxHouseTenorMonths, parseInt(e.target.value, 10) || 1));
                            setDreamHouseTenorMonths(val);
                          }}
                          placeholder="180"
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 105px', gap: '8px', alignItems: 'end' }}>
                      <div className="field">
                        <label>{isEn ? 'Dream Car Price (Rp)' : 'Harga Mobil Impian (Rp)'}</label>
                        <div className="currency-input">
                          <span className="currency-prefix">Rp</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={CurrencyHelper.formatInput(dreamCarPrice)}
                            onChange={(e) => setDreamCarPrice(CurrencyHelper.parse(e.target.value))}
                            placeholder="0"
                          />
                        </div>
                      </div>
                      <div className="field">
                        <label>{isEn ? 'Tenor (Mos)' : 'Tenor (Bln)'}</label>
                        <input
                          type="number"
                          min="1"
                          max={futureAnalysis.maxCarTenorMonths}
                          value={dreamCarTenorMonths}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(futureAnalysis.maxCarTenorMonths, parseInt(e.target.value, 10) || 1));
                            setDreamCarTenorMonths(val);
                          }}
                          placeholder="60"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Wedding Budget Target */}
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '12px',
                      background: 'var(--surface-alt)',
                      border: '1px solid var(--border)',
                      display: 'grid',
                      gap: '8px',
                    }}
                  >
                    <div className="form-grid" style={{ alignItems: 'end' }}>
                      <div className="field">
                        <label>💍 {isEn ? `Wedding Budget Target by ${futureAnalysis.targetYear} (Rp)` : `Target Dana Pernikahan / Wedding s/d ${futureAnalysis.targetYear} (Rp)`}</label>
                        <div className="currency-input">
                          <span className="currency-prefix">Rp</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={CurrencyHelper.formatInput(weddingBudget)}
                            onChange={(e) => setWeddingBudget(CurrencyHelper.parse(e.target.value))}
                            placeholder="0"
                          />
                        </div>
                      </div>
                      <div style={{ fontSize: '0.8rem', paddingBottom: '6px' }}>
                        <span className="muted" style={{ display: 'block', fontSize: '0.74rem' }}>
                          {isEn ? `Monthly saving needed (${futureAnalysis.monthsToGoal} mos)` : `Harus nabung per bulan (${futureAnalysis.monthsToGoal} bln)`}
                        </span>
                        <strong style={{ color: 'var(--primary)', fontSize: '0.94rem' }}>
                          {formatRp(futureAnalysis.weddingMonthlySaving)}/bln
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Custom Dream Items (Motor / Gadget / Usaha / Barang Apapun) */}
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '12px',
                      background: 'var(--surface-alt)',
                      border: '1px solid var(--border)',
                      display: 'grid',
                      gap: '8px',
                    }}
                  >
                    <strong style={{ fontSize: '0.82rem' }}>
                      🛍️ {isEn ? 'Other Target Items (Optional)' : 'Target Barang / Rencana Lainnya (Opsional)'}
                    </strong>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px 88px auto', gap: '6px', alignItems: 'end' }}>
                      <input
                        type="text"
                        value={customDreamName}
                        onChange={(e) => setCustomDreamName(e.target.value)}
                        placeholder={isEn ? 'Item name (e.g. Bike, Laptop)' : 'Nama barang (cth: Motor, Laptop)'}
                        style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface)', fontSize: '0.8rem' }}
                      />
                      <div className="currency-input">
                        <span className="currency-prefix" style={{ fontSize: '0.76rem' }}>Rp</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={CurrencyHelper.formatInput(customDreamPrice)}
                          onChange={(e) => setCustomDreamPrice(CurrencyHelper.parse(e.target.value))}
                          placeholder="0"
                          style={{ fontSize: '0.8rem' }}
                        />
                      </div>
                      <input
                        type="number"
                        min="1"
                        max="360"
                        value={customDreamTenor}
                        onChange={(e) => setCustomDreamTenor(Math.max(1, parseInt(e.target.value, 10) || 1))}
                        placeholder="12 bln"
                        title={isEn ? 'Tenor (months)' : 'Tenor (bulan)'}
                        style={{ padding: '7px 8px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface)', fontSize: '0.8rem' }}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '7px 10px', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
                        onClick={() => {
                          const nm = String(customDreamName || '').trim();
                          const pr = Math.max(0, Number(customDreamPrice) || 0);
                          const tn = Math.max(1, parseInt(customDreamTenor, 10) || 12);
                          if (!nm || pr <= 0) return;
                          setDreamCustomItems((prev) => [...prev, { id: `cd_${Date.now()}`, name: nm, price: pr, tenorMonths: tn }]);
                          setCustomDreamName('');
                          setCustomDreamPrice(0);
                          setCustomDreamTenor(12);
                        }}
                      >
                        + {isEn ? 'Add' : 'Tambah'}
                      </button>
                    </div>
                    {futureAnalysis.customItemsBreakdown.length > 0 && (
                      <div style={{ display: 'grid', gap: '6px' }}>
                        {futureAnalysis.customItemsBreakdown.map((it) => (
                          <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '0.78rem', padding: '6px 8px', borderRadius: '8px', background: 'var(--surface)', border: '1px solid var(--border)' }}>
                            <span>
                              <strong>{it.name}</strong>{' '}
                              <span className="muted">({formatRp(it.price)} • {it.tenorMonths} {isEn ? 'mos' : 'bln'})</span>
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <strong style={{ color: 'var(--primary)' }}>{formatRp(it.monthly)}/bln</strong>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: '24px', height: '24px', padding: 0 }}
                                aria-label="Hapus barang"
                                onClick={() =>
                                  setConfirmState({
                                    title: isEn ? 'Delete Target Item?' : 'Hapus Barang Impian?',
                                    message: isEn
                                      ? `Are you sure you want to delete "${it.name}"?`
                                      : `Apakah Anda yakin ingin menghapus "${it.name}" dari daftar target?`,
                                    onConfirm: () => {
                                      setDreamCustomItems((prev) => prev.filter((x) => x.id !== it.id));
                                      setConfirmState(null);
                                    },
                                  })
                                }
                              >
                                <TrashIcon size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="form-grid" style={{ alignItems: 'end' }}>
                    <div className="field">
                      <label>{isEn ? 'School Fee / Child / Mo (Rp)' : 'Uang Sekolah / Anak / Bln (Rp)'}</label>
                      <div className="currency-input">
                        <span className="currency-prefix">Rp</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={CurrencyHelper.formatInput(schoolCostPerChild)}
                          onChange={(e) => setSchoolCostPerChild(CurrencyHelper.parse(e.target.value))}
                          placeholder="0"
                        />
                      </div>
                    </div>
                    <div className="field">
                      <label>{isEn ? 'Family Living Needs / Mo (Rp)' : 'Kebutuhan Hidup / Bln (Rp)'}</label>
                      <div className="currency-input">
                        <span className="currency-prefix">Rp</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={CurrencyHelper.formatInput(futureLivingMonthly)}
                          onChange={(e) => setFutureLivingMonthly(CurrencyHelper.parse(e.target.value))}
                          placeholder="0"
                        />
                      </div>
                    </div>
                  </div>

                  <InfoCallout
                    variant={futureAnalysis.salaryGap > 0 ? 'warning' : 'success'}
                    title={
                      isEn
                        ? `Required Monthly Salary (THP) in ${futureAnalysis.targetYear}${futureAnalysis.projectedAge ? ` (Age ${futureAnalysis.projectedAge})` : ''}`
                        : `Gaji (THP) yang Harus Dimiliki di Tahun ${futureAnalysis.targetYear}${futureAnalysis.projectedAge ? ` (Usia ${futureAnalysis.projectedAge} Thn • ${futureAnalysis.yearsToGoal} Thn Lagi)` : ` (${futureAnalysis.yearsToGoal} Thn Lagi)`}`
                    }
                  >
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, margin: '2px 0 4px' }}>
                      {formatRp(futureAnalysis.requiredSalary)}<small className="muted" style={{ fontSize: '0.82rem', fontWeight: 600 }}> / bln</small>
                    </div>
                    <small style={{ fontWeight: 700, color: futureAnalysis.salaryGap > 0 ? '#b45309' : '#059669' }}>
                      {futureAnalysis.salaryGap > 0
                        ? (isEn ? `Need +${formatRp(futureAnalysis.salaryGap)}/mo above current salary.` : `Perlu kenaikan +${formatRp(futureAnalysis.salaryGap)}/bulan dari gaji saat ini.`)
                        : (isEn ? 'Your current salary already covers all these goals!' : 'Gaji Anda saat ini sudah mencukupi seluruh target ini!')}
                    </small>
                  </InfoCallout>

                  <div style={{ display: 'grid', gap: '6px', padding: '12px 14px', borderRadius: '12px', background: 'var(--surface-alt)', border: '1px solid var(--border)', fontSize: '0.82rem' }}>
                    {futureAnalysis.housePrice > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span className="muted">
                          {isEn
                            ? `Dream House (${futureAnalysis.houseTenorMonths} mos / ${futureAnalysis.houseTenorYears} yrs • max ${futureAnalysis.maxHouseTenorMonths} mos)`
                            : `Rumah Impian (${futureAnalysis.houseTenorMonths} bln / ${futureAnalysis.houseTenorYears} thn • maks ${futureAnalysis.maxHouseTenorMonths} bln)`}
                        </span>
                        <strong>{formatRp(futureAnalysis.houseMonthly)}/bln</strong>
                      </div>
                    )}
                    {futureAnalysis.carPrice > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span className="muted">
                          {isEn
                            ? `Dream Car (${futureAnalysis.carTenorMonths} mos / ${futureAnalysis.carTenorYears} yrs • max 60 mos)`
                            : `Mobil Impian (${futureAnalysis.carTenorMonths} bln / ${futureAnalysis.carTenorYears} thn • maks 60 bln)`}
                        </span>
                        <strong>{formatRp(futureAnalysis.carMonthly)}/bln</strong>
                      </div>
                    )}
                    {futureAnalysis.customItemsBreakdown.map((it) => (
                      <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span className="muted">{it.name} ({it.tenorMonths} {isEn ? 'mos' : 'bln'})</span>
                        <strong>{formatRp(it.monthly)}/bln</strong>
                      </div>
                    ))}
                    {futureAnalysis.weddingTotal > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span className="muted">
                          {isEn
                            ? `Wedding Savings (${formatRp(futureAnalysis.weddingTotal)} ÷ ${futureAnalysis.monthsToGoal} mos)`
                            : `Nabung Pernikahan (${formatRp(futureAnalysis.weddingTotal)} ÷ ${futureAnalysis.monthsToGoal} bln)`}
                        </span>
                        <strong>{formatRp(futureAnalysis.weddingMonthlySaving)}/bln</strong>
                      </div>
                    )}
                    {futureAnalysis.schoolMonthlyTotal > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span className="muted">{isEn ? `School (${futureAnalysis.kids} kids)` : `Uang Sekolah (${futureAnalysis.kids} anak)`}</span>
                        <strong>{formatRp(futureAnalysis.schoolMonthlyTotal)}/bln</strong>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span className="muted">{isEn ? 'Family Living Needs' : 'Kebutuhan Hidup Keluarga'}</span>
                      <strong>{formatRp(futureAnalysis.livingMonthly)}/bln</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '6px', borderTop: '1px solid var(--border)' }}>
                      <strong>{isEn ? 'Total Monthly Cost Needed' : 'Total Biaya & Tabungan Bulanan'}</strong>
                      <strong>{formatRp(futureAnalysis.totalMonthlyDreamsOutflow)}/bln</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={isEn ? 'Yes, Delete' : 'Ya, Hapus'}
        cancelLabel={isEn ? 'Cancel' : 'Batal'}
        onConfirm={confirmState?.onConfirm}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
