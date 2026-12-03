/**
 * Shared Currency Helper Class for consistent IDR formatting & parsing across pages.
 */
export class CurrencyHelper {
  constructor({ symbol = 'Rp', locale = 'id-ID' } = {}) {
    this.symbol = symbol;
    this.locale = locale;
  }

  format(amount) {
    const val = Math.round(Number(amount) || 0);
    const abs = Math.abs(val).toLocaleString(this.locale);
    return val < 0 ? `-${this.symbol} ${abs}` : `${this.symbol} ${abs}`;
  }

  formatInput(raw) {
    const digits = String(raw || '').replace(/[^\d]/g, '');
    if (!digits) return '';
    return Number(digits).toLocaleString(this.locale);
  }

  parse(raw) {
    if (typeof raw === 'number') return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
    const digits = String(raw || '').replace(/[^\d]/g, '');
    return digits ? Math.max(0, parseInt(digits, 10) || 0) : 0;
  }

  static formatRp(amount) {
    return idrCurrency.format(amount);
  }

  static formatInput(raw) {
    return idrCurrency.formatInput(raw);
  }

  static parse(raw) {
    return idrCurrency.parse(raw);
  }
}

export const idrCurrency = new CurrencyHelper({ symbol: 'Rp', locale: 'id-ID' });
export const formatRp = (amount) => idrCurrency.format(amount);
export const formatRupiahInput = (raw) => idrCurrency.formatInput(raw);
export const parseRupiahInput = (raw) => idrCurrency.parse(raw);
