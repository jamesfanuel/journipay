'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import AppNavigation from '@/components/AppNavigation';
import CustomSelect from '@/components/CustomSelect';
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

  const activeWallet = useMemo(
    () => wallets.find((w) => w.id === activeWalletId) || wallets[0] || null,
    [wallets, activeWalletId]
  );

  const walletSummary = useMemo(() => {
    let totalAllocated = 0;
    let totalUsed = 0;
    (wallets || []).forEach((w) => {
      totalAllocated += Math.max(0, Number(w.allocated) || 0);
      totalUsed += Math.max(0, Number(w.used) || 0);
    });
    const totalRemaining = totalAllocated - totalUsed;
    const unallocatedSalary = (Number(monthlySalary) || 0) - totalAllocated;
    return { totalAllocated, totalUsed, totalRemaining, unallocatedSalary };
  }, [wallets, monthlySalary]);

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
    const newWallet = {
      id: `wallet_${Date.now()}`,
      name: resolvedName,
      owner: ownerUsername === '__self__' ? username : (ownerUsername === '__manual__' ? '' : ownerUsername),
      role: ownerRole,
      allocated: allocNum,
      used: 0,
      note: walletNote.trim(),
      entries: [],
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
    if (amt <= 0) return;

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

    const entry = {
      id: `we_${Date.now()}`,
      mode,
      amount: amt,
      category: mode === 'spend' ? adjustCategory : '',
      note: adjustNote.trim() || (mode === 'spend' ? 'Pemakaian saldo' : 'Tambah alokasi'),
      at: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    };
    setWallets((prev) =>
      prev.map((w) => {
        if (w.id !== activeWallet.id) return w;
        const prevEntries = Array.isArray(w.entries) ? w.entries : [];
        if (mode === 'spend') {
          return { ...w, used: (Number(w.used) || 0) + amt, entries: [entry, ...prevEntries].slice(0, 10) };
        }
        return { ...w, allocated: (Number(w.allocated) || 0) + amt, entries: [entry, ...prevEntries].slice(0, 10) };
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
          <span className="auth-badge">👛 DIGITAL WALLET PROTOTYPE</span>
          <h2>{isEn ? 'Digital Wallets' : 'Dompet Digital'}</h2>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowCreateForm((prev) => !prev)}
          >
            {showCreateForm ? (isEn ? 'Close' : 'Tutup') : (isEn ? '+ New Wallet' : '+ Buat Dompet')}
          </button>
          <Link href="/" className="btn btn-secondary route-back-desktop-only">{t.backDashboard}</Link>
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
        </div>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', position: 'relative', zIndex: 1 }}>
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
          >
            {walletSummary.unallocatedSalary < 0
              ? (isEn ? `Over Salary: ${formatRp(Math.abs(walletSummary.unallocatedSalary))}` : `Melebihi Gaji: ${formatRp(Math.abs(walletSummary.unallocatedSalary))}`)
              : (isEn ? `Unallocated Salary: ${formatRp(walletSummary.unallocatedSalary)}` : `Sisa Gaji Belum Dibagi: ${formatRp(walletSummary.unallocatedSalary)}`)}
          </span>
        </div>
      </div>

      {/* Collapsible Create Wallet Form (No Icon Picker) */}
      {showCreateForm && (
        <form onSubmit={handleAddWallet} className="card" style={{ marginBottom: '16px', display: 'grid', gap: '12px' }}>
          <h3 style={{ margin: 0, fontSize: '1rem' }}>
            {isEn ? 'Add New Person / Pocket Wallet' : 'Tambah Dompet Baru'}
          </h3>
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
                style={{ height: `${Math.max(196, (wallets.length - 1) * 54 + 202)}px` }}
              >
                {(() => {
                  const activeIdx = Math.max(0, wallets.findIndex((item) => item.id === activeWallet?.id));
                  let backSlot = 0;
                  return wallets.map((w, idx) => {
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
                          prev.map((item) => (item.id === activeWallet.id ? { ...item, used: 0, entries: [] } : item))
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
                    onClick={() => setWallets((prev) => prev.filter((item) => item.id !== activeWallet.id))}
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
                      onClick={() => setAdjustAmount(formatRupiahInput(preset))}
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
                    disabled={parsedAdjustAmt <= 0 || spendExceedsBalance}
                    onClick={() => handleWalletAction('spend')}
                  >
                    {isEn ? '- Record Spend' : '- Pakai Saldo'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={parsedAdjustAmt <= 0}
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

              {/* Mini Activity Log inside Active Wallet */}
              <div>
                <strong style={{ fontSize: '0.86rem', display: 'block', marginBottom: '6px' }}>
                  {isEn ? 'Recent Wallet Activity' : 'Riwayat Pemakaian Dompet Ini'}
                </strong>
                {(!activeWallet.entries || activeWallet.entries.length === 0) ? (
                  <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
                    {isEn ? 'No activity recorded in this pocket yet.' : 'Belum ada catatan pemakaian di dompet ini.'}
                  </p>
                ) : (
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '6px' }}>
                    {activeWallet.entries.map((ent) => (
                      <li
                        key={ent.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '0.82rem',
                          padding: '8px 10px',
                          borderRadius: '10px',
                          background: 'var(--surface-alt)',
                        }}
                      >
                        <span>
                          <strong>{ent.note}</strong> <small className="muted">• {ent.at}</small>
                        </span>
                        <strong style={{ color: ent.mode === 'spend' ? '#dc2626' : '#059669' }}>
                          {ent.mode === 'spend' ? '-' : '+'}{formatRp(ent.amount)}
                        </strong>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}
          </div>
        </>
      )}
    </div>
  );
}
