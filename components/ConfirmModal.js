'use client';

import { useEffect } from 'react';

export default function ConfirmModal({
  open = false,
  title = 'Konfirmasi Hapus',
  message = 'Apakah Anda yakin ingin menghapus data ini?',
  confirmLabel = 'Ya, Hapus',
  cancelLabel = 'Batal',
  danger = true,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onCancel?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div className="modal modal-center" role="dialog" aria-modal="true" aria-labelledby="confirm-modal-title" style={{ zIndex: 120 }}>
      <div className="modal-backdrop" onClick={onCancel}></div>
      <div className="modal-sheet" style={{ maxWidth: '420px' }}>
        <div className="modal-header">
          <h3 id="confirm-modal-title" style={{ margin: 0, fontSize: '1rem' }}>
            {danger ? '⚠️ ' : ''}{title}
          </h3>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label={cancelLabel}>
            &times;
          </button>
        </div>
        <div className="modal-body">
          <p style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.55, color: 'var(--text)' }}>
            {message}
          </p>
        </div>
        <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: '8px' }}>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
