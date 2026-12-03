'use client';

import { useEffect, useMemo, useState } from 'react';
import { DatePickerHelper, MONTHS_ID, WEEKDAYS_ID } from '@/lib/date-picker';

export default function CustomDatePicker({
  id,
  value = '',
  onChange,
  maxDate = '',
  minYear = 1940,
  maxYear = new Date().getFullYear(),
  placeholder = 'Pilih tanggal',
  ariaLabel = 'Pilih tanggal',
}) {
  const [open, setOpen] = useState(false);
  const todayISO = useMemo(() => DatePickerHelper.getTodayISO(), []);
  const effectiveMax = maxDate || '';

  const initialParsed = DatePickerHelper.parseISO(value) || DatePickerHelper.parseISO(todayISO);
  const [viewYear, setViewYear] = useState(initialParsed?.year || new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(initialParsed?.month ?? new Date().getMonth());
  const [pendingISO, setPendingISO] = useState(value || '');

  useEffect(() => {
    if (open) {
      const p = DatePickerHelper.parseISO(value) || DatePickerHelper.parseISO(todayISO);
      if (p) {
        setViewYear(p.year);
        setViewMonth(p.month);
      }
      setPendingISO(value || '');
    }
  }, [open, value, todayISO]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const cells = useMemo(() => DatePickerHelper.buildCalendarDays(viewYear, viewMonth), [viewYear, viewMonth]);

  const years = useMemo(() => {
    const arr = [];
    for (let y = maxYear; y >= minYear; y--) arr.push(y);
    return arr;
  }, [minYear, maxYear]);

  const shiftMonth = (delta) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setViewMonth(m);
    setViewYear(y);
  };

  const handleApply = () => {
    if (pendingISO && onChange) {
      onChange(pendingISO);
    }
    setOpen(false);
  };

  return (
    <>
      <button
        id={id}
        type="button"
        className="custom-date-trigger"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span className={value ? '' : 'muted'}>
          {DatePickerHelper.formatDisplay(value, placeholder)}
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      </button>

      {open && (
        <div className="modal modal-center" role="dialog" aria-modal="true" aria-label={ariaLabel}>
          <div className="modal-backdrop" onClick={() => setOpen(false)} />
          <div className="modal-sheet date-picker-sheet dp-animated-sheet">
            <div className="dp-header">
              <button type="button" className="dp-nav-btn" onClick={() => shiftMonth(-1)} aria-label="Bulan sebelumnya">
                &lsaquo;
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <select
                  aria-label="Pilih Bulan"
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="dp-select"
                >
                  {MONTHS_ID.map((name, idx) => (
                    <option key={name} value={idx}>{name}</option>
                  ))}
                </select>
                <select
                  aria-label="Pilih Tahun"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="dp-select"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
              <button type="button" className="dp-nav-btn" onClick={() => shiftMonth(1)} aria-label="Bulan berikutnya">
                &rsaquo;
              </button>
            </div>

            <div className="dp-weekdays">
              {WEEKDAYS_ID.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>

            <div className="dp-grid">
              {cells.map((cell) => {
                if (cell.empty) {
                  return <span key={cell.key} className="dp-day empty" />;
                }
                const isDisabled = Boolean(effectiveMax && cell.iso > effectiveMax);
                const isToday = cell.iso === todayISO;
                const isSelected = cell.iso === pendingISO;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    disabled={isDisabled}
                    className={`dp-day${isToday ? ' today' : ''}${isSelected ? ' selected' : ''}`}
                    onClick={() => setPendingISO(cell.iso)}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <div className="dp-footer">
              <button
                type="button"
                className="btn btn-ghost dp-today-btn"
                onClick={() => {
                  const p = DatePickerHelper.parseISO(todayISO);
                  if (p) {
                    setViewYear(p.year);
                    setViewMonth(p.month);
                    setPendingISO(todayISO);
                  }
                }}
              >
                Hari Ini
              </button>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
                  Batal
                </button>
                <button type="button" className="btn btn-primary" onClick={handleApply} disabled={!pendingISO}>
                  Pilih
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
