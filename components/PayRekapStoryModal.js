'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatRp } from '@/lib/currency';
import { formatItineraryMoney, resolvePlanCurrency, parseItineraryDateRange } from '@/lib/itinerary-currency';
import { getSavedLang } from '@/lib/i18n';
import { isDemoSession } from '@/lib/demo-data';

const SLIDE_DURATION_MS = 6000;

const MONTH_NAMES_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const MONTH_NAMES_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function isDec30Or31(dateObj = new Date()) {
  return dateObj.getMonth() === 11 && dateObj.getDate() >= 30;
}

export default function PayRekapStoryModal({ forceOpen = false, onCloseExternal }) {
  const [open, setOpen] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [lang, setLang] = useState('id');
  const [transactions, setTransactions] = useState([]);
  const [itineraries, setItineraries] = useState([]);
  const [wallets, setWallets] = useState([]);
  const [installments, setInstallments] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const isEn = lang === 'en';
  const targetYear = useMemo(() => new Date().getFullYear(), []);
  const isDevMode = process.env.NODE_ENV === 'development';

  // Auto-open logic:
  // - Di dev mode: langsung buka saat halaman dibuka (bisa ditutup untuk sesi tab ini)
  // - Di production: otomatis buka saat masuk 30-31 Desember (1x per tahun)
  useEffect(() => {
    setLang(getSavedLang());
    const onLang = (e) => { if (e?.detail) setLang(e.detail); };
    const onOpenManual = () => {
      setSlideIdx(0);
      setProgress(0);
      setPaused(false);
      setOpen(true);
    };
    window.addEventListener('catatstruk-lang-changed', onLang);
    window.addEventListener('journipay-open-payrekap', onOpenManual);

    const seenKey = `journipay_payrekap_seen_${targetYear}`;
    const devDismissedKey = `journipay_payrekap_dev_closed_${targetYear}`;
    const shouldAutoOpen = forceOpen
      || (isDevMode && !sessionStorage.getItem(devDismissedKey))
      || (isDec30Or31() && !localStorage.getItem(seenKey));

    if (shouldAutoOpen) {
      setOpen(true);
    }

    return () => {
      window.removeEventListener('catatstruk-lang-changed', onLang);
      window.removeEventListener('journipay-open-payrekap', onOpenManual);
    };
  }, [forceOpen, isDevMode, targetYear]);

  // Fetch data transaksi & itinerary saat modal terbuka
  useEffect(() => {
    if (!open) return;
    let active = true;
    const loadData = async () => {
      try {
        const authRaw = localStorage.getItem('catatstruk_auth_v1');
        const auth = authRaw ? JSON.parse(authRaw) : null;
        const headers = auth?.token ? { Authorization: `Bearer ${auth.token}` } : {};

        if (!isDemoSession() && auth?.token) {
          const [txRes, itRes, walRes, instRes] = await Promise.all([
            fetch('/api/transactions', { headers }).then((r) => r.json()).catch(() => null),
            fetch('/api/itineraries', { headers }).then((r) => r.json()).catch(() => null),
            fetch('/api/wallets', { headers }).then((r) => r.json()).catch(() => null),
            fetch('/api/installments', { headers }).then((r) => r.json()).catch(() => null),
          ]);
          if (!active) return;
          if (txRes?.ok && Array.isArray(txRes.transactions)) setTransactions(txRes.transactions);
          if (itRes?.ok && Array.isArray(itRes.itineraries)) setItineraries(itRes.itineraries);
          if (walRes?.ok && Array.isArray(walRes.wallets)) setWallets(walRes.wallets);
          if (instRes?.ok && Array.isArray(instRes.installments)) setInstallments(instRes.installments);
        } else {
          const rawTx = localStorage.getItem('catatstruk_transactions_v1');
          const parsedTx = rawTx ? JSON.parse(rawTx) : [];
          if (Array.isArray(parsedTx)) setTransactions(parsedTx);
        }
      } catch { } finally {
        if (active) setLoaded(true);
      }
    };
    loadData();
    return () => { active = false; };
  }, [open]);

  const recap = useMemo(() => {
    const yrStr = String(targetYear);
    const yearTxs = (transactions || []).filter(
      (t) => t && t.status !== 'outstanding' && String(t.date || '').startsWith(`${yrStr}-`)
    );

    const totalSpent = yearTxs.reduce((s, t) => s + (Number(t.total) || 0), 0);
    const txCount = yearTxs.length;

    // Bulanan
    const byMonth = new Map();
    const byCategory = new Map();
    const byMerchant = new Map();

    yearTxs.forEach((t) => {
      const moIdx = Math.max(0, Math.min(11, (parseInt(String(t.date || '').slice(5, 7), 10) || 1) - 1));
      const amt = Math.max(0, Number(t.total) || 0);
      byMonth.set(moIdx, (byMonth.get(moIdx) || 0) + amt);

      const cat = String(t.category || 'Lainnya').trim() || 'Lainnya';
      byCategory.set(cat, (byCategory.get(cat) || 0) + amt);

      const mName = String(t.merchant || t.struk_name || 'Merchant').trim() || 'Merchant';
      const prevM = byMerchant.get(mName) || { name: mName, visits: 0, total: 0 };
      prevM.visits += 1;
      prevM.total += amt;
      byMerchant.set(mName, prevM);
    });

    const activeMonthsCount = Math.max(1, byMonth.size);
    const avgPerMonth = Math.round(totalSpent / activeMonthsCount);

    const monthEntries = Array.from(byMonth.entries());
    const highestMonth = monthEntries.length > 0
      ? monthEntries.reduce((a, b) => (b[1] > a[1] ? b : a))
      : null;
    const lowestMonth = monthEntries.length > 0
      ? monthEntries.reduce((a, b) => (b[1] < a[1] ? b : a))
      : null;

    const topCategories = Array.from(byCategory.entries())
      .map(([name, total]) => ({
        name,
        total,
        pct: totalSpent > 0 ? Math.round((total / totalSpent) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);

    const merchantList = Array.from(byMerchant.values());
    const mostVisitedMerchant = [...merchantList].sort((a, b) => b.visits - a.visits || b.total - a.total)[0] || null;
    const topSpendMerchants = [...merchantList].sort((a, b) => b.total - a.total).slice(0, 3);

    // Perjalanan / Itinerary di tahun ini (hitung durasi hari & total keluar)
    const yearTrips = (itineraries || []).filter((p) => {
      const hay = `${p?.startDate || ''} ${p?.endDate || ''} ${p?.title || ''}`;
      return hay.includes(yrStr);
    });
    const rawTrips = yearTrips.length > 0 ? yearTrips : (itineraries || []).slice(0, 4);
    const displayTrips = rawTrips.map((trip) => {
      const cur = resolvePlanCurrency(trip);
      const { startDate, endDate } = parseItineraryDateRange(trip);
      let daysCount = 0;
      if (startDate && endDate) {
        const s = new Date(`${startDate}T00:00:00`);
        const e = new Date(`${endDate}T00:00:00`);
        if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())) {
          daysCount = Math.max(1, Math.round((e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000)) + 1);
        }
      }
      const items = Array.isArray(trip.items) ? trip.items : [];
      if (daysCount <= 0) {
        daysCount = Math.max(1, ...items.map((it) => Number(it.day) || 1));
      }
      const linkedSpent = (transactions || [])
        .filter((tx) => tx.status !== 'outstanding' && tx.itineraryId === trip.id)
        .reduce((s, tx) => s + (Number(tx.total) || 0), 0);
      const agendaSpent = items.reduce((s, it) => {
        if (it.confirmed === 'edited') return s + (Number(it.actualCost) || 0);
        if (it.confirmed === 'match') return s + (Number(it.cost ?? it.planCost) || 0);
        return s + (Number(it.actualCost) || Number(it.cost ?? it.planCost) || 0);
      }, 0);
      const totalOut = linkedSpent > 0 ? linkedSpent : agendaSpent;
      return {
        ...trip,
        currency: cur,
        daysCount,
        totalOut,
        totalOutFormatted: formatItineraryMoney(totalOut, cur),
      };
    });

    // Dompet Digital: total ngisi, total keluar, dan rincian per dompet/pemilik
    const walletRows = (wallets || []).map((w) => {
      const entries = Array.isArray(w.entries) ? w.entries : [];
      const topupFromEntries = entries
        .filter((e) => e.mode === 'topup')
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const spendFromEntries = entries
        .filter((e) => e.mode === 'spend' || !e.mode)
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const totalTopUp = Math.max(Number(w.allocated) || 0, topupFromEntries);
      const totalOut = Math.max(Number(w.used) || 0, spendFromEntries);
      return {
        id: w.id,
        icon: w.icon || '👛',
        name: w.name || 'Dompet',
        owner: String(w.owner || '').trim(),
        totalTopUp,
        totalOut,
      };
    });
    const walletTotalTopUp = walletRows.reduce((s, w) => s + w.totalTopUp, 0);
    const walletTotalOut = walletRows.reduce((s, w) => s + w.totalOut, 0);

    // Cicilan: berapa yang lunas/selesai di tahun ini + total yang sudah dibayar sejak awal berjalan
    let paidOffThisYearCount = 0;
    let totalInstallmentPaidAllTime = 0;
    const installmentRows = (installments || []).map((inst) => {
      const tenor = Math.max(1, Number(inst.totalTenor) || 1);
      const paidList = Array.isArray(inst.paidMonths) ? [...inst.paidMonths].sort() : [];
      const paidCount = paidList.length;
      const monthly = Math.max(0, Number(inst.monthlyAmount) || 0);
      const totalPaidSoFar = paidCount * monthly;
      totalInstallmentPaidAllTime += totalPaidSoFar;

      const lastPaidYm = paidList[paidList.length - 1] || '';
      const isPaidOffByTenor = paidCount >= tenor;
      const isClosedInYear = Boolean(inst.isClosed && String(inst.closedAt || '').startsWith(yrStr));
      const isPaidOffInYear = (isPaidOffByTenor && (!lastPaidYm || lastPaidYm.startsWith(yrStr))) || isClosedInYear;
      if (isPaidOffInYear) paidOffThisYearCount += 1;

      return {
        id: inst.id,
        name: inst.name || 'Cicilan',
        paidCount,
        tenor,
        totalPaidSoFar,
        isClosed: Boolean(inst.isClosed),
        isPaidOff: isPaidOffByTenor || Boolean(inst.isClosed),
        isPaidOffInYear,
      };
    });
    const paidOffThisYearRows = installmentRows.filter((r) => r.isPaidOffInYear);
    // Tambahkan total transaksi berkategori Cicilan / Paylater sepanjang sejarah jika paidMonths di tab masih 0
    if (totalInstallmentPaidAllTime === 0) {
      totalInstallmentPaidAllTime = (transactions || [])
        .filter((tx) => tx.status !== 'outstanding' && String(tx.category || '').toLowerCase().includes('cicilan'))
        .reduce((s, tx) => s + (Number(tx.total) || 0), 0);
    }

    return {
      totalSpent,
      txCount,
      avgPerMonth,
      highestMonth,
      lowestMonth,
      topCategories,
      mostVisitedMerchant,
      topSpendMerchants,
      displayTrips,
      hasYearTrips: yearTrips.length > 0,
      walletRows,
      walletTotalTopUp,
      walletTotalOut,
      paidOffThisYearCount,
      totalInstallmentPaidAllTime,
      installmentRows: paidOffThisYearRows,
    };
  }, [transactions, itineraries, wallets, installments, targetYear]);

  const slides = useMemo(() => {
    const mNames = isEn ? MONTH_NAMES_EN : MONTH_NAMES_ID;
    return [
      {
        id: 'intro',
        bg: 'linear-gradient(155deg, #064e3b 0%, #0f766e 48%, #0284c7 100%)',
        badge: `✨ PAYREKAP ${targetYear}`,
        title: isEn ? `Your ${targetYear} Money Story` : `Cerita Keuanganmu di ${targetYear}`,
        content: (
          <div style={{ display: 'grid', gap: '16px', textAlign: 'center' }}>
            <div style={{ fontSize: '3.6rem', lineHeight: 1 }}>🎉</div>
            <p style={{ fontSize: '0.96rem', opacity: 0.92, lineHeight: 1.55, margin: 0 }}>
              {isEn
                ? `Across ${targetYear}, you recorded ${recap.txCount} receipts on JourniPay. Let's look back at where your money went and where you traveled!`
                : `Sepanjang tahun ${targetYear}, kamu sudah mencatat ${recap.txCount} transaksi di JourniPay. Yuk lihat rangkuman pengeluaran & perjalananmu tahun ini!`}
            </p>
            <div style={{ padding: '14px 18px', borderRadius: '16px', background: 'rgba(255,255,255,0.14)', backdropFilter: 'blur(8px)' }}>
              <small style={{ display: 'block', opacity: 0.85, fontSize: '0.76rem' }}>
                {isEn ? 'Total Recorded Receipts' : 'Total Struk Tercatat'}
              </small>
              <strong style={{ fontSize: '2rem', fontWeight: 900 }}>{recap.txCount}</strong>
            </div>
          </div>
        ),
      },
      {
        id: 'spending',
        bg: 'linear-gradient(155deg, #1e1b4b 0%, #3730a3 50%, #0f766e 100%)',
        badge: isEn ? '💸 YEARLY SPENDING' : '💸 TOTAL PENGELUARAN',
        title: formatRp(recap.totalSpent),
        content: (
          <div style={{ display: 'grid', gap: '12px' }}>
            <p style={{ fontSize: '0.88rem', opacity: 0.9, margin: 0 }}>
              {isEn
                ? `Average monthly spending: ${formatRp(recap.avgPerMonth)}/mo.`
                : `Rata-rata pengeluaranmu sekitar ${formatRp(recap.avgPerMonth)} per bulan.`}
            </p>
            {recap.highestMonth && (
              <div style={{ padding: '12px 14px', borderRadius: '14px', background: 'rgba(239, 68, 68, 0.22)', border: '1px solid rgba(252, 165, 165, 0.4)' }}>
                <small style={{ display: 'block', opacity: 0.9, fontSize: '0.74rem' }}>
                  🔥 {isEn ? 'Highest Spending Month' : 'Bulan Paling Tinggi'}
                </small>
                <strong style={{ fontSize: '1.08rem' }}>
                  {mNames[recap.highestMonth[0]]} {targetYear} — {formatRp(recap.highestMonth[1])}
                </strong>
              </div>
            )}
            {recap.lowestMonth && (
              <div style={{ padding: '12px 14px', borderRadius: '14px', background: 'rgba(16, 185, 129, 0.22)', border: '1px solid rgba(110, 231, 183, 0.4)' }}>
                <small style={{ display: 'block', opacity: 0.9, fontSize: '0.74rem' }}>
                  🌿 {isEn ? 'Most Efficient Month' : 'Bulan Paling Hemat'}
                </small>
                <strong style={{ fontSize: '1.08rem' }}>
                  {mNames[recap.lowestMonth[0]]} {targetYear} — {formatRp(recap.lowestMonth[1])}
                </strong>
              </div>
            )}
          </div>
        ),
      },
      {
        id: 'categories',
        bg: 'linear-gradient(155deg, #7c2d12 0%, #c2410c 48%, #d97706 100%)',
        badge: isEn ? '🏆 TOP CATEGORIES' : '🏆 KATEGORI TERBESAR',
        title: recap.topCategories[0]?.name || '-',
        content: (
          <div style={{ display: 'grid', gap: '10px' }}>
            <p style={{ fontSize: '0.86rem', opacity: 0.92, margin: 0 }}>
              {isEn ? 'Your top 3 spending categories this year:' : '3 pos pengeluaran terbesar sepanjang tahun ini:'}
            </p>
            {recap.topCategories.map((c, i) => (
              <div key={c.name} style={{ padding: '10px 12px', borderRadius: '13px', background: 'rgba(255,255,255,0.14)', display: 'grid', gap: '5px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.86rem' }}>
                  <strong>#{i + 1} {c.name}</strong>
                  <strong>{c.pct}%</strong>
                </div>
                <div style={{ height: '7px', borderRadius: '999px', background: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(100, c.pct)}%`, height: '100%', background: '#fef08a', borderRadius: '999px' }} />
                </div>
                <small style={{ opacity: 0.9, fontSize: '0.76rem' }}>{formatRp(c.total)}</small>
              </div>
            ))}
          </div>
        ),
      },
      {
        id: 'merchants',
        bg: 'linear-gradient(155deg, #0f172a 0%, #1d4ed8 52%, #0ea5e9 100%)',
        badge: isEn ? '🏪 FAVORITE PLACES' : '🏪 TEMPAT LANGGANAN',
        title: recap.mostVisitedMerchant?.name || '-',
        content: (
          <div style={{ display: 'grid', gap: '10px' }}>
            {recap.mostVisitedMerchant && (
              <div style={{ padding: '12px 14px', borderRadius: '14px', background: 'rgba(255,255,255,0.16)' }}>
                <small style={{ display: 'block', opacity: 0.88, fontSize: '0.74rem' }}>
                  👣 {isEn ? 'Most Visited Merchant' : 'Paling Sering Dikunjungi'}
                </small>
                <strong style={{ fontSize: '1.1rem' }}>
                  {recap.mostVisitedMerchant.visits}x {isEn ? 'visits' : 'kunjungan'} • {formatRp(recap.mostVisitedMerchant.total)}
                </strong>
              </div>
            )}
            <div style={{ display: 'grid', gap: '7px' }}>
              <small style={{ opacity: 0.88, fontWeight: 700, fontSize: '0.76rem' }}>
                {isEn ? 'Top 3 by Total Spend:' : 'Top 3 Total Pengeluaran:'}
              </small>
              {recap.topSpendMerchants.map((m, i) => (
                <div key={m.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.12)', fontSize: '0.82rem' }}>
                  <span><strong>#{i + 1}</strong> {m.name} ({m.visits}x)</span>
                  <strong>{formatRp(m.total)}</strong>
                </div>
              ))}
            </div>
          </div>
        ),
      },
      {
        id: 'trips',
        bg: 'linear-gradient(155deg, #134e4a 0%, #0d9488 50%, #059669 100%)',
        badge: isEn ? '✈️ TRAVEL & ITINERARIES' : '✈️ JEJAK PERJALANAN',
        title: recap.displayTrips.length > 0
          ? (isEn ? `${recap.displayTrips.length} Trip(s) Logged` : `${recap.displayTrips.length} Perjalanan Tercatat`)
          : (isEn ? 'Ready for Next Adventure!' : 'Siap Liburan Tahun Depan!'),
        content: (
          <div style={{ display: 'grid', gap: '10px' }}>
            {recap.displayTrips.length === 0 ? (
              <p style={{ fontSize: '0.9rem', opacity: 0.92, margin: 0, lineHeight: 1.5 }}>
                {isEn
                  ? 'No itineraries recorded this year yet. Plan your dream trip in JourniPay Itinerary!'
                  : 'Belum ada itinerary perjalanan yang tercatat tahun ini. Yuk rencanakan liburan impianmu di menu Rencana Perjalanan!'}
              </p>
            ) : (
              <>
                <p style={{ fontSize: '0.84rem', opacity: 0.9, margin: 0 }}>
                  {recap.hasYearTrips
                    ? (isEn ? `Places you planned & visited in ${targetYear}:` : `Destinasi perjalananmu sepanjang ${targetYear}:`)
                    : (isEn ? 'Your recorded & upcoming travel plans:' : 'Daftar perjalanan yang tercatat di akunmu:')}
                </p>
                {recap.displayTrips.map((trip) => (
                  <div key={trip.id} style={{ padding: '10px 12px', borderRadius: '12px', background: 'rgba(255,255,255,0.16)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: '0.88rem', display: 'block' }}>🗺️ {trip.title}</strong>
                      <small style={{ opacity: 0.9, fontSize: '0.76rem', display: 'block', marginTop: '2px' }}>
                        {trip.daysCount} {isEn ? (trip.daysCount === 1 ? 'day' : 'days') : 'hari'} • {isEn ? 'Spent' : 'Keluar'} <strong>{trip.totalOutFormatted}</strong>
                      </small>
                    </div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '2px 8px', borderRadius: '999px', background: 'rgba(255,255,255,0.22)', flexShrink: 0 }}>
                      {trip.currency}
                    </span>
                  </div>
                ))}
              </>
            )}
          </div>
        ),
      },
      {
        id: 'wallets',
        bg: 'linear-gradient(155deg, #3b0764 0%, #6d28d9 50%, #0284c7 100%)',
        badge: isEn ? `👛 DIGITAL WALLETS (${recap.walletRows.length})` : `👛 DOMPET DIGITAL (${recap.walletRows.length} DOMPET)`,
        title: '',
        content: (
          <div style={{ display: 'grid', gap: '10px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div style={{ padding: '10px 12px', borderRadius: '12px', background: 'rgba(56, 189, 248, 0.22)', border: '1px solid rgba(125, 211, 252, 0.4)' }}>
                <small style={{ display: 'block', opacity: 0.9, fontSize: '0.72rem' }}>
                  ⬇️ {isEn ? 'Total Top-Up / Yr' : 'Total Isi Setahun'}
                </small>
                <strong style={{ fontSize: '0.96rem' }}>{formatRp(recap.walletTotalTopUp)}</strong>
              </div>
              <div style={{ padding: '10px 12px', borderRadius: '12px', background: 'rgba(251, 146, 60, 0.22)', border: '1px solid rgba(253, 186, 116, 0.4)' }}>
                <small style={{ display: 'block', opacity: 0.9, fontSize: '0.72rem' }}>
                  ⬆️ {isEn ? 'Total Spent / Yr' : 'Total Keluar Setahun'}
                </small>
                <strong style={{ fontSize: '0.96rem' }}>{formatRp(recap.walletTotalOut)}</strong>
              </div>
            </div>
            {recap.walletRows.length === 0 ? (
              <p style={{ fontSize: '0.86rem', opacity: 0.9, margin: 0 }}>
                {isEn ? 'No digital wallets recorded yet.' : 'Belum ada dompet digital yang tercatat.'}
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '8px', maxHeight: '260px', overflowY: 'auto' }}>
                {recap.walletRows.map((w) => (
                  <div key={w.id} style={{ padding: '10px 12px', borderRadius: '12px', background: 'rgba(255,255,255,0.14)', display: 'grid', gap: '5px', fontSize: '0.82rem' }}>
                    <strong style={{ display: 'block' }}>
                      {w.icon} {w.name}{w.owner ? ` (${w.owner})` : ''}
                    </strong>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '0.76rem' }}>
                      <span style={{ opacity: 0.9, whiteSpace: 'nowrap' }}>
                        {isEn ? 'Top-Up:' : 'Isi:'} <strong>{formatRp(w.totalTopUp)}</strong>
                      </span>
                      <strong style={{ whiteSpace: 'nowrap', color: '#fde68a' }}>
                        {isEn ? 'Spent:' : 'Habis:'} {formatRp(w.totalOut)}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ),
      },
      {
        id: 'installments',
        bg: 'linear-gradient(155deg, #1e293b 0%, #0f766e 52%, #047857 100%)',
        badge: isEn ? `🧾 INSTALLMENTS ${targetYear}` : `🧾 REKAP CICILAN ${targetYear}`,
        title: formatRp(recap.totalInstallmentPaidAllTime),
        content: (
          <div style={{ display: 'grid', gap: '10px' }}>
            <p style={{ fontSize: '0.84rem', opacity: 0.9, margin: 0 }}>
              {isEn
                ? 'Total spent on installments since you started tracking.'
                : 'Total dana yang sudah dihabiskan untuk cicilan sejak awal berjalan.'}
            </p>
            <div style={{ padding: '12px 14px', borderRadius: '14px', background: 'rgba(16, 185, 129, 0.22)', border: '1px solid rgba(110, 231, 183, 0.4)' }}>
              <small style={{ display: 'block', opacity: 0.9, fontSize: '0.74rem' }}>
                🏆 {isEn ? `Paid Off / Completed in ${targetYear}` : `Cicilan Lunas / Selesai di ${targetYear}`}
              </small>
              <strong style={{ fontSize: '1.2rem' }}>
                {recap.paidOffThisYearCount} {isEn ? 'installment(s)' : 'cicilan'}
              </strong>
            </div>
            {recap.installmentRows.length > 0 && (
              <div style={{ display: 'grid', gap: '7px', maxHeight: '175px', overflowY: 'auto' }}>
                {recap.installmentRows.map((inst) => (
                  <div key={inst.id} style={{ padding: '8px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.14)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '0.8rem' }}>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block' }}>{inst.name}</strong>
                      <small style={{ opacity: 0.85, fontSize: '0.71rem' }}>
                        {inst.isClosed
                          ? (isEn ? '🔒 Closed' : '🔒 Ditutup')
                          : inst.isPaidOff
                            ? (isEn ? '✓ Paid Off' : '✓ Lunas')
                            : `${inst.paidCount}/${inst.tenor} ${isEn ? 'mos paid' : 'bln lunas'}`}
                      </small>
                    </div>
                    <strong style={{ whiteSpace: 'nowrap', color: '#fde68a' }}>
                      {formatRp(inst.totalPaidSoFar)}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        ),
      },
      {
        id: 'outro',
        bg: 'linear-gradient(155deg, #064e3b 0%, #0f766e 45%, #115e59 100%)',
        badge: `🚀 MENUJU ${targetYear + 1}`,
        title: isEn ? `Onwards to ${targetYear + 1}!` : `Siap Lebih Cuan di ${targetYear + 1}!`,
        content: (
          <div style={{ display: 'grid', gap: '14px', textAlign: 'center' }}>
            <div style={{ fontSize: '3.2rem', lineHeight: 1 }}>🌟</div>
            <p style={{ fontSize: '0.92rem', opacity: 0.92, lineHeight: 1.55, margin: 0 }}>
              {isEn
                ? 'Every receipt you tracked brought you closer to financial clarity. Keep climbing your financial journey with JourniPay!'
                : 'Setiap struk yang kamu catat membuat arah keuanganmu makin jelas. Terus jaga ritme finansialmu bersama JourniPay!'}
            </p>
          </div>
        ),
      },
    ];
  }, [recap, targetYear, isEn]);

  const handleClose = () => {
    try {
      if (isDevMode) {
        sessionStorage.setItem(`journipay_payrekap_dev_closed_${targetYear}`, '1');
      } else {
        localStorage.setItem(`journipay_payrekap_seen_${targetYear}`, '1');
      }
    } catch { }
    setOpen(false);
    onCloseExternal?.();
  };

  const goNext = () => {
    if (slideIdx < slides.length - 1) {
      setSlideIdx((i) => i + 1);
      setProgress(0);
    } else {
      handleClose();
    }
  };

  const goPrev = () => {
    if (slideIdx > 0) {
      setSlideIdx((i) => i - 1);
      setProgress(0);
    } else {
      setProgress(0);
    }
  };

  // Auto-advance timer (Instagram Stories style — murni tanpa side-effect di dalam state updater)
  const tickRef = useRef(null);
  useEffect(() => {
    if (!open || paused) return;
    const stepMs = 50;
    tickRef.current = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) return 100;
        return Math.min(100, prev + (stepMs / SLIDE_DURATION_MS) * 100);
      });
    }, stepMs);
    return () => clearInterval(tickRef.current);
  }, [open, paused, slideIdx]);

  useEffect(() => {
    if (!open || progress < 100) return;
    if (slideIdx < slides.length - 1) {
      setSlideIdx((s) => Math.min(slides.length - 1, s + 1));
      setProgress(0);
    }
  }, [open, progress, slideIdx, slides.length]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') handleClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === ' ') { e.preventDefault(); setPaused((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, slideIdx, slides.length]);

  if (!open) return null;

  const currentSlide = slides[slideIdx] || slides[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`JourniPay PayRekap ${targetYear}`}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 150,
        background: 'rgba(2, 6, 23, 0.82)',
        backdropFilter: 'blur(10px)',
        display: 'grid',
        placeItems: 'center',
        padding: '14px',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: 'min(410px, 100%)',
          height: 'min(700px, 92vh)',
          borderRadius: '26px',
          background: currentSlide.bg,
          color: '#ffffff',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.5)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          userSelect: 'none',
          transition: 'background 0.4s ease',
        }}
      >
        {/* Top Progress Bars */}
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${slides.length}, 1fr)`, gap: '5px', padding: '14px 16px 6px', zIndex: 5 }}>
          {slides.map((s, idx) => {
            const fillPct = idx < slideIdx ? 100 : idx === slideIdx ? progress : 0;
            return (
              <div key={s.id} style={{ height: '3.5px', borderRadius: '999px', background: 'rgba(255,255,255,0.28)', overflow: 'hidden' }}>
                <div style={{ width: `${fillPct}%`, height: '100%', background: '#ffffff', transition: idx === slideIdx ? 'width 50ms linear' : 'none' }} />
              </div>
            );
          })}
        </div>

        {/* Story Header: Brand + Pause + Close */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 16px 8px', zIndex: 5 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.03em' }}>
              ✨ PayRekap {targetYear}
            </span>
            {isDevMode && (
              <span style={{ fontSize: '0.62rem', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: 'rgba(255,255,255,0.22)' }}>
                DEV
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setPaused((p) => !p); }}
              aria-label={paused ? 'Resume' : 'Pause'}
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '999px',
                border: 'none',
                background: 'rgba(255,255,255,0.18)',
                color: '#fff',
                cursor: 'pointer',
                fontSize: '0.75rem',
                fontWeight: 800,
              }}
            >
              {paused ? '▶' : '❚❚'}
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); handleClose(); }}
              aria-label="Tutup PayRekap"
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '999px',
                border: 'none',
                background: 'rgba(255,255,255,0.18)',
                color: '#fff',
                cursor: 'pointer',
                fontSize: '1.1rem',
                lineHeight: 1,
              }}
            >
              &times;
            </button>
          </div>
        </div>

        {/* Tap Zones (Left 35% = Prev, Right 65% = Next) */}
        <div
          style={{ position: 'absolute', inset: '64px 0 72px 0', display: 'flex', zIndex: 3 }}
          onMouseDown={() => setPaused(true)}
          onMouseUp={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
          onTouchEnd={() => setPaused(false)}
        >
          <div
            style={{ width: '35%', height: '100%', cursor: 'pointer' }}
            onClick={goPrev}
            title={isEn ? 'Previous slide' : 'Slide sebelumnya'}
          />
          <div
            style={{ width: '65%', height: '100%', cursor: 'pointer' }}
            onClick={goNext}
            title={isEn ? 'Next slide' : 'Slide berikutnya'}
          />
        </div>

        {/* Main Slide Content */}
        <div style={{ flex: 1, padding: '20px 22px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '16px', zIndex: 2 }}>
          <span
            style={{
              alignSelf: 'flex-start',
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.06em',
              padding: '4px 10px',
              borderRadius: '999px',
              background: 'rgba(255,255,255,0.18)',
            }}
          >
            {currentSlide.badge}
          </span>
          {currentSlide.title && (
            <h2 style={{ margin: 0, fontSize: '1.75rem', fontWeight: 900, lineHeight: 1.18, letterSpacing: '-0.02em' }}>
              {currentSlide.title}
            </h2>
          )}
          {!loaded ? (
            <p style={{ opacity: 0.85, fontSize: '0.88rem' }}>{isEn ? 'Generating your recap…' : 'Menyusun rangkuman tahunanmu…'}</p>
          ) : (
            currentSlide.content
          )}
        </div>

        {/* Bottom Footer Controls */}
        <div style={{ padding: '12px 18px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', zIndex: 5 }}>
          <button
            type="button"
            onClick={goPrev}
            disabled={slideIdx === 0}
            style={{
              padding: '7px 12px',
              borderRadius: '999px',
              border: '1px solid rgba(255,255,255,0.28)',
              background: 'rgba(255,255,255,0.12)',
              color: '#fff',
              fontSize: '0.76rem',
              fontWeight: 700,
              opacity: slideIdx === 0 ? 0.35 : 1,
              cursor: slideIdx === 0 ? 'default' : 'pointer',
            }}
          >
            ← {isEn ? 'Prev' : 'Kembali'}
          </button>

          <span style={{ fontSize: '0.72rem', opacity: 0.78, fontWeight: 700 }}>
            {slideIdx + 1} / {slides.length}
          </span>

          {slideIdx < slides.length - 1 ? (
            <button
              type="button"
              onClick={goNext}
              style={{
                padding: '7px 14px',
                borderRadius: '999px',
                border: 'none',
                background: '#ffffff',
                color: '#0f766e',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {isEn ? 'Next' : 'Lanjut'} →
            </button>
          ) : (
            <button
              type="button"
              onClick={handleClose}
              style={{
                padding: '7px 14px',
                borderRadius: '999px',
                border: 'none',
                background: '#ffffff',
                color: '#0f766e',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              ✓ {isEn ? 'Done' : 'Selesai'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
