'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import AppNavigation from '@/components/AppNavigation';
import CustomSelect from '@/components/CustomSelect';
import ConfirmModal from '@/components/ConfirmModal';
import LoadingOverlay from '@/components/LoadingOverlay';
import { TrashIcon } from '@/components/AppIcons';
import { I18N, getSavedLang } from '@/lib/i18n';
import { CurrencyHelper, formatRp, formatRupiahInput } from '@/lib/currency';
import { GLOBAL_EXPENSE_CATEGORIES } from '@/lib/categories';
import {
  isDemoSession,
  DEMO_USER,
  DEMO_FRIENDS,
  DEMO_WALLETS,
  startVisitorImpressionTracker,
} from '@/lib/demo-data';

function getWalletsStorageKey(username = 'guest') {
  return `catatstruk_wallets_v1_${username || 'guest'}`;
}

function getFinPlanStorageKey(username = 'guest') {
  return `catatstruk_finplan_v1_${username || 'guest'}`;
}

const CARD_THEMES = ['theme-emerald', 'theme-indigo', 'theme-amber', 'theme-rose', 'theme-slate'];

export default function WalletsPageView() {
  const [authReady, setAuthReady] = useState(false);
  const [lang, setLang] = useState('en');
  const [username, setUsername] = useState('guest');
  const [monthlySalary, setMonthlySalary] = useState(12000000);
  const [sideIncome, setSideIncome] = useState(0);
  const [allInstallments, setAllInstallments] = useState([]);
  const [allTransactions, setAllTransactions] = useState([]);
  const [selectedYear, setSelectedYear] = useState(() => String(new Date().getFullYear()));
  const [selectedMonth, setSelectedMonth] = useState(() => String(new Date().getMonth() + 1).padStart(2, '0'));
  const [userGender, setUserGender] = useState('');
  const [friends, setFriends] = useState([]);
  const [wallets, setWallets] = useState([]);
  const [activeWalletId, setActiveWalletId] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [ownerUsername, setOwnerUsername] = useState('__self__');
  const [ownerRole, setOwnerRole] = useState('Pribadi');
  const [customRoleName, setCustomRoleName] = useState('');
  const [walletName, setWalletName] = useState('');
  const [walletAllocated, setWalletAllocated] = useState('');
  const [walletNote, setWalletNote] = useState('');
  const [createError, setCreateError] = useState('');

  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustCategory, setAdjustCategory] = useState(GLOBAL_EXPENSE_CATEGORIES[1]?.value || 'Pengeluaran Sehari-hari');
  const [syncToDashboard, setSyncToDashboard] = useState(true);
  const [adjustError, setAdjustError] = useState('');
  const [confirmDeleteWallet, setConfirmDeleteWallet] = useState(null);

  const carouselRef = useRef(null);
  const walletsDbLoadedRef = useRef(false);

  useEffect(() => {
    setLang(getSavedLang());
    const onLangChanged = (e) => {
      if (e?.detail) setLang(e.detail);
    };
    const onGenderUpdated = (e) => {
      if (typeof e?.detail === 'string') setUserGender(e.detail);
    };
    window.addEventListener('catatstruk-lang-changed', onLangChanged);
    window.addEventListener('catatstruk-gender-updated', onGenderUpdated);
    return () => {
      window.removeEventListener('catatstruk-lang-changed', onLangChanged);
      window.removeEventListener('catatstruk-gender-updated', onGenderUpdated);
    };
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
        const finRaw = localStorage.getItem(getFinPlanStorageKey(uname));
        const fin = finRaw ? JSON.parse(finRaw) : null;
        if (typeof fin?.monthlySalary === 'number') setMonthlySalary(fin.monthlySalary);
        else if (!demoMode) setMonthlySalary(10000000);
        if (typeof fin?.gender === 'string' && fin.gender) setUserGender(fin.gender);
        else if (demoMode) setUserGender('male');
      } catch { }

      try {
        const savedWalletsRaw = localStorage.getItem(getWalletsStorageKey(uname));
        const parsedWallets = savedWalletsRaw ? JSON.parse(savedWalletsRaw) : null;
        if (Array.isArray(parsedWallets) && parsedWallets.length > 0) {
          setWallets(parsedWallets);
          setActiveWalletId(parsedWallets[0].id);
        } else if (demoMode) {
          const seeded = DEMO_WALLETS.map((w) => ({ ...w, entries: [] }));
          setWallets(seeded);
          setActiveWalletId(seeded[0]?.id || '');
        }
      } catch {
        if (demoMode) {
          const seeded = DEMO_WALLETS.map((w) => ({ ...w, entries: [] }));
          setWallets(seeded);
          setActiveWalletId(seeded[0]?.id || '');
        }
      }

      try {
        const grpRaw = localStorage.getItem('catatstruk_groups_v1');
        const grp = grpRaw ? JSON.parse(grpRaw) : null;
        if (Array.isArray(grp?.friends)) setFriends(grp.friends);
      } catch { }

      if (demoMode) {
        setFriends(DEMO_FRIENDS.map((f) => ({ ...f })));
        startVisitorImpressionTracker({
          isDemo: true,
          path: window.location.pathname || '/wallets',
          visitorLabel: 'Demo Guest',
        });
      } else if (auth?.token) {
        fetch('/api/friends', {
          headers: { Authorization: `Bearer ${auth.token}` },
        })
          .then((r) => r.json())
          .then((d) => {
            if (d?.ok && Array.isArray(d.friends)) {
              setFriends(d.friends);
            }
          })
          .catch(() => { });

        fetch('/api/wallets', {
          headers: { Authorization: `Bearer ${auth.token}` },
        })
          .then((r) => r.json())
          .then((d) => {
            if (d?.ok && Array.isArray(d.wallets) && d.wallets.length > 0) {
              setWallets(d.wallets);
              setActiveWalletId(d.wallets[0].id);
            }
          })
          .catch(() => { })
          .finally(() => {
            walletsDbLoadedRef.current = true;
          });

        // Muat gaji & sampingan terbaru, cicilan aktif bulan ini, serta pengeluaran berjalan bulan ini
        const currentYmNow = new Date().toISOString().slice(0, 7);
        fetch('/api/financial-plan', { headers: { Authorization: `Bearer ${auth.token}` } })
          .then((r) => r.json())
          .then((d) => {
            if (d?.ok && d.plan) {
              if (Number(d.plan.monthlySalary) > 0) setMonthlySalary(Number(d.plan.monthlySalary));
              setSideIncome(Math.max(0, Number(d.plan.sideIncome) || 0));
            }
          })
          .catch(() => { });

        fetch('/api/installments', { headers: { Authorization: `Bearer ${auth.token}` } })
          .then((r) => r.json())
          .then((d) => {
            if (d?.ok && Array.isArray(d.installments)) {
              setAllInstallments(d.installments);
            }
          })
          .catch(() => { });

        fetch('/api/transactions', { headers: { Authorization: `Bearer ${auth.token}` } })
          .then((r) => r.json())
          .then((d) => {
            if (d?.ok && Array.isArray(d.transactions)) {
              setAllTransactions(d.transactions);
            }
          })
          .catch(() => { });
      }
    } catch { }
  }, []);

  useEffect(() => {
    if (!authReady || !username) return;
    try {
      localStorage.setItem(getWalletsStorageKey(username), JSON.stringify(wallets));
    } catch { }
    if (isDemoSession() || !walletsDbLoadedRef.current) return;
    const timer = setTimeout(async () => {
      try {
        const authRaw = localStorage.getItem('catatstruk_auth_v1');
        const auth = authRaw ? JSON.parse(authRaw) : null;
        if (!auth?.token) return;
        await fetch('/api/wallets', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${auth.token}`,
          },
          body: JSON.stringify({ wallets }),
        });
      } catch { }
    }, 600);
    return () => clearTimeout(timer);
  }, [authReady, username, wallets]);

  useEffect(() => {
    if (wallets.length > 0 && !wallets.some((w) => w.id === activeWalletId)) {
      setActiveWalletId(wallets[0].id);
    }
  }, [wallets, activeWalletId]);

  const selectedYm = `${selectedYear}-${selectedMonth}`;
  const currentYmNow = new Date().toISOString().slice(0, 7);

  // Hitung bulan sebelumnya & tanggal cutoff (tanggal terakhir bulan)
  const cutoffMeta = useMemo(() => {
    const [sy, sm] = selectedYm.split('-').map(Number);
    const monthsIdShort = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const monthsEnShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const prevDateObj = new Date(sy, sm - 1, 0); // tanggal terakhir bulan sebelumnya
    const prevY = prevDateObj.getFullYear();
    const prevM = prevDateObj.getMonth() + 1;
    const prevLastDay = prevDateObj.getDate();
    const prevYm = `${prevY}-${String(prevM).padStart(2, '0')}`;

    const curLastDateObj = new Date(sy, sm, 0); // tanggal terakhir bulan terpilih
    const curLastDay = curLastDateObj.getDate();

    return {
      prevYm,
      prevCutoffId: `${prevLastDay} ${monthsIdShort[prevM - 1]} ${prevY}`,
      prevCutoffEn: `${prevLastDay} ${monthsEnShort[prevM - 1]} ${prevY}`,
      curCutoffId: `${curLastDay} ${monthsIdShort[sm - 1]} ${sy}`,
      curCutoffEn: `${curLastDay} ${monthsEnShort[sm - 1]} ${sy}`,
    };
  }, [selectedYm]);

  const availableYears = useMemo(() => {
    const curY = new Date().getFullYear();
    const set = new Set([String(curY), String(curY + 1)]);
    (allTransactions || []).forEach((tx) => {
      const y = String(tx?.date || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    });
    (wallets || []).forEach((w) => {
      (w.entries || []).forEach((e) => {
        const y = String(e?.month || e?.date || '').slice(0, 4);
        if (/^\d{4}$/.test(y)) set.add(y);
      });
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allTransactions, wallets]);

  const activeInstallmentDue = useMemo(() => {
    const [cy, cm] = selectedYm.split('-').map(Number);
    return (allInstallments || []).reduce((sum, inst) => {
      if (inst.isClosed && inst.closedAt && inst.closedAt < selectedYm) return sum;
      const tenor = Math.max(1, Number(inst.totalTenor) || 1);
      const [sy, sm] = String(inst.startMonth || '').split('-').map(Number);
      if (!sy || !sm || !cy || !cm) return sum;
      const idx = (cy - sy) * 12 + (cm - sm) + 1;
      if (idx >= 1 && idx <= tenor) return sum + (Number(inst.monthlyAmount) || 0);
      return sum;
    }, 0);
  }, [allInstallments, selectedYm]);

  const runningExpenseThisMonth = useMemo(() => {
    return (allTransactions || [])
      .filter((tx) => {
        if (!tx || tx.status === 'outstanding') return false;
        if (!String(tx.date || '').startsWith(`${selectedYm}-`)) return false;
        if (String(tx.id || '').startsWith('tx_wallet_')) return false;
        if (String(tx.category || '').toLowerCase().includes('cicilan')) return false;
        return true;
      })
      .reduce((s, tx) => s + (Number(tx.total) || 0), 0);
  }, [allTransactions, selectedYm]);

  // Hitung status tiap dompet untuk bulan terpilih + sisa cutoff bulan sebelumnya (masuk pemasukan, belum dibagi ke dompet)
  const { periodWallets, cutoffCarryOver } = useMemo(() => {
    let totalPrevCutoffRemaining = 0;

    const mapped = (wallets || []).map((w) => {
      const rawEntries = Array.isArray(w.entries) ? w.entries : [];
      const normEntries = rawEntries.map((ent) => {
        const entMonth = String(ent.month || ent.date || '').slice(0, 7) || currentYmNow;
        const mode = ent.mode === 'topup' ? 'topup' : 'spend';
        const label = ent.note || ent.merchant || (mode === 'topup' ? 'Tambah alokasi' : 'Pemakaian saldo');
        const timeText = ent.date ? `${ent.date}${ent.at ? ` • ${ent.at}` : ''}` : (ent.at || entMonth);
        return { ...ent, entMonth, mode, label, timeText };
      });

      const baseAllocated = Math.max(0, Number(w.allocated) || 0);
      const baseUsed = Math.max(0, Number(w.used) || 0);

      // 1. Hitung sisa saldo dompet ini di tanggal cutoff bulan sebelumnya (prevYm)
      const prevEntriesTopUp = normEntries
        .filter((e) => e.entMonth === cutoffMeta.prevYm && e.mode === 'topup')
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const prevEntriesSpend = normEntries
        .filter((e) => e.entMonth === cutoffMeta.prevYm && e.mode === 'spend')
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);

      const prevAlloc = cutoffMeta.prevYm === currentYmNow
        ? Math.max(baseAllocated, prevEntriesTopUp)
        : prevEntriesTopUp;
      const prevSpend = cutoffMeta.prevYm === currentYmNow
        ? Math.max(baseUsed, prevEntriesSpend)
        : prevEntriesSpend;
      totalPrevCutoffRemaining += Math.max(0, prevAlloc - prevSpend);

      // 2. Hitung alokasi & pemakaian dompet ini khusus di bulan terpilih (fresh per bulan; carry-over masuk ke pemasukan global)
      const selEntriesTopUp = normEntries
        .filter((e) => e.entMonth === selectedYm && e.mode === 'topup')
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const selEntriesSpend = normEntries
        .filter((e) => e.entMonth === selectedYm && e.mode === 'spend')
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);

      const monthTopUp = selectedYm === currentYmNow
        ? Math.max(baseAllocated, selEntriesTopUp)
        : selEntriesTopUp;
      const monthSpend = selectedYm === currentYmNow
        ? Math.max(baseUsed, selEntriesSpend)
        : selEntriesSpend;

      return {
        ...w,
        allocated: monthTopUp,
        used: monthSpend,
        monthTopUp,
        monthSpend,
        periodEntries: normEntries.filter((e) => e.entMonth === selectedYm),
      };
    });

    return { periodWallets: mapped, cutoffCarryOver: totalPrevCutoffRemaining };
  }, [wallets, selectedYm, currentYmNow, cutoffMeta.prevYm]);

  const activeWallet = useMemo(
    () => periodWallets.find((w) => w.id === activeWalletId) || periodWallets[0] || null,
    [periodWallets, activeWalletId]
  );

  const walletSummary = useMemo(() => {
    let totalAllocated = 0;
    let totalUsed = 0;
    (periodWallets || []).forEach((w) => {
      totalAllocated += Math.max(0, Number(w.allocated) || 0);
      totalUsed += Math.max(0, Number(w.used) || 0);
    });
    const totalRemaining = Math.max(0, totalAllocated - totalUsed);
    const baseIncome = (Number(monthlySalary) || 0) + (Number(sideIncome) || 0);
    // Sisa saldo dompet pada cutoff akhir bulan lalu otomatis masuk sebagai pemasukan bulan ini (belum dibagi ke dompet)
    const totalIncome = baseIncome + cutoffCarryOver;
    const totalCommitted = (Number(activeInstallmentDue) || 0) + (Number(runningExpenseThisMonth) || 0);
    const unallocatedSalary = totalIncome - totalCommitted - totalAllocated;
    return {
      totalAllocated,
      totalUsed,
      totalRemaining,
      cutoffCarryOver,
      baseIncome,
      totalIncome,
      totalCommitted,
      unallocatedSalary,
    };
  }, [periodWallets, cutoffCarryOver, monthlySalary, sideIncome, activeInstallmentDue, runningExpenseThisMonth]);

  const selectWallet = (id, index) => {
    setActiveWalletId(id);
    setAdjustAmount('');
    setAdjustNote('');
    setAdjustError('');
    if (carouselRef.current) {
      const cardEl = carouselRef.current.children?.[index];
      if (cardEl && typeof cardEl.scrollIntoView === 'function') {
        cardEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }
  };

  const handleAddWallet = (e) => {
    e.preventDefault();
    setCreateError('');
    const allocNum = CurrencyHelper.parse(walletAllocated);
    const effectiveRole = ownerRole === 'Lainnya' ? (customRoleName.trim() || (isEn ? 'Other' : 'Lainnya')) : ownerRole;
    const resolvedName =
      ownerUsername === '__manual__'
        ? walletName.trim()
        : ownerUsername === '__self__'
          ? `${effectiveRole} (@${username})`
          : `${effectiveRole} (@${ownerUsername})`;

    if (!resolvedName || allocNum <= 0) {
      setCreateError(isEn ? 'Please select an owner and enter a valid amount.' : 'Pilih pemilik dompet dan masukkan nominal yang valid.');
      return;
    }
    if (allocNum > Math.max(0, walletSummary.unallocatedSalary)) {
      setCreateError(
        isEn
          ? `Amount exceeds unallocated salary balance (Max: ${formatRp(Math.max(0, walletSummary.unallocatedSalary))}).`
          : `Nominal tidak boleh melebihi sisa gaji belum dibagi (Maks: ${formatRp(Math.max(0, walletSummary.unallocatedSalary))}).`
      );
      return;
    }
    const nowObj = new Date();
    const todayIso = nowObj.toISOString().slice(0, 10);
    const entryDate = selectedYm === currentYmNow ? todayIso : `${selectedYm}-01`;
    const initialEntry = {
      id: `we_${Date.now()}`,
      mode: 'topup',
      amount: allocNum,
      category: '',
      note: isEn ? 'Initial allocation' : 'Alokasi awal',
      date: entryDate,
      month: selectedYm,
      at: nowObj.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    };
    const newWallet = {
      id: `wallet_${Date.now()}`,
      name: resolvedName,
      owner: ownerUsername === '__self__' ? username : (ownerUsername === '__manual__' ? '' : ownerUsername),
      role: ownerRole,
      allocated: selectedYm === currentYmNow ? allocNum : 0,
      used: 0,
      note: walletNote.trim(),
      entries: [initialEntry],
    };
    setWallets((prev) => [newWallet, ...prev]);
    setActiveWalletId(newWallet.id);
    setWalletName('');
    setWalletAllocated('');
    setWalletNote('');
    setCreateError('');
    setShowCreateForm(false);
  };

  const handleWalletAction = (mode) => {
    if (!activeWallet) return;
    setAdjustError('');
    const amt = CurrencyHelper.parse(adjustAmount);
    if (amt <= 0) {
      setAdjustError(
        mode === 'spend'
          ? (isEn
            ? '⚠️ Please enter an amount to spend first (or pick a preset above).'
            : '⚠️ Masukkan nominal saldo yang ingin dipakai terlebih dahulu (atau pilih preset di atas).')
          : (isEn
            ? '⚠️ Please enter an amount to add funds first (or pick a preset above).'
            : '⚠️ Masukkan nominal dana yang ingin ditambahkan terlebih dahulu (atau pilih preset di atas).')
      );
      return;
    }

    const currentLeft = Math.max(0, (Number(activeWallet.allocated) || 0) - (Number(activeWallet.used) || 0));
    if (mode === 'spend' && amt > currentLeft) {
      setAdjustError(
        isEn
          ? `Spend amount exceeds remaining wallet balance (${formatRp(currentLeft)}).`
          : `Nominal pemakaian tidak boleh melebihi sisa saldo dompet (${formatRp(currentLeft)}).`
      );
      return;
    }
    if (mode === 'topup' && amt > Math.max(0, walletSummary.unallocatedSalary)) {
      setAdjustError(
        isEn
          ? `Top-up exceeds unallocated salary (${formatRp(Math.max(0, walletSummary.unallocatedSalary))}).`
          : `Tambahan dana melebihi sisa gaji belum dibagi (${formatRp(Math.max(0, walletSummary.unallocatedSalary))}).`
      );
      return;
    }

    const nowObj = new Date();
    const todayIso = nowObj.toISOString().slice(0, 10);
    const entryDate = selectedYm === currentYmNow ? todayIso : `${selectedYm}-01`;
    const entry = {
      id: `we_${Date.now()}`,
      mode,
      amount: amt,
      category: mode === 'spend' ? adjustCategory : '',
      note: adjustNote.trim() || (mode === 'spend' ? 'Pemakaian saldo' : 'Tambah alokasi'),
      date: entryDate,
      month: selectedYm,
      at: nowObj.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    };
    setWallets((prev) =>
      prev.map((w) => {
        if (w.id !== activeWallet.id) return w;
        const prevEntries = Array.isArray(w.entries) ? w.entries : [];
        const nextEntries = [entry, ...prevEntries].slice(0, 80);
        if (selectedYm !== currentYmNow) {
          return { ...w, entries: nextEntries };
        }
        if (mode === 'spend') {
          return { ...w, used: (Number(w.used) || 0) + amt, entries: nextEntries };
        }
        return { ...w, allocated: (Number(w.allocated) || 0) + amt, entries: nextEntries };
      })
    );

    if (mode === 'spend' && syncToDashboard) {
      const todayIso = new Date().toISOString().slice(0, 10);
      const txObj = {
        id: `tx_wallet_${Date.now()}`,
        date: todayIso,
        merchant: `${activeWallet.name}${adjustNote.trim() ? ` — ${adjustNote.trim()}` : ''}`,
        category: adjustCategory || 'Pengeluaran Sehari-hari',
        paymentMethod: 'Dompet Digital',
        total: amt,
        tax: 0,
        service: 0,
        notes: `Dari Dompet Digital: ${activeWallet.name}`,
        status: 'confirmed',
        items: [
          {
            name: adjustNote.trim() || `Pemakaian ${activeWallet.name}`,
            qty: 1,
            price: amt,
            amount: amt,
            owner: activeWallet.owner || 'Saya',
          },
        ],
      };
      try {
        const rawTx = localStorage.getItem('catatstruk_transactions_v1');
        const prevTx = rawTx ? JSON.parse(rawTx) : [];
        const nextTx = [txObj, ...(Array.isArray(prevTx) ? prevTx : [])];
        localStorage.setItem('catatstruk_transactions_v1', JSON.stringify(nextTx));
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
    }

    setAdjustAmount('');
    setAdjustNote('');
  };

  const isEn = lang !== 'id';
  const t = I18N[lang] || I18N.en;
  const activeWalletLeft = activeWallet
    ? Math.max(0, (Number(activeWallet.allocated) || 0) - (Number(activeWallet.used) || 0))
    : 0;
  const parsedAdjustAmt = CurrencyHelper.parse(adjustAmount);
  const spendExceedsBalance = parsedAdjustAmt > activeWalletLeft;
  const parsedCreateAlloc = CurrencyHelper.parse(walletAllocated);
  const createExceedsSalary = parsedCreateAlloc > Math.max(0, walletSummary.unallocatedSalary);

  if (!authReady) {
    return (
      <LoadingOverlay
        visible={true}
        text={t.navLoading || 'Memeriksa sesi…'}
        ariaLabel={t.navLoading || 'Memeriksa sesi'}
      />
    );
  }

  return (
    <div className="app-shell">
      <AppNavigation />

      <div className="route-page-head">
        <div>
          <span className="auth-badge">👛 DIGITAL WALLET</span>
          <h2>{isEn ? 'Digital Wallets' : 'Dompet Digital'}</h2>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ minWidth: '100px' }}>
            <CustomSelect
              value={selectedYear}
              onChange={(val) => setSelectedYear(val)}
              ariaLabel={isEn ? 'Select Year' : 'Pilih Tahun'}
              options={availableYears.map((y) => ({ value: y, label: y }))}
            />
          </div>
          <div style={{ minWidth: '132px' }}>
            <CustomSelect
              value={selectedMonth}
              onChange={(val) => setSelectedMonth(val)}
              ariaLabel={isEn ? 'Select Month' : 'Pilih Bulan'}
              options={['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map((mo, idx) => {
                const namesId = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
                const namesEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
                return { value: mo, label: isEn ? namesEn[idx] : namesId[idx] };
              })}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowCreateForm((prev) => !prev)}
          >
            {showCreateForm ? (isEn ? 'Close' : 'Tutup') : (isEn ? '+ New Wallet' : '+ Buat Dompet')}
          </button>
        </div>
      </div>

      {/* Top Wallet Balance Hero Header */}
      <div className="wallet-hero-strip">
        <div style={{ position: 'relative', zIndex: 1 }}>
          <span style={{ fontSize: '0.76rem', fontWeight: 700, letterSpacing: '0.06em', opacity: 0.88 }}>
            {isEn ? 'TOTAL WALLET BALANCE LEFT' : 'TOTAL SISA SALDO DOMPET'}
          </span>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, marginTop: '2px', letterSpacing: '-0.02em' }}>
            {formatRp(walletSummary.totalRemaining)}
          </div>
          <div style={{ fontSize: '0.72rem', opacity: 0.84, marginTop: '3px', fontWeight: 600 }}>
            {isEn
              ? `Cutoff ${cutoffMeta.curCutoffEn} → leftover automatically carries over to next month's income`
              : `Cutoff ${cutoffMeta.curCutoffId} → sisa saldo otomatis masuk pemasukan bulan berikutnya`}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', position: 'relative', zIndex: 1 }}>
          <div className="wallet-hero-stat-pill is-allocated">
            <span style={{ fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '5px', color: '#e0f2fe', fontWeight: 700 }}>
              <span style={{ width: '7px', height: '7px', borderRadius: '999px', background: '#7dd3fc', display: 'inline-block' }} />
              {isEn ? 'Allocated' : 'Dialokasikan'}
            </span>
            <strong style={{ color: '#ffffff' }}>{formatRp(walletSummary.totalAllocated)}</strong>
          </div>
          <div className="wallet-hero-stat-pill is-used">
            <span style={{ fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '5px', color: '#ffedd5', fontWeight: 700 }}>
              <span style={{ width: '7px', height: '7px', borderRadius: '999px', background: '#fb923c', display: 'inline-block' }} />
              {isEn ? 'Used' : 'Terpakai'}
            </span>
            <strong style={{ color: '#fef3c7' }}>{formatRp(walletSummary.totalUsed)}</strong>
          </div>
          {walletSummary.cutoffCarryOver > 0 && (
            <div
              className="wallet-hero-stat-pill"
              style={{
                background: 'rgba(16, 185, 129, 0.24)',
                border: '1px solid rgba(167, 243, 208, 0.5)',
              }}
              title={
                isEn
                  ? `Remaining wallet balance at ${cutoffMeta.prevCutoffEn} cutoff automatically added to this month's available income (not yet split into wallets)`
                  : `Sisa saldo dompet pada cutoff ${cutoffMeta.prevCutoffId} otomatis masuk sebagai pemasukan bulan ini (belum dibagi ke dompet masing-masing)`
              }
            >
              <span style={{ fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '5px', color: '#d1fae5', fontWeight: 700 }}>
                🔄 {isEn ? `Carry-Over (${cutoffMeta.prevCutoffEn})` : `Carry-Over (${cutoffMeta.prevCutoffId})`}
              </span>
              <strong style={{ color: '#ffffff' }}>+{formatRp(walletSummary.cutoffCarryOver)}</strong>
            </div>
          )}
          <span
            style={{
              padding: '8px 14px',
              borderRadius: '999px',
              fontSize: '0.78rem',
              fontWeight: 800,
              background: walletSummary.unallocatedSalary < 0 ? 'rgba(239, 68, 68, 0.9)' : 'rgba(255, 255, 255, 0.94)',
              color: walletSummary.unallocatedSalary < 0 ? '#ffffff' : '#065f46',
              boxShadow: '0 6px 14px rgba(15, 23, 42, 0.14)',
            }}
            title={
              isEn
                ? `Salary ${formatRp(walletSummary.baseIncome)} + Carry-Over ${formatRp(walletSummary.cutoffCarryOver)} − Installments ${formatRp(activeInstallmentDue)} − Running Expenses ${formatRp(runningExpenseThisMonth)} − Wallets ${formatRp(walletSummary.totalAllocated)}`
                : `Gaji ${formatRp(walletSummary.baseIncome)} + Carry-Over ${formatRp(walletSummary.cutoffCarryOver)} − Cicilan ${formatRp(activeInstallmentDue)} − Biaya Berjalan ${formatRp(runningExpenseThisMonth)} − Alokasi Dompet ${formatRp(walletSummary.totalAllocated)}`
            }
          >
            {walletSummary.unallocatedSalary < 0
              ? (isEn ? `Over Salary: ${formatRp(Math.abs(walletSummary.unallocatedSalary))}` : `Melebihi Sisa Gaji: ${formatRp(Math.abs(walletSummary.unallocatedSalary))}`)
              : (isEn ? `Available Income Left: ${formatRp(walletSummary.unallocatedSalary)}` : `Sisa Dana Tersedia: ${formatRp(walletSummary.unallocatedSalary)}`)}
          </span>
        </div>
      </div>

      {/* Modal Buat Dompet Baru */}
      {showCreateForm && (
        <div className="modal modal-center" role="dialog" aria-modal="true" aria-labelledby="create-wallet-modal-title">
          <div className="modal-backdrop" onClick={() => setShowCreateForm(false)}></div>
          <div className="modal-sheet" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <h3 id="create-wallet-modal-title" style={{ margin: 0, fontSize: '1rem' }}>
                👛 {isEn ? 'Add New Person / Pocket Wallet' : 'Tambah Dompet Baru'}
              </h3>
              <button type="button" className="icon-btn" onClick={() => setShowCreateForm(false)} aria-label="Tutup">
                &times;
              </button>
            </div>
            <form onSubmit={handleAddWallet} className="modal-body" style={{ display: 'grid', gap: '12px' }}>
          <div className="form-grid">
            <div className="field">
              <label>{isEn ? 'Registered Owner (Tagged User)' : 'Pemilik Dompet (User Terdaftar)'}</label>
              <CustomSelect
                value={ownerUsername}
                onChange={(val) => {
                  setOwnerUsername(val);
                  setCreateError('');
                }}
                options={[
                  { value: '__self__', label: `@${username} (${isEn ? 'Myself' : 'Saya Sendiri'})` },
                  ...friends.map((f) => ({
                    value: f.username,
                    label: `@${f.username}${f.groupName ? ` (${f.groupName})` : ''}`,
                  })),
                  { value: '__manual__', label: isEn ? 'Custom Name…' : 'Input Nama Manual…' },
                ]}
              />
            </div>
            <div className="field">
              <label>{isEn ? 'Role / Relationship' : 'Peran / Hubungan'}</label>
              <CustomSelect
                value={
                  userGender === 'male' && ownerRole === 'Suami'
                    ? 'Istri'
                    : userGender === 'female' && ownerRole === 'Istri'
                      ? 'Suami'
                      : ownerRole
                }
                onChange={(val) => setOwnerRole(val)}
                options={[
                  { value: 'Pribadi', label: isEn ? 'Personal (Pribadi)' : 'Pribadi' },
                  ...(userGender !== 'female' ? [{ value: 'Istri', label: isEn ? 'Wife (Istri)' : 'Istri' }] : []),
                  ...(userGender !== 'male' ? [{ value: 'Suami', label: isEn ? 'Husband (Suami)' : 'Suami' }] : []),
                  { value: 'Anak', label: isEn ? 'Child (Anak)' : 'Anak' },
                  { value: 'Keluarga', label: isEn ? 'Family / Savings' : 'Keluarga / Tabungan' },
                  { value: 'Lainnya', label: isEn ? 'Other (Lainnya)' : 'Lainnya' },
                ]}
              />
              {!userGender && (
                <small className="muted" style={{ display: 'block', marginTop: '4px' }}>
                  {isEn ? 'Tip: Set Gender (Male/Female) in Account Settings to filter spouse role.' : 'Tips: Atur Gender (Male/Female) di Pengaturan Akun untuk menyesuaikan opsi Istri/Suami.'}
                </small>
              )}
            </div>
          </div>

          {ownerRole === 'Lainnya' && ownerUsername !== '__manual__' && (
            <div className="field">
              <label>{isEn ? 'Specify Other Role' : 'Keterangan Peran Lainnya'}</label>
              <input
                type="text"
                value={customRoleName}
                onChange={(e) => setCustomRoleName(e.target.value)}
                placeholder={isEn ? 'e.g. Parents, Sibling, Hobby' : 'cth: Orang Tua, Adik, Hobi'}
              />
            </div>
          )}

          <div className="form-grid">
            {ownerUsername === '__manual__' && (
              <div className="field">
                <label>{isEn ? 'Custom Wallet Name' : 'Nama Dompet Manual'}</label>
                <input
                  type="text"
                  value={walletName}
                  onChange={(e) => setWalletName(e.target.value)}
                  placeholder={isEn ? 'e.g. Family Emergency' : 'cth: Tabungan Darurat'}
                  required
                />
              </div>
            )}
            <div className="field" style={ownerUsername !== '__manual__' ? { gridColumn: '1 / -1' } : undefined}>
              <label>
                {isEn ? 'Monthly Allocation (Rp)' : 'Alokasi Dana Bulanan (Rp)'}{' '}
                <small className="muted">
                  ({isEn ? 'Max' : 'Maks'}: {formatRp(Math.max(0, walletSummary.unallocatedSalary))})
                </small>
              </label>
              <div className="currency-input">
                <span className="currency-prefix">Rp</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={walletAllocated}
                  onChange={(e) => {
                    setWalletAllocated(formatRupiahInput(e.target.value));
                    setCreateError('');
                  }}
                  placeholder="0"
                  required
                />
              </div>
            </div>
          </div>
          {(createError || createExceedsSalary) && (
            <p className="form-error" style={{ margin: 0 }}>
              {createError || (isEn
                ? `Amount exceeds unallocated salary balance (Max: ${formatRp(Math.max(0, walletSummary.unallocatedSalary))}).`
                : `Nominal tidak boleh melebihi sisa gaji belum dibagi (Maks: ${formatRp(Math.max(0, walletSummary.unallocatedSalary))}).`)}
            </p>
          )}
          <div className="field">
            <label>{isEn ? 'Purpose Note (Optional)' : 'Catatan Kegunaan (Opsional)'}</label>
            <input
              type="text"
              value={walletNote}
              onChange={(e) => setWalletNote(e.target.value)}
              placeholder={isEn ? 'e.g. Groceries, school, transport' : 'cth: Belanja rumah, sekolah anak, transport'}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setShowCreateForm(false)}>
              {isEn ? 'Cancel' : 'Batal'}
            </button>
            <button type="submit" className="btn btn-primary" disabled={parsedCreateAlloc <= 0 || createExceedsSalary}>
              {isEn ? '+ Save Wallet' : '+ Simpan Dompet'}
            </button>
          </div>
            </form>
          </div>
        </div>
      )}

      {wallets.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '32px 20px', display: 'grid', gap: '12px', justifyItems: 'center' }}>
          <h3 style={{ margin: 0 }}>{isEn ? 'No digital wallets yet' : 'Belum ada dompet digital'}</h3>
          <p className="muted" style={{ margin: 0, maxWidth: '420px', fontSize: '0.86rem' }}>
            {isEn
              ? 'Create separate swipeable wallet cards for yourself, your spouse, or your children.'
              : 'Buat dompet terpisah yang bisa digeser untuk Pribadi, Istri, Anak, atau Tabungan.'}
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={() => setShowCreateForm(true)}>
              {isEn ? '+ Create Wallet' : '+ Buat Dompet'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const starter = DEMO_WALLETS.map((w) => ({ ...w, used: 0, id: `wallet_${Date.now()}_${w.id}`, entries: [] }));
                setWallets(starter);
                setActiveWalletId(starter[0]?.id || '');
              }}
            >
              {isEn ? 'Load Sample Wallets (Personal, Spouse, Kids)' : 'Muat Contoh Dompet (Pribadi, Istri, Anak)'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Stacked Wallet Cards (Left) + Active Wallet Detail (Right) */}
          <div className="wallet-stage">
            <div className="wallet-stack-shell">
              <div
                className="wallet-stack"
                style={{ height: `${Math.max(196, (periodWallets.length - 1) * 54 + 202)}px` }}
              >
                {(() => {
                  const activeIdx = Math.max(0, periodWallets.findIndex((item) => item.id === activeWallet?.id));
                  let backSlot = 0;
                  return periodWallets.map((w, idx) => {
                    const alloc = Math.max(0, Number(w.allocated) || 0);
                    const used = Math.max(0, Number(w.used) || 0);
                    const left = alloc - used;
                    const pct = alloc > 0 ? Math.min(100, Math.round((used / alloc) * 100)) : 0;
                    const isActive = idx === activeIdx;
                    const slot = isActive ? wallets.length - 1 : backSlot++;
                    const scale = isActive ? 1 : Math.max(0.92, 1 - (wallets.length - 1 - slot) * 0.025);
                    const themeClass = CARD_THEMES[idx % CARD_THEMES.length];

                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => selectWallet(w.id, idx)}
                        className={`wallet-physical-card ${themeClass}${isActive ? ' is-active' : ''}`}
                        style={{
                          top: `${slot * 54}px`,
                          zIndex: isActive ? wallets.length + 10 : slot + 1,
                          transform: `scale(${scale})`,
                          '--stack-scale': scale,
                        }}
                      >
                        {/* Top Peek Strip (always visible even when stacked behind) */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                            <div className="wallet-card-chip" aria-hidden="true" />
                            <span style={{ fontSize: '0.84rem', fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {w.name}
                            </span>
                          </div>
                          <span style={{ fontSize: '0.8rem', fontWeight: 800, whiteSpace: 'nowrap', opacity: 0.95 }}>
                            {isActive ? (isEn ? 'WALLET POCKET' : 'POS DOMPET') : formatRp(left)}
                          </span>
                        </div>

                        <div style={{ margin: '10px 0 6px' }}>
                          <div style={{ fontSize: '0.72rem', fontWeight: 600, opacity: 0.8 }}>
                            {isEn ? 'Remaining Balance' : 'Sisa Saldo'}
                          </div>
                          <div style={{ fontSize: '1.55rem', fontWeight: 800, marginTop: '2px' }}>
                            {formatRp(left)}
                          </div>
                        </div>

                        <div style={{ width: '100%' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', fontWeight: 700 }}>
                            <span style={{ color: '#fde68a' }}>{isEn ? 'Used' : 'Terpakai'}: {formatRp(used)}</span>
                            <span style={{ color: '#d1fae5' }}>{isEn ? 'Limit' : 'Alokasi'}: {formatRp(alloc)}</span>
                          </div>
                          <div className="wallet-card-progress">
                            <span style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      </button>
                    );
                  });
                })()}
              </div>
              {wallets.length > 1 && (() => {
                const activeIdx = Math.max(0, wallets.findIndex((item) => item.id === activeWallet?.id));
                const prevIdx = (activeIdx - 1 + wallets.length) % wallets.length;
                const nextIdx = (activeIdx + 1) % wallets.length;
                return (
                  <div className="wallet-stack-nav">
                    <button
                      type="button"
                      className="wallet-stack-nav-btn is-up"
                      onClick={() => selectWallet(wallets[prevIdx].id, prevIdx)}
                      title={isEn ? 'Previous Wallet' : 'Dompet Sebelumnya'}
                      aria-label={isEn ? 'Previous Wallet' : 'Dompet Sebelumnya'}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polyline points="18 15 12 9 6 15" />
                      </svg>
                    </button>
                    <span className="wallet-stack-nav-count">
                      {activeIdx + 1} / {wallets.length}
                    </span>
                    <button
                      type="button"
                      className="wallet-stack-nav-btn is-down"
                      onClick={() => selectWallet(wallets[nextIdx].id, nextIdx)}
                      title={isEn ? 'Next Wallet' : 'Dompet Berikutnya'}
                      aria-label={isEn ? 'Next Wallet' : 'Dompet Berikutnya'}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>
                  </div>
                );
              })()}
            </div>

          {/* Active Wallet Detail & Quick Actions */}
          {activeWallet && (
            <section className="card" style={{ display: 'grid', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <span className="muted" style={{ fontSize: '0.76rem', fontWeight: 700 }}>
                    {isEn ? 'ACTIVE WALLET' : 'DOMPET AKTIF'}
                  </span>
                  <h3 style={{ margin: '2px 0 0', fontSize: '1.2rem' }}>{activeWallet.name}</h3>
                  {activeWallet.note && (
                    <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.82rem' }}>{activeWallet.note}</p>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {(Number(activeWallet.used) || 0) > 0 && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                      onClick={() =>
                        setWallets((prev) =>
                          prev.map((item) => {
                            if (item.id !== activeWallet.id) return item;
                            const keptEntries = (Array.isArray(item.entries) ? item.entries : []).filter((ent) => {
                              const entYm = String(ent.month || ent.date || '').slice(0, 7) || currentYmNow;
                              return entYm !== selectedYm;
                            });
                            return selectedYm === currentYmNow
                              ? { ...item, used: 0, entries: keptEntries }
                              : { ...item, entries: keptEntries };
                          })
                        )
                      }
                    >
                      {isEn ? 'Reset Month' : 'Reset Bulan'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger-outline"
                    style={{ padding: '6px 12px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    onClick={() => setConfirmDeleteWallet(activeWallet)}
                  >
                    <TrashIcon size={14} />
                    <span>{isEn ? 'Delete Wallet' : 'Hapus Dompet'}</span>
                  </button>
                </div>
              </div>

              {/* Quick Spend / Top-up Controls */}
              <div style={{ display: 'grid', gap: '10px', padding: '14px', borderRadius: '14px', background: 'var(--surface-alt)', border: '1px solid var(--border)' }}>
                <div className="wallet-preset-row">
                  {[50000, 100000, 250000, 500000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '6px 10px', fontSize: '0.76rem' }}
                      onClick={() => {
                        setAdjustAmount(formatRupiahInput(preset));
                        setAdjustError('');
                      }}
                    >
                      {formatRp(preset)}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <div className="currency-input" style={{ flex: '1 1 160px' }}>
                    <span className="currency-prefix">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={adjustAmount}
                      onChange={(e) => {
                        setAdjustAmount(formatRupiahInput(e.target.value));
                        setAdjustError('');
                      }}
                      placeholder="0"
                    />
                  </div>
                  <input
                    type="text"
                    value={adjustNote}
                    onChange={(e) => setAdjustNote(e.target.value)}
                    placeholder={isEn ? 'Note (optional)' : 'Keterangan (opsional)'}
                    style={{ flex: '1 1 180px', padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)' }}
                  />
                  <div style={{ flex: '1 1 190px' }}>
                    <CustomSelect
                      value={adjustCategory}
                      onChange={(val) => setAdjustCategory(val)}
                      ariaLabel={isEn ? 'Expense Category' : 'Kategori Pengeluaran'}
                      options={GLOBAL_EXPENSE_CATEGORIES.map((c) => ({
                        value: c.value,
                        label: isEn ? c.labelEn : c.labelId,
                      }))}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={spendExceedsBalance}
                    onClick={() => handleWalletAction('spend')}
                  >
                    {isEn ? '- Record Spend' : '- Pakai Saldo'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleWalletAction('topup')}
                  >
                    {isEn ? '+ Add Funds' : '+ Tambah Dana'}
                  </button>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={syncToDashboard}
                    onChange={(e) => setSyncToDashboard(e.target.checked)}
                    style={{ accentColor: 'var(--primary)' }}
                  />
                  <span>
                    {isEn
                      ? 'Auto-record spend to Dashboard Expenses (using selected global category)'
                      : 'Otomatis catat ke Pengeluaran Beranda (sesuai kategori global terpilih)'}
                  </span>
                </label>
                {(adjustError || spendExceedsBalance) && (
                  <p className="form-error" style={{ margin: 0 }}>
                    {adjustError || (isEn
                      ? `Spend amount exceeds remaining wallet balance (${formatRp(activeWalletLeft)}).`
                      : `Nominal pemakaian melebihi sisa saldo dompet (${formatRp(activeWalletLeft)}).`)}
                  </p>
                )}
              </div>

              {/* Monthly Activity History inside Active Wallet (Filtered by Top Year + Month) */}
              {(() => {
                const filteredEntries = Array.isArray(activeWallet.periodEntries) ? activeWallet.periodEntries : [];
                const sumTopUp = filteredEntries.filter((e) => e.mode === 'topup').reduce((s, e) => s + (Number(e.amount) || 0), 0);
                const sumSpend = filteredEntries.filter((e) => e.mode === 'spend').reduce((s, e) => s + (Number(e.amount) || 0), 0);
                return (
                  <div style={{ display: 'grid', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.86rem' }}>
                        {isEn ? `Wallet Activity (${selectedYm})` : `Riwayat Dompet (${selectedYm})`}
                      </strong>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '0.75rem' }}>
                        <span style={{ padding: '3px 9px', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.12)', color: '#047857', fontWeight: 700 }}>
                          {isEn ? 'In:' : 'Masuk:'} +{formatRp(sumTopUp)}
                        </span>
                        <span style={{ padding: '3px 9px', borderRadius: '999px', background: 'rgba(239, 68, 68, 0.1)', color: '#b91c1c', fontWeight: 700 }}>
                          {isEn ? 'Out:' : 'Keluar:'} -{formatRp(sumSpend)}
                        </span>
                      </div>
                    </div>

                    {filteredEntries.length === 0 ? (
                      <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
                        {isEn ? 'No activity recorded for this month yet.' : 'Belum ada catatan pemakaian pada bulan ini.'}
                      </p>
                    ) : (
                      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '6px', maxHeight: '220px', overflowY: 'auto' }}>
                        {filteredEntries.map((ent) => (
                          <li
                            key={ent.id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '8px',
                              fontSize: '0.82rem',
                              padding: '8px 10px',
                              borderRadius: '10px',
                              background: 'var(--surface-alt)',
                            }}
                          >
                            <span>
                              <strong>{ent.label}</strong> <small className="muted">• {ent.timeText}</small>
                            </span>
                            <strong style={{ color: ent.mode === 'spend' ? '#dc2626' : '#059669', whiteSpace: 'nowrap' }}>
                              {ent.mode === 'spend' ? '-' : '+'}{formatRp(ent.amount)}
                            </strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })()}
            </section>
          )}
          </div>
        </>
      )}
      <ConfirmModal
        open={Boolean(confirmDeleteWallet)}
        title={isEn ? 'Delete Wallet?' : 'Hapus Dompet Digital?'}
        message={
          isEn
            ? `Are you sure you want to delete wallet "${confirmDeleteWallet?.name || ''}"?`
            : `Apakah Anda yakin ingin menghapus dompet "${confirmDeleteWallet?.name || ''}"?`
        }
        confirmLabel={isEn ? 'Yes, Delete' : 'Ya, Hapus'}
        cancelLabel={isEn ? 'Cancel' : 'Batal'}
        onConfirm={() => {
          if (confirmDeleteWallet) {
            setWallets((prev) => prev.filter((item) => item.id !== confirmDeleteWallet.id));
          }
          setConfirmDeleteWallet(null);
        }}
        onCancel={() => setConfirmDeleteWallet(null)}
      />
    </div>
  );
}
