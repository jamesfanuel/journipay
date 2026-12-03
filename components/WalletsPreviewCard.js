'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import WalletCardStack from '@/components/WalletCardStack';
import { getSavedLang } from '@/lib/i18n';
import { formatRp } from '@/lib/currency';
import { isDemoSession, DEMO_USER, DEMO_WALLETS } from '@/lib/demo-data';

export default function WalletsPreviewCard() {
  const [lang, setLang] = useState('id');
  const [wallets, setWallets] = useState([]);
  const [activeWalletId, setActiveWalletId] = useState('');

  useEffect(() => {
    setLang(getSavedLang());
    const onLang = (e) => { if (e?.detail) setLang(e.detail); };
    window.addEventListener('catatstruk-lang-changed', onLang);

    const load = () => {
      try {
        const demoMode = isDemoSession();
        const authRaw = localStorage.getItem('catatstruk_auth_v1');
        const auth = authRaw ? JSON.parse(authRaw) : null;
        const uname = demoMode ? DEMO_USER.username : (auth?.user?.username || 'guest');
        const raw = localStorage.getItem(`catatstruk_wallets_v1_${uname}`);
        const parsed = raw ? JSON.parse(raw) : null;
        if (Array.isArray(parsed) && parsed.length > 0) {
          setWallets(parsed);
          setActiveWalletId((prev) => (parsed.some((w) => w.id === prev) ? prev : parsed[0].id));
        } else if (demoMode) {
          setWallets(DEMO_WALLETS);
          setActiveWalletId((prev) => (DEMO_WALLETS.some((w) => w.id === prev) ? prev : DEMO_WALLETS[0]?.id || ''));
        } else {
          setWallets([]);
          setActiveWalletId('');
        }
      } catch {
        setWallets([]);
      }
    };

    load();
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener('catatstruk-lang-changed', onLang);
      window.removeEventListener('storage', load);
    };
  }, []);

  const isEn = lang === 'en';
  const totalAllocated = wallets.reduce((s, w) => s + Math.max(0, Number(w.allocated) || 0), 0);
  const totalUsed = wallets.reduce((s, w) => s + Math.max(0, Number(w.used) || 0), 0);
  const totalRemaining = totalAllocated - totalUsed;

  return (
    <section className="card" id="dashboard-wallets-card">
      <div className="card-header">
        <h3>👛 {isEn ? 'Digital Wallets' : 'Dompet Digital'}</h3>
        <Link href="/wallets" className="link-btn">
          {isEn ? 'Manage →' : 'Kelola →'}
        </Link>
      </div>

      {wallets.length === 0 ? (
        <p className="muted" style={{ margin: '6px 0 0', fontSize: '0.84rem' }}>
          {isEn
            ? 'No wallet pockets yet. Open Digital Wallets to allocate your monthly funds.'
            : 'Belum ada pos dompet digital. Buka Dompet Digital untuk membagi alokasi dana bulanan.'}
        </p>
      ) : (
        <div style={{ display: 'grid', gap: '12px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: '8px',
            }}
          >
            <div
              style={{
                padding: '9px 10px',
                borderRadius: '12px',
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
              }}
            >
              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#0369a1', display: 'block' }}>
                {isEn ? 'Allocated' : 'Dialokasikan'}
              </span>
              <strong style={{ fontSize: '0.88rem' }}>{formatRp(totalAllocated)}</strong>
            </div>
            <div
              style={{
                padding: '9px 10px',
                borderRadius: '12px',
                background: 'rgba(251, 146, 60, 0.14)',
                border: '1px solid rgba(251, 146, 60, 0.4)',
              }}
            >
              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#c2410c', display: 'block' }}>
                {isEn ? 'Used' : 'Terpakai'}
              </span>
              <strong style={{ fontSize: '0.88rem', color: '#c2410c' }}>{formatRp(totalUsed)}</strong>
            </div>
            <div
              style={{
                padding: '9px 10px',
                borderRadius: '12px',
                background: totalRemaining < 0 ? '#fef2f2' : 'rgba(16, 185, 129, 0.1)',
                border: `1px solid ${totalRemaining < 0 ? '#fca5a5' : 'rgba(16, 185, 129, 0.3)'}`,
              }}
            >
              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: totalRemaining < 0 ? '#b91c1c' : '#047857', display: 'block' }}>
                {isEn ? 'Remaining' : 'Sisa Saldo'}
              </span>
              <strong style={{ fontSize: '0.88rem', color: totalRemaining < 0 ? '#dc2626' : '#047857' }}>
                {formatRp(totalRemaining)}
              </strong>
            </div>
          </div>

          <WalletCardStack
            wallets={wallets}
            activeId={activeWalletId}
            onSelect={(id) => setActiveWalletId(id)}
            isEn={isEn}
            compact={true}
          />
        </div>
      )}
    </section>
  );
}
