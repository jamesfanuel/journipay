export const ITINERARY_CURRENCIES = [
  { code: 'IDR', symbol: 'Rp', locale: 'id-ID', label: 'IDR (Rp) — Indonesia' },
  { code: 'JPY', symbol: '¥', locale: 'ja-JP', label: 'JPY (¥) — Jepang' },
  { code: 'USD', symbol: '$', locale: 'en-US', label: 'USD ($) — Amerika' },
  { code: 'SGD', symbol: 'S$', locale: 'en-SG', label: 'SGD (S$) — Singapura' },
  { code: 'MYR', symbol: 'RM ', locale: 'ms-MY', label: 'MYR (RM) — Malaysia' },
  { code: 'THB', symbol: '฿', locale: 'th-TH', label: 'THB (฿) — Thailand' },
  { code: 'KRW', symbol: '₩', locale: 'ko-KR', label: 'KRW (₩) — Korea Selatan' },
  { code: 'EUR', symbol: '€', locale: 'de-DE', label: 'EUR (€) — Eropa' },
  { code: 'AUD', symbol: 'A$', locale: 'en-AU', label: 'AUD (A$) — Australia' },
];

export function getCurrencyMeta(code = 'IDR') {
  const clean = String(code || 'IDR').toUpperCase();
  return ITINERARY_CURRENCIES.find((c) => c.code === clean) || ITINERARY_CURRENCIES[0];
}

export function resolvePlanCurrency(plan) {
  if (plan?.currency) return String(plan.currency).toUpperCase();
  const itemWithCur = Array.isArray(plan?.items) ? plan.items.find((it) => it?.currency) : null;
  if (itemWithCur?.currency) return String(itemWithCur.currency).toUpperCase();
  const title = String(plan?.title || '');
  if (/jepang|japan|tokyo|kyoto|osaka/i.test(title)) return 'JPY';
  if (/korea|seoul|busan/i.test(title)) return 'KRW';
  if (/singap/i.test(title)) return 'SGD';
  if (/thailand|bangkok|phuket/i.test(title)) return 'THB';
  if (/malaysia|kuala lumpur/i.test(title)) return 'MYR';
  return 'IDR';
}

export function formatItineraryMoney(amount, currencyCode = 'IDR') {
  const meta = getCurrencyMeta(currencyCode);
  const val = Math.max(0, Math.round(Number(amount) || 0));
  const sep = meta.code === 'IDR' ? ' ' : '';
  return `${meta.symbol}${sep}${val.toLocaleString(meta.locale)}`;
}

export function computeConfirmedAgendaActual(items) {
  return (Array.isArray(items) ? items : []).reduce((sum, it) => {
    if (it?.confirmed === 'match') return sum + Math.max(0, Number(it.cost) || 0);
    if (it?.confirmed === 'edited') return sum + Math.max(0, Number(it.actualCost) || 0);
    return sum;
  }, 0);
}

const ITIN_MONTH_MAP = {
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

export function parseItineraryDateRange(plan) {
  const directStart = String(plan?.startDate || plan?.departureDate || '').slice(0, 10);
  const directEnd = String(plan?.endDate || '').slice(0, 10);
  let startDate = /^\d{4}-\d{2}-\d{2}$/.test(directStart) ? directStart : '';
  let endDate = /^\d{4}-\d{2}-\d{2}$/.test(directEnd) ? directEnd : '';

  if (!startDate || !endDate) {
    const title = String(plan?.title || '');
    const rangeMatch = title.match(/(\d{1,2})\s*[–\-]\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
    if (rangeMatch) {
      const d1 = String(Math.min(31, Math.max(1, parseInt(rangeMatch[1], 10) || 1))).padStart(2, '0');
      const d2 = String(Math.min(31, Math.max(1, parseInt(rangeMatch[2], 10) || 1))).padStart(2, '0');
      const mm = ITIN_MONTH_MAP[rangeMatch[3].toLowerCase()];
      const yyyy = rangeMatch[4];
      if (mm) {
        if (!startDate) startDate = `${yyyy}-${mm}-${d1}`;
        if (!endDate) endDate = `${yyyy}-${mm}-${d2}`;
      }
    } else {
      const singleMatch = title.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
      if (singleMatch) {
        const d1 = String(Math.min(31, Math.max(1, parseInt(singleMatch[1], 10) || 1))).padStart(2, '0');
        const mm = ITIN_MONTH_MAP[singleMatch[2].toLowerCase()];
        const yyyy = singleMatch[3];
        if (mm) {
          if (!startDate) startDate = `${yyyy}-${mm}-${d1}`;
          if (!endDate) endDate = `${yyyy}-${mm}-${d1}`;
        }
      }
    }
  }

  return { startDate, endDate: endDate || startDate };
}

export function isItineraryExpired(plan, todayIso = '') {
  const today = /^\d{4}-\d{2}-\d{2}$/.test(todayIso) ? todayIso : new Date().toISOString().slice(0, 10);
  const { startDate, endDate } = parseItineraryDateRange(plan);
  const cutoff = endDate || startDate;
  if (!cutoff) return false;
  return cutoff < today;
}
