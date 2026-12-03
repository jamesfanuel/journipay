'use client';

export default function TopMerchantsCard() {
  return (
    <section className="card" id="dashboard-top-merchants">
      <div className="card-header">
        <h3 data-i18n="topMerchantTitle">🏪 Top Merchant</h3>
        <div className="merchant-group-tabs" role="tablist" aria-label="Filter Top Merchant">
          <button type="button" className="merchant-group-btn dash-mgroup-btn" data-dash-mgroup="month" data-i18n="filterMonth">Bulan Ini</button>
          <button type="button" className="merchant-group-btn dash-mgroup-btn" data-dash-mgroup="year" data-i18n="filterYear">Tahun Ini</button>
          <button type="button" className="merchant-group-btn dash-mgroup-btn active" data-dash-mgroup="all" data-i18n="filterAll">Semua</button>
        </div>
      </div>
      <div className="search-box" style={{ marginBottom: '10px' }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input type="search" id="dash-merchant-search" placeholder="Cari nama merchant..." />
      </div>
      <div id="dash-merchant-summary" className="merchant-stats-summary"></div>
      <div
        className="dash-merchant-toolbar"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          marginTop: '10px',
          marginBottom: '8px',
        }}
      >
        <span id="dash-msort-label" className="muted" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
          ↕ Urutkan daftar:
        </span>
        <div className="merchant-group-tabs" role="tablist" aria-label="Urutkan Daftar Merchant">
          <button type="button" className="merchant-group-btn dash-msort-btn active" data-dash-msort="spent" id="btn-dash-msort-spent">
            ↓ Total Amount
          </button>
          <button type="button" className="merchant-group-btn dash-msort-btn" data-dash-msort="visits" id="btn-dash-msort-visits">
            ↓ Total Visit
          </button>
        </div>
      </div>
      <div id="dashboard-top-merchants-list" className="merchant-stats-list dashboard-top-merchants-list"></div>
    </section>
  );
}
