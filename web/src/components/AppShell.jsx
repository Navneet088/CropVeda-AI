import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  CloudSun,
  FlaskConical,
  History,
  Info,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  ScanLine,
  Sprout,
  Wheat,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { initialsOf } from '../lib/format.js';
import { HorizonArt } from './HorizonArt.jsx';
import { LanguageToggle } from './LanguageToggle.jsx';
import { LogoMark } from './Logo.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/weather', label: 'Weather', icon: CloudSun },
  { to: '/mandi', label: 'Mandi Bhav', icon: Wheat },
  { to: '/soil', label: 'Soil photo', icon: ScanLine, step: '01' },
  { to: '/crop', label: 'Crop match', icon: Sprout, step: '02' },
  { to: '/fertilizer', label: 'Fertilizer check', icon: FlaskConical, step: '03' },
  { to: '/plant-disease', label: 'Plant disease', icon: Leaf },
  { to: '/history', label: 'History', icon: History },
];

function UserAvatar({ user, size = 'sm' }) {
  const [broken, setBroken] = useState(false);
  const className = `avatar${size === 'lg' ? ' avatar--lg' : ''}`;
  if (user.avatarUrl && !broken) {
    return (
      <span className={className}>
        <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      </span>
    );
  }
  return (
    <span className={className} aria-hidden="true">
      {initialsOf(user.fullName)}
    </span>
  );
}

function SidebarContent({ onNavigate }) {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <>
      <Link to="/" className="sidebar__brand" onClick={onNavigate} aria-label={t('CropVeda AI overview')}>
        <LogoMark size={40} />
        <span className="brand-text">
          <span className="brand-name">CropVeda AI</span>
          <span className="brand-tag">{t('Field advisory')}</span>
        </span>
      </Link>

      <nav className="sidebar__nav" aria-label={t('Workspace')}>
        <span className="nav-label">{t('Workspace')}</span>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}
            >
              <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
              <span>{t(item.label)}</span>
              {item.step ? <span className="nav-step">{item.step}</span> : null}
            </NavLink>
          );
        })}
      </nav>

      <div className="sidebar__spacer" />

      <div className="sidebar__note">
        <Info size={16} aria-hidden="true" />
        <span>{t('Photos and charts stay on the server briefly, then clear automatically. Your scores and notes are saved.')}</span>
      </div>

      <HorizonArt className="sidebar__horizon" />

      <div className="sidebar__lang">
        <span className="sidebar__lang-label">{t('App language')}</span>
        <LanguageToggle tone="dark" />
      </div>

      <div className="sidebar__foot">
        <Link to="/settings" className="sidebar-user" onClick={onNavigate} title={t('Profile settings')}>
          <UserAvatar user={user} />
          <span className="sidebar-user__text">
            <span className="sidebar-user__name" title={user.fullName}>
              {user.fullName}
            </span>
            <span className="sidebar-user__meta">{user.farmName || user.email}</span>
          </span>
        </Link>
        <button type="button" className="icon-btn" onClick={handleLogout} aria-label={t('Sign out')} title={t('Sign out')}>
          <LogOut size={18} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

export function AppShell() {
  const { t } = useI18n();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [drawerOpen]);

  return (
    <div className="shell">
      <a href="#main-content" className="skip-link">
        {t('Skip to content')}
      </a>
      <aside className="sidebar">
        <SidebarContent />
      </aside>

      <div className="main">
        <header className="mobile-bar">
          <Link to="/" className="sidebar__brand" aria-label={t('CropVeda AI overview')}>
            <LogoMark size={34} />
            <span className="brand-text">
              <span className="brand-name">CropVeda AI</span>
            </span>
          </Link>
          <div className="mobile-bar__tools">
            <LanguageToggle />
            <button
              type="button"
              className="icon-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label={t('Open navigation menu')}
              aria-expanded={drawerOpen}
              aria-controls="mobile-drawer"
            >
              <Menu size={22} aria-hidden="true" />
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>

      {drawerOpen ? (
        <>
          <button
            type="button"
            className="drawer-scrim"
            aria-label={t('Close navigation menu')}
            onClick={() => setDrawerOpen(false)}
          />
          <div id="mobile-drawer" className="drawer" role="dialog" aria-modal="true" aria-label={t('Navigation')}>
            <div className="drawer__head">
              <span className="eyebrow eyebrow--light">{t('Menu')}</span>
              <button type="button" className="icon-btn" onClick={() => setDrawerOpen(false)} aria-label={t('Close menu')}>
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </div>
        </>
      ) : null}
    </div>
  );
}

function LoadingPlate() {
  const { t } = useI18n();
  return (
    <div className="loader-plate" aria-hidden="true">
      <article className="loader-card">
        <div className="loader-card__top">
          <span className="loader-card__kicker">{t('Reading the ground')}</span>
          <span className="loader-card__index">{t('FIELD NOTE · 00')}</span>
        </div>

        <div className="loader-card__scene">
          <svg
            className="loader-scene"
            viewBox="0 0 520 260"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
            focusable="false"
          >
            <rect width="520" height="260" fill="var(--green-soft)" />
            <circle cx="420" cy="52" r="26" fill="var(--ochre)" opacity=".82" />

            <path
              d="M0 118c62-30 118-35 184-17 55 15 99 9 148-7 70-23 124-11 188 12v154H0Z"
              fill="var(--moss)"
              opacity=".4"
            />

            <path d="M0 124c78-18 150-12 222 2 74 14 136 6 195-7 40-9 75-6 103 1v140H0Z" fill="var(--green)" />
            <path d="M0 163c68 7 143-11 220-5 87 7 146 15 214 7 33-4 61-4 86-1v96H0Z" fill="var(--ochre)" />
            <path d="M0 197c78-8 150 9 228 3 84-6 139 7 207 1 33-3 60-2 85 3v56H0Z" fill="var(--terracotta)" />
            <path d="M0 227c82 7 156-7 236-2 80 5 146 10 212 3 29-3 52-3 72 0v32H0Z" fill="var(--green-deep)" />

            <path
              d="M0 163c68 7 143-11 220-5 87 7 146 15 214 7 33-4 61-4 86-1M0 197c78-8 150 9 228 3 84-6 139 7 207 1 33-3 60-2 85 3M0 227c82 7 156-7 236-2 80 5 146 10 212 3 29-3 52-3 72 0"
              fill="none"
              stroke="var(--surface-strong)"
              strokeOpacity=".24"
              strokeWidth="1.5"
            />
            <path
              d="M42 148c34-5 66-2 96 4M300 142c43 3 84-5 126-1M54 184c52-6 104-1 156 5M310 184c42-4 86 1 126 6M74 216c52-5 100 2 146 4M320 217c44-4 90-1 132 3"
              fill="none"
              stroke="var(--surface-strong)"
              strokeOpacity=".18"
              strokeWidth="1.4"
              strokeLinecap="round"
            />

            <path
              d="M170 132c-3 14-9 26-19 38M172 137c3 16 10 28 21 40M170 155c-1 9 1 17 5 26"
              fill="none"
              stroke="var(--surface-strong)"
              strokeOpacity=".26"
              strokeWidth="1.4"
              strokeLinecap="round"
            />

            <path
              d="M58 122c2-7 5-11 9-14M63 122c0-5 2-9 4-12M273 121c1-6 4-10 8-13M278 121c1-5 2-8 5-11"
              fill="none"
              stroke="var(--green-deep)"
              strokeOpacity=".5"
              strokeWidth="1.5"
              strokeLinecap="round"
            />

            <path d="M170 125c0-13-2-25 2-39" fill="none" stroke="var(--green-deep)" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M171 102c-15-1-24-9-27-23 15 1 24 9 27 23z" fill="var(--green)" />
            <path d="M172 92c2-14 11-23 25-26-1 14-10 23-25 26z" fill="var(--moss)" />

            <path d="M344 124c0-8 1-15 3-22" fill="none" stroke="var(--green-deep)" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M346 109c9-1 16-6 19-14-9 1-16 6-19 14z" fill="var(--green)" />
            <path d="M345 114c-8 0-14-4-17-11 8 1 14 5 17 11z" fill="var(--moss)" />

            <ellipse cx="116" cy="248" rx="10" ry="3.2" fill="var(--ochre)" opacity=".38" />
            <ellipse cx="306" cy="250" rx="7" ry="2.4" fill="var(--ochre)" opacity=".32" />
            <ellipse cx="430" cy="246" rx="12" ry="3.4" fill="var(--ochre)" opacity=".34" />
          </svg>

          <div className="loader-card__scan" />
          <div className="loader-sample">
            <span className="loader-sample__dot" />
            <span>{t('Sample 01 · Soil profile')}</span>
          </div>
        </div>

        <div className="loader-card__foot">
          <div>
            <strong>{t('Gathering your field context')}</strong>
            <span className="loader-card__meta">{t('Soil, crop, weather and mandi tools')}</span>
          </div>
          <span className="loader-card__dial">
            <span className="spinner" />
          </span>
        </div>
      </article>
      <HorizonArt className="loader-horizon" />
    </div>
  );
}

export function FullPageLoader({ label = null, detail = '', full = false }) {
  const { t, localize } = useI18n();
  const labelText = localize(label || 'Loading…');
  if (!full) {
    return (
      <div className="full-loader full-loader--inline" role="status" aria-live="polite">
        <LogoMark size={34} />
        <span className="spinner spinner--lg" aria-hidden="true" />
        <p>{labelText}</p>
      </div>
    );
  }

  const heading = labelText.replace(/(?:\.\.\.|…)+\s*$/, '');
  const copy = localize(detail || 'Gathering your tools, saved field notes and account.');

  return (
    <div className="full-loader full-loader--page" role="status" aria-live="polite">
      <div className="loader-frame">
        <header className="loader-top" aria-hidden="true">
          <div className="loader-brand">
            <LogoMark size={38} />
            <span className="brand-text">
              <span className="brand-name">CropVeda AI</span>
              <span className="brand-tag">{t('Field advisory')}</span>
            </span>
          </div>
          <span className="loader-top__note">{t('Field desk · Secure session')}</span>
        </header>

        <div className="loader-stage">
          <div className="loader-copy">
            <span className="eyebrow eyebrow--accent" aria-hidden="true">
              <span className="loader-eyebrow-dot" />
              {t('Preparing your field desk')}
            </span>
            <h1>{heading}</h1>
            <p className="loader-copy__lede">{copy}</p>
            <div className="loader-progress" aria-hidden="true">
              <div className="loader-strata">
                <span className="loader-strata__band loader-strata__band--top" />
                <span className="loader-strata__band loader-strata__band--mid" />
                <span className="loader-strata__band loader-strata__band--deep" />
              </div>
              <div className="loader-progress__meta">
                <span>{t('Reading soil layers')}</span>
                <span>{t('Soil · Crop · Nutrition')}</span>
              </div>
            </div>
          </div>
          <LoadingPlate />
        </div>
      </div>
    </div>
  );
}
