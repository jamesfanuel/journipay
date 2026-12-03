'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import InfoCallout from '@/components/InfoCallout';
import { getSavedLang } from '@/lib/i18n';
import { formatRp } from '@/lib/currency';
import { isDemoSession, DEMO_USER, DEMO_ASSETS } from '@/lib/demo-data';

export default function FinancialClimbPreviewCard() {
  const [lang, setLang] = useState('id');
  const [plan, setPlan] = useState(null);
  const [assets, setAssets] = useState([]);
  const [slideIdx, setSlideIdx] = useState(-1); // -1 means latest (current year)
  const [liveUpdatedAt, setLiveUpdatedAt] = useState('');
  const assetsRef = useRef([]);

  useEffect(() => {
    assetsRef.current = assets;
  }, [assets]);

  useEffect(() => {
    setLang(getSavedLang());
    const onLang = (e) => { if (e?.detail) setLang(e.detail); };
    window.addEventListener('catatstruk-lang-changed', onLang);

    let active = true;
    const load = async () => {
      try {
        const demoMode = isDemoSession();
        const authRaw = localStorage.getItem('catatstruk_auth_v1');
        const auth = authRaw ? JSON.parse(authRaw) : null;
        const uname = demoMode ? DEMO_USER.username : (auth?.user?.username || 'guest');

        const planRaw = localStorage.getItem(`catatstruk_finplan_v1_${uname}`);
        const parsedPlan = planRaw ? JSON.parse(planRaw) : null;

        const assetsRaw = localStorage.getItem(`catatstruk_assets_v1_${uname}`);
        const parsedAssets = assetsRaw ? JSON.parse(assetsRaw) : null;
        const assetList = Array.isArray(parsedAssets) && parsedAssets.length > 0
          ? parsedAssets
          : (demoMode ? DEMO_ASSETS : []);

        if (active) {
          setAssets(assetList);
          if (parsedPlan) {
            setPlan(parsedPlan);
          } else if (demoMode) {
            setPlan({
              monthlySalary: 12000000,
              sideIncome: 0,
              capNeedsPct: 50,
              capDebtPct: 30,
              capRewardPct: 10,
              targetSavingPct: 10,
              dreamHousePrice: 1500000000,
              dreamHouseTenorMonths: 180,
              dreamCarPrice: 350000000,
              dreamCarTenorMonths: 60,
              childrenCount: 2,
              schoolCostPerChild: 2000000,
              futureLivingMonthly: 8000000,
              futureTargetYear: new Date().getFullYear() + 5,
              salaryJourney: [
                { id: 'sj-demo-1', year: 2019, label: 'Gaji Pertama', salary: 4800000, monthlyExpense: 3900000 },
                { id: 'sj-demo-2', year: 2022, label: 'Naik Level', salary: 8500000, monthlyExpense: 5800000 },
              ],
            });
          }
        }

        if (!demoMode && auth?.token) {
          const res = await fetch('/api/financial-plan', {
            headers: { Authorization: `Bearer ${auth.token}` },
          });
          const data = await res.json().catch(() => ({}));
          if (active && res.ok && data?.ok && data.plan) {
            setPlan(data.plan);
            if (Array.isArray(data.plan.assets) && data.plan.assets.length > 0) {
              setAssets(data.plan.assets);
            }
          }
        }
      } catch { }
    };

    load();
    window.addEventListener('storage', load);
    return () => {
      active = false;
      window.removeEventListener('catatstruk-lang-changed', onLang);
      window.removeEventListener('storage', load);
    };
  }, []);

  // Realtime quote refresh for stocks & gold every 30s
  useEffect(() => {
    let active = true;
    const refreshLiveQuotes = async () => {
      const list = assetsRef.current || [];
      const trackable = list.filter((a) => a && (a.type === 'stock' || a.type === 'gold' || a.type === 'bitcoin'));
      if (trackable.length === 0) return;

      let changed = false;
      const updated = await Promise.all(
        list.map(async (a) => {
          if (!a || (a.type !== 'stock' && a.type !== 'gold' && a.type !== 'bitcoin')) return a;
          try {
            const q = a.type === 'gold'
              ? '/api/assets/quote?type=gold'
              : a.type === 'bitcoin'
                ? '/api/assets/quote?type=bitcoin'
                : `/api/assets/quote?type=stock&symbol=${encodeURIComponent(a.symbol || a.name || '')}`;
            const res = await fetch(q);
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.ok && Number(data.price) > 0) {
              if (Number(data.price) !== Number(a.currentPrice)) changed = true;
              return { ...a, currentPrice: Number(data.price) };
            }
          } catch { }
          return a;
        })
      );
      if (active) {
        if (changed) setAssets(updated);
        setLiveUpdatedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      }
    };

    const initialTimer = setTimeout(refreshLiveQuotes, 1200);
    const interval = setInterval(refreshLiveQuotes, 30000);
    return () => {
      active = false;
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, []);

  const isEn = lang === 'en';
  const currentYear = new Date().getFullYear();
  const currentSalary = Math.max(0, Number(plan?.monthlySalary) || 0) + Math.max(0, Number(plan?.sideIncome) || 0);

  // 1. Salary Journey Carousel Slides
  const salarySlides = useMemo(() => {
    const past = Array.isArray(plan?.salaryJourney)
      ? [...plan.salaryJourney]
          .filter((s) => s && Number(s.salary) > 0)
          .sort((a, b) => (Number(a.year) || 0) - (Number(b.year) || 0))
          .map((s) => ({
            id: s.id || String(s.year),
            year: Number(s.year) || currentYear - 1,
            label: s.label || (isEn ? 'Past Salary' : 'Histori Gaji'),
            salary: Math.max(0, Number(s.salary) || 0),
            isCurrent: false,
          }))
      : [];
    return [
      ...past,
      {
        id: '__now__',
        year: currentYear,
        label: isEn ? 'Current Income' : 'Pemasukan Sekarang',
        salary: currentSalary,
        isCurrent: true,
      },
    ];
  }, [plan?.salaryJourney, currentSalary, currentYear, isEn]);

  const effectiveSlideIdx = slideIdx < 0 || slideIdx >= salarySlides.length
    ? salarySlides.length - 1
    : slideIdx;
  const activeSlide = salarySlides[effectiveSlideIdx] || salarySlides[salarySlides.length - 1];
  const prevSlide = effectiveSlideIdx > 0 ? salarySlides[effectiveSlideIdx - 1] : null;
  const slideDeltaPct = prevSlide && prevSlide.salary > 0
    ? Math.round(((activeSlide.salary - prevSlide.salary) / prevSlide.salary) * 100)
    : null;

  // 2. Asset Breakdown & Realtime Gain/Loss
  const assetMetrics = useMemo(() => {
    let totalValue = 0;
    let totalCost = 0;
    let stockVal = 0;
    let goldVal = 0;
    let otherVal = 0;
    (assets || []).forEach((a) => {
      const qty = Math.max(0, Number(a.qty) || 0);
      const cur = Math.max(0, Number(a.currentPrice || a.buyPrice) || 0);
      const buy = Math.max(0, Number(a.buyPrice || a.currentPrice) || 0);
      const val = qty * cur;
      const cost = qty * buy;
      totalValue += val;
      totalCost += cost;
      if (a.type === 'stock') stockVal += val;
      else if (a.type === 'gold') goldVal += val;
      else otherVal += val;
    });
    const gainLoss = Math.round(totalValue - totalCost);
    const gainLossPct = totalCost > 0 ? Math.round((gainLoss / totalCost) * 1000) / 10 : 0;
    return {
      totalValue: Math.round(totalValue),
      stockVal: Math.round(stockVal),
      goldVal: Math.round(goldVal),
      otherVal: Math.round(otherVal),
      gainLoss,
      gainLossPct,
    };
  }, [assets]);

  // 3 & 4. Nearest Future Target Plan (Salary Growth Needed)
  const futureGoal = useMemo(() => {
    const targetYear = Math.max(currentYear + 1, parseInt(plan?.futureTargetYear, 10) || currentYear + 5);
    const yearsToGoal = Math.max(1, targetYear - currentYear);
    const monthsToGoal = yearsToGoal * 12;

    const housePrice = Math.max(0, Number(plan?.dreamHousePrice) || 0);
    const houseTenor = Math.max(1, parseInt(plan?.dreamHouseTenorMonths, 10) || 180);
    const carPrice = Math.max(0, Number(plan?.dreamCarPrice) || 0);
    const carTenor = Math.max(1, Math.min(60, parseInt(plan?.dreamCarTenorMonths, 10) || 60));
    const weddingTotal = Math.max(0, Number(plan?.weddingBudget) || 0);
    const customMonthly = (Array.isArray(plan?.dreamCustomItems) ? plan.dreamCustomItems : []).reduce(
      (sum, it) => sum + Math.round(Math.max(0, Number(it.price) || 0) / Math.max(1, parseInt(it.tenorMonths, 10) || 12)),
      0
    );
    const kids = Math.max(0, Number(plan?.childrenCount) || 0);
    const schoolMonthly = Math.round(kids * Math.max(0, Number(plan?.schoolCostPerChild) || 0));
    const livingMonthly = Math.max(0, Number(plan?.futureLivingMonthly) || 0);

    const houseMonthly = Math.round(housePrice / houseTenor);
    const carMonthly = Math.round(carPrice / carTenor);
    const weddingMonthly = weddingTotal > 0 ? Math.ceil(weddingTotal / monthsToGoal) : 0;
    const totalInstallments = houseMonthly + carMonthly + customMonthly;
    const totalMonthlyOutflow = totalInstallments + weddingMonthly + schoolMonthly + livingMonthly;

    const savingPct = Number.isFinite(Number(plan?.targetSavingPct)) ? Number(plan.targetSavingPct) : 10;
    const allowedRatio = Math.max(0.2, (100 - savingPct) / 100);
    const salaryByOutflow = totalMonthlyOutflow > 0 ? Math.ceil(totalMonthlyOutflow / allowedRatio) : 0;
    const salaryByDebt30 = totalInstallments > 0 ? Math.ceil(totalInstallments / 0.3) : 0;
    const requiredSalary = Math.max(salaryByOutflow, salaryByDebt30);
    const gap = Math.max(0, requiredSalary - currentSalary);
    const growthPctNeeded = currentSalary > 0 && gap > 0
      ? Math.round((gap / currentSalary) * 100)
      : 0;

    return {
      targetYear,
      yearsToGoal,
      totalMonthlyOutflow,
      requiredSalary,
      gap,
      growthPctNeeded,
    };
  }, [plan, currentSalary, currentYear]);

  // 5. Advisory Insights
  const advisoryItems = useMemo(() => {
    const tips = [];
    const capNeeds = Number.isFinite(Number(plan?.capNeedsPct)) ? Number(plan.capNeedsPct) : 50;
    const capDebt = Number.isFinite(Number(plan?.capDebtPct)) ? Number(plan.capDebtPct) : 30;
    const savingPct = Number.isFinite(Number(plan?.targetSavingPct)) ? Number(plan.targetSavingPct) : 10;
    const essentialMonthly = Math.round((currentSalary * (capNeeds + capDebt)) / 100);
    const runwayMonths = essentialMonthly > 0 ? assetMetrics.totalValue / essentialMonthly : 0;

    if (essentialMonthly > 0) {
      if (runwayMonths < 6) {
        const neededFund = Math.max(0, Math.round(essentialMonthly * 6 - assetMetrics.totalValue));
        tips.push(
          isEn
            ? `Emergency coverage is ~${runwayMonths.toFixed(1)} mos (target ≥ 6 mos). Build +${formatRp(neededFund)} more in liquid assets.`
            : `Ketahanan aset baru ~${runwayMonths.toFixed(1)} bln kebutuhan pokok + cicilan (ideal ≥ 6 bln). Tambah aset sekitar ${formatRp(neededFund)} lagi.`
        );
      } else {
        tips.push(
          isEn
            ? `Strong asset cushion: ~${runwayMonths.toFixed(1)} months of essential costs covered.`
            : `Ketahanan aset sudah kuat: menopang ~${runwayMonths.toFixed(1)} bulan kebutuhan pokok + cicilan.`
        );
      }
    }

    if (futureGoal.gap > 0) {
      tips.push(
        isEn
          ? `To hit your ${futureGoal.targetYear} target, aim to grow income by +${futureGoal.growthPctNeeded}% (+${formatRp(futureGoal.gap)}/mo) via career jump or side income.`
          : `Untuk mencapai target tahun ${futureGoal.targetYear}, fokus tingkatkan penghasilan +${futureGoal.growthPctNeeded}% (+${formatRp(futureGoal.gap)}/bln) lewat karier atau bisnis sampingan.`
      );
    } else if (futureGoal.totalMonthlyOutflow > 0) {
      tips.push(
        isEn
          ? `Your income already supports your ${futureGoal.targetYear} target — keep investing ${savingPct}% (${formatRp(Math.round((currentSalary * savingPct) / 100))}/mo) consistently.`
          : `Penghasilan saat ini sudah mencukupi target ${futureGoal.targetYear} — pertahankan investasi rutin ${savingPct}% (${formatRp(Math.round((currentSalary * savingPct) / 100))}/bln).`
      );
    }

    if (assetMetrics.totalValue > 0 && assetMetrics.stockVal > 0 && assetMetrics.goldVal === 0) {
      tips.push(
        isEn
          ? 'Portfolio is concentrated in stocks — consider diversifying into gold or cash for stability.'
          : 'Portofolio masih terfokus di saham — pertimbangkan diversifikasi ke emas atau kas untuk stabilitas.'
      );
    }

    return tips.slice(0, 3);
  }, [plan, currentSalary, assetMetrics, futureGoal, isEn]);

  return (
    <section className="card" id="dashboard-financial-climb-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div className="card-header">
        <h3>⛰️ {isEn ? 'Financial Path' : 'Jalur Keuangan'}</h3>
        <Link href="/financial-planner" className="link-btn">
          {isEn ? 'Manage →' : 'Kelola →'}
        </Link>
      </div>

      {!plan && assets.length === 0 ? (
        <p className="muted" style={{ margin: '6px 0 0', fontSize: '0.84rem' }}>
          {isEn
            ? 'Set up your salary journey, assets, and future targets to see your advisory summary here.'
            : 'Atur histori gaji, aset, dan target masa depan Anda untuk melihat ringkasan & saran keuangan di sini.'}
        </p>
      ) : (
        <div style={{ display: 'grid', gap: '10px' }}>
          {/* TOP 2 BOXES: (1) Salary Carousel + (2) Live Asset Breakdown */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
            {/* 1. Salary Journey Carousel */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '14px',
                background: 'var(--surface-alt)',
                border: '1px solid var(--border)',
                display: 'grid',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                <span className="muted" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                  📈 {isEn ? 'Salary History' : 'Histori Gaji'} • <strong>{activeSlide?.year}</strong>
                </span>
                {salarySlides.length > 1 && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <button
                      type="button"
                      aria-label={isEn ? 'Previous year' : 'Tahun sebelumnya'}
                      onClick={() => setSlideIdx((effectiveSlideIdx - 1 + salarySlides.length) % salarySlides.length)}
                      style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '999px',
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                        cursor: 'pointer',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        lineHeight: 1,
                        color: 'var(--text)',
                      }}
                    >
                      ‹
                    </button>
                    <span className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>
                      {effectiveSlideIdx + 1}/{salarySlides.length}
                    </span>
                    <button
                      type="button"
                      aria-label={isEn ? 'Next year' : 'Tahun berikutnya'}
                      onClick={() => setSlideIdx((effectiveSlideIdx + 1) % salarySlides.length)}
                      style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '999px',
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                        cursor: 'pointer',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        lineHeight: 1,
                        color: 'var(--text)',
                      }}
                    >
                      ›
                    </button>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '1.12rem' }}>{formatRp(activeSlide?.salary || 0)}</strong>
                {slideDeltaPct !== null && (
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      padding: '1px 7px',
                      borderRadius: '999px',
                      background: slideDeltaPct >= 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)',
                      color: slideDeltaPct >= 0 ? '#059669' : '#dc2626',
                    }}
                  >
                    {slideDeltaPct >= 0 ? `+${slideDeltaPct}%` : `${slideDeltaPct}%`}
                  </span>
                )}
              </div>

              <small className="muted" style={{ fontSize: '0.74rem' }}>
                {activeSlide?.label}
                {salarySlides.length <= 1 ? (isEn ? ' • Add past years in Financial Path' : ' • Tambah histori tahun lalu di Jalur Keuangan') : ''}
              </small>
            </div>

            {/* 2. Total Asset Portfolio + Live Gain/Loss + Breakdown */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '14px',
                background: 'rgba(13, 148, 136, 0.07)',
                border: '1px solid rgba(13, 148, 136, 0.24)',
                display: 'grid',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span className="muted" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                  {isEn ? 'Total Assets (Live)' : 'Total Nilai Aset (Live)'}
                </span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: assetMetrics.gainLoss >= 0 ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.14)',
                    color: assetMetrics.gainLoss >= 0 ? '#059669' : '#dc2626',
                  }}
                >
                  {assetMetrics.gainLoss >= 0 ? '▲' : '▼'} {formatRp(Math.abs(assetMetrics.gainLoss))} ({assetMetrics.gainLossPct}%)
                </span>
              </div>

              <strong style={{ fontSize: '1.12rem', color: 'var(--primary)' }}>
                {formatRp(assetMetrics.totalValue)}
              </strong>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '0.73rem' }}>
                <span className="muted">
                  📈 {isEn ? 'Stocks' : 'Saham'}: <strong>{formatRp(assetMetrics.stockVal)}</strong>
                </span>
                <span className="muted">•</span>
                <span className="muted">
                  🪙 {isEn ? 'Gold' : 'Emas'}: <strong>{formatRp(assetMetrics.goldVal)}</strong>
                </span>
                {assetMetrics.otherVal > 0 && (
                  <>
                    <span className="muted">•</span>
                    <span className="muted">
                      💼 {isEn ? 'Other' : 'Lainnya'}: <strong>{formatRp(assetMetrics.otherVal)}</strong>
                    </span>
                  </>
                )}
              </div>
              {liveUpdatedAt && (
                <small className="muted" style={{ fontSize: '0.66rem' }}>
                  {isEn ? `Live quote updated ${liveUpdatedAt}` : `Harga live diperbarui ${liveUpdatedAt}`}
                </small>
              )}
            </div>
          </div>

          {/* 3 & 4. Nearest Future Target Plan */}
          <div
            style={{
              padding: '12px 14px',
              borderRadius: '14px',
              background: futureGoal.gap > 0 ? '#fffbeb' : '#f0fdf4',
              border: `1px solid ${futureGoal.gap > 0 ? '#fcd34d' : '#86efac'}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
              fontSize: '0.82rem',
            }}
          >
            <div>
              <strong style={{ display: 'block', color: futureGoal.gap > 0 ? '#92400e' : '#166534' }}>
                🚀 {isEn ? `Future Target ${futureGoal.targetYear} (${futureGoal.yearsToGoal} yrs left)` : `Target Masa Depan Tahun ${futureGoal.targetYear} (${futureGoal.yearsToGoal} thn lagi)`}
              </strong>
              <span className="muted" style={{ fontSize: '0.76rem' }}>
                {isEn
                  ? `Projected monthly cost & savings: ${formatRp(futureGoal.totalMonthlyOutflow)}/mo • Required salary: ${formatRp(futureGoal.requiredSalary)}/mo`
                  : `Estimasi pengeluaran & tabungan: ${formatRp(futureGoal.totalMonthlyOutflow)}/bln • Gaji dibutuhkan: ${formatRp(futureGoal.requiredSalary)}/bln`}
              </span>
            </div>
            <strong style={{ fontSize: '0.86rem', color: futureGoal.gap > 0 ? '#b45309' : '#059669', whiteSpace: 'nowrap' }}>
              {futureGoal.gap > 0
                ? (isEn ? `Need +${futureGoal.growthPctNeeded}% salary` : `Gaji harus naik +${futureGoal.growthPctNeeded}%`)
                : (isEn ? '✅ Salary on track' : '✅ Gaji sudah mencukupi')}
            </strong>
          </div>

          {/* 5. Financial Advisory Box */}
          {advisoryItems.length > 0 && (
            <InfoCallout
              variant="info"
              title={isEn ? 'Personal Finance Advisory' : 'Catatan Penasihat Keuangan'}
            >
              <ul style={{ margin: '2px 0 0', paddingLeft: '16px', display: 'grid', gap: '4px', fontSize: '0.78rem', lineHeight: 1.45 }}>
                {advisoryItems.map((tip, idx) => (
                  <li key={idx}>{tip}</li>
                ))}
              </ul>
            </InfoCallout>
          )}
        </div>
      )}
    </section>
  );
}
