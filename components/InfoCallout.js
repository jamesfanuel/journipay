'use client';

export default function InfoCallout({
  variant = 'info', // 'info' | 'success' | 'warning' | 'danger'
  title = '',
  children,
  action = null,
  style = undefined,
}) {
  return (
    <div className={`info-callout is-${variant}`} style={style} role="status">
      <div className="info-callout-icon" aria-hidden="true">
        {variant === 'warning' || variant === 'danger' ? (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="8" x2="12" y2="13" />
            <circle cx="12" cy="17" r="1" fill="currentColor" />
          </svg>
        ) : (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="7.5" r="1" fill="currentColor" />
            <line x1="12" y1="11.5" x2="12" y2="17.5" />
          </svg>
        )}
      </div>
      <div className="info-callout-body">
        {title && <div className="info-callout-title">{title}</div>}
        <div className="info-callout-text">{children}</div>
      </div>
      {action && <div className="info-callout-action">{action}</div>}
    </div>
  );
}
