/**
 * Shared DatePickerHelper Class for consistent date formatting, validation, and calendar grid generation.
 */
export const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export const MONTHS_SHORT_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

export const WEEKDAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export class DatePickerHelper {
  static getTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  static isValidISO(isoDate) {
    return Boolean(isoDate && /^\d{4}-\d{2}-\d{2}$/.test(String(isoDate).trim()));
  }

  static parseISO(isoDate) {
    if (!DatePickerHelper.isValidISO(isoDate)) return null;
    const [year, month, day] = String(isoDate).trim().split('-').map(Number);
    if (!year || !month || !day) return null;
    return { year, month: month - 1, day };
  }

  static toISO(year, monthZeroBased, day) {
    return `${year}-${String(monthZeroBased + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  static formatDisplay(isoDate, placeholder = 'Pilih tanggal') {
    const parsed = DatePickerHelper.parseISO(isoDate);
    if (!parsed) return placeholder;
    return `${parsed.day} ${MONTHS_SHORT_ID[parsed.month]} ${parsed.year}`;
  }

  static buildCalendarDays(viewYear, viewMonth) {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const offset = (firstDay + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < offset; i++) {
      cells.push({ empty: true, key: `e-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = DatePickerHelper.toISO(viewYear, viewMonth, d);
      cells.push({ empty: false, day: d, iso, key: iso });
    }
    return cells;
  }
}
