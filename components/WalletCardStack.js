'use client';

import { formatRp } from '@/lib/currency';

export const WALLET_CARD_THEMES = [
  'theme-emerald',
  'theme-indigo',
  'theme-amber',
  'theme-rose',
  'theme-slate',
];

export default function WalletCardStack({
  wallets = [],
  activeId = '',
  onSelect,
  isEn = false,
  compact = false,
}) {
  if (!Array.isArray(wallets) || wallets.length === 0) return null;

  const activeIdx = Math.max(0, wallets.findIndex((item) => item.id === activeId));
  const stepOffset = compact ? 46 : 54;
  const cardHeight = compact ? 182 : 196;
  const prevIdx = (activeIdx - 1 + wallets.length) % wallets.length;
  const nextIdx = (activeIdx + 1) % wallets.length;
  let backSlot = 0;

  return (
    <div className="wallet-stack-shell" style={{ marginBottom: compact ? '4px' : undefined, maxWidth: compact ? '100%' : undefined }}>
      <div
        className="wallet-stack"
        style={{ height: `${Math.max(cardHeight, (wallets.length - 1) * stepOffset + cardHeight + 6)}px` }}
      >
        {wallets.map((w, idx) => {
          const alloc = Math.max(0, Number(w.allocated) || 0);
          const used = Math.max(0, Number(w.used) || 0);
          const left = alloc - used;
          const pct = alloc > 0 ? Math.min(100, Math.round((used / alloc) * 100)) : 0;
          const isActive = idx === activeIdx;
          const slot = isActive ? wallets.length - 1 : backSlot++;
          const scale = isActive ? 1 : Math.max(0.92, 1 - (wallets.length - 1 - slot) * 0.025);
          const themeClass = WALLET_CARD_THEMES[idx % WALLET_CARD_THEMES.length];

          return (
            <button
              key={w.id || w.name || idx}
              type="button"
              onClick={() => onSelect?.(w.id, idx)}
              className={`wallet-physical-card ${themeClass}${isActive ? ' is-active' : ''}`}
              style={{
                top: `${slot * stepOffset}px`,
                height: `${cardHeight}px`,
                zIndex: isActive ? wallets.length + 10 : slot + 1,
                transform: `scale(${scale})`,
                '--stack-scale': scale,
              }}
            >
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

              <div style={{ margin: '8px 0 4px' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 600, opacity: 0.85 }}>
                  {isEn ? 'Remaining Balance' : 'Sisa Saldo'}
                </div>
                <div style={{ fontSize: compact ? '1.4rem' : '1.55rem', fontWeight: 800, marginTop: '2px' }}>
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
        })}
      </div>

      {wallets.length > 1 && (
        <div className="wallet-stack-nav">
          <button
            type="button"
            className="wallet-stack-nav-btn is-up"
            onClick={() => onSelect?.(wallets[prevIdx].id, prevIdx)}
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
            onClick={() => onSelect?.(wallets[nextIdx].id, nextIdx)}
            title={isEn ? 'Next Wallet' : 'Dompet Berikutnya'}
            aria-label={isEn ? 'Next Wallet' : 'Dompet Berikutnya'}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
