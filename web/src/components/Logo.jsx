import { useId } from 'react';
import { useI18n } from '../i18n/index.jsx';

export function LogoMark({ size = 40 }) {
  const clipId = `soilmark-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clipId}>
          <rect width="64" height="64" rx="15" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="64" height="64" fill="#f3ead8" />
        <path d="M0 43c11-6 22-6 33 0s21 6 31 0v22H0z" fill="#b0522a" />
        <path d="M0 51c11-5 22-5 33 0s21 5 31 0v14H0z" fill="#c99a3e" />
        <path d="M32 43c-1-12 4-21 15-25-1 11-5 21-15 25z" fill="#3c6b4a" />
        <path d="M32 43c0-8-4-13-12-16 1 8 5 13 12 16z" fill="#234d36" />
        <path d="M32 43V32" stroke="#234d36" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function Brand({ size = 40, tag = true }) {
  const { t } = useI18n();
  return (
    <span className="sidebar__brand" style={{ padding: 0 }}>
      <LogoMark size={size} />
      <span className="brand-text">
        <span className="brand-name">CropVeda AI</span>
        {tag ? <span className="brand-tag">{t('Field advisory')}</span> : null}
      </span>
    </span>
  );
}
