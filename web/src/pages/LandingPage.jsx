import { useEffect, useId, useRef } from 'react';
import {
  ArrowDown,
  ArrowRight,
  CloudSun,
  FlaskConical,
  History,
  Leaf,
  ScanLine,
  Sprout,
  Wheat,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { HorizonArt } from '../components/HorizonArt.jsx';
import { LanguageToggle } from '../components/LanguageToggle.jsx';
import { LogoMark } from '../components/Logo.jsx';
import { useI18n } from '../i18n/index.jsx';

const FEATURES = [
  {
    id: 'soil',
    number: '01',
    icon: ScanLine,
    title: 'Read your soil',
    description: 'Upload a soil photo to identify its type, inspect the model explanation and start a field test.',
    action: 'Explore soil analysis',
    to: '/login',
    tone: 'sage',
    wide: true,
    chips: ['Photo classification', 'Model explanation', 'Soil health score'],
  },
  {
    id: 'crop',
    number: '02',
    icon: Sprout,
    title: 'Match crops to your field',
    description: 'Use your N, P, K, pH and weather readings to compare suitable crop options.',
    action: 'Explore crop matching',
    to: '/login',
    tone: 'sage',
  },
  {
    id: 'fertilizer',
    number: '03',
    icon: FlaskConical,
    title: 'Plan crop nutrition',
    description: 'Check nutrient gaps and get a fertilizer recommendation with a plain-language explanation.',
    action: 'Explore fertilizer checks',
    to: '/login',
    tone: 'ochre',
  },
  {
    id: 'disease',
    number: '04',
    icon: Leaf,
    title: 'Check a crop leaf',
    description: 'Scan or upload a leaf photo for a disease prediction and practical crop-care guidance.',
    action: 'Explore leaf scanning',
    to: '/login',
    tone: 'sage',
    wide: true,
  },
  {
    id: 'weather',
    number: '05',
    icon: CloudSun,
    title: 'Plan around the weather',
    description: 'See location-based forecasts, rain outlooks, advisories and saved weather history.',
    action: 'Explore weather',
    to: '/login',
    tone: 'sage',
  },
  {
    id: 'mandi',
    number: '06',
    icon: Wheat,
    title: 'Follow Mandi Bhav',
    description: 'Browse the latest available Agmarknet rates for major anaaj and estimate a sale basket.',
    action: 'Explore mandi prices',
    to: '/login',
    tone: 'ochre',
  },
  {
    id: 'history',
    number: '07',
    icon: History,
    title: 'Keep your field history',
    description: 'Revisit saved analyses and past notes without starting over.',
    action: 'Keep a field record',
    to: '/signup',
    tone: 'sage',
  },
];

const STEPS = [
  {
    number: '01',
    title: 'Start with a soil photo',
    copy: 'Upload or take a clear picture of your topsoil to begin a field analysis.',
  },
  {
    number: '02',
    title: 'Add your field readings',
    copy: 'Enter the soil and weather values you know to compare crops and check nutrition.',
  },
  {
    number: '03',
    title: 'Keep the record',
    copy: 'Save your analysis and return to past field notes from your history.',
  },
];

const REVEAL_CLEANUP_MS = 1100;

function FieldScene() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const skyId = `landing-sky-${uid}`;

  return (
    <svg
      className="landing-scene"
      viewBox="0 0 480 360"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--green-soft)" />
          <stop offset="100%" stopColor="#eef3ea" />
        </linearGradient>
      </defs>
      <rect width="480" height="360" fill={`url(#${skyId})`} />

      <g className="landing-scene__layer" style={{ '--depth': 8 }}>
        <g className="landing-scene__enter" style={{ '--enter-delay': '0ms' }}>
          <circle cx="386" cy="84" r="58" fill="var(--landing-sun)" opacity="0.14" />
          <circle cx="386" cy="84" r="34" fill="var(--landing-sun)" />
          <circle cx="376" cy="74" r="19" fill="#fffdf8" opacity="0.16" />
        </g>
      </g>

      <g className="landing-scene__layer" style={{ '--depth': 5 }}>
        <g className="landing-scene__enter" style={{ '--enter-delay': '80ms' }}>
          <path d="M-20 196 Q 86 142 196 172 T 500 158 L 500 380 L -20 380 Z" fill="var(--moss)" opacity="0.74" />
          <path
            d="M58 186 Q 102 164 150 164"
            fill="none"
            stroke="#f6f2e6"
            strokeOpacity="0.24"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path
            d="M292 176 Q 342 158 396 168"
            fill="none"
            stroke="#f6f2e6"
            strokeOpacity="0.2"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>
      </g>

      <g className="landing-scene__layer" style={{ '--depth': 9 }}>
        <g className="landing-scene__enter" style={{ '--enter-delay': '160ms' }}>
          <path d="M-20 232 Q 104 190 220 216 T 500 204 L 500 380 L -20 380 Z" fill="var(--green)" />
          <g fill="none" stroke="var(--green-soft)" strokeOpacity="0.26" strokeWidth="1.5" strokeLinecap="round">
            <path d="M12 250 Q 90 232 168 240" />
            <path d="M4 266 Q 96 246 186 254" />
            <path d="M258 244 Q 336 232 430 240" />
            <path d="M244 258 Q 336 246 474 254" />
            <path d="M22 280 Q 100 264 182 269" />
          </g>
          <g>
            <g transform="translate(132 228)">
              <path d="M0 0v-11" stroke="#c9dcc0" strokeWidth="1.3" strokeLinecap="round" />
              <path d="M0-7c-4-1-6.5-4-7.5-8 4.6.2 7.2 3 7.5 8Z" fill="#9dbb8c" />
              <path d="M0-9c3-1 5.5-3.6 6.5-7.5-4.4.4-6.2 3-6.5 7.5Z" fill="#c2d5b3" />
            </g>
            <g transform="translate(158 223)">
              <path d="M0 0v-9" stroke="#c9dcc0" strokeWidth="1.2" strokeLinecap="round" />
              <path d="M0-6c-3.4-.8-5.4-3.2-6.2-6.6 3.8.2 5.9 2.5 6.2 6.6Z" fill="#9dbb8c" />
              <path d="M0-7.4c2.6-.8 4.6-3 5.4-6.2-3.6.3-5.1 2.5-5.4 6.2Z" fill="#c2d5b3" />
            </g>
            <g transform="translate(354 232)">
              <path d="M0 0v-11" stroke="#c9dcc0" strokeWidth="1.3" strokeLinecap="round" />
              <path d="M0-7c-4-1-6.5-4-7.5-8 4.6.2 7.2 3 7.5 8Z" fill="#9dbb8c" />
              <path d="M0-9c3-1 5.5-3.6 6.5-7.5-4.4.4-6.2 3-6.5 7.5Z" fill="#c2d5b3" />
            </g>
            <g transform="translate(382 226)">
              <path d="M0 0v-9" stroke="#c9dcc0" strokeWidth="1.2" strokeLinecap="round" />
              <path d="M0-6c-3.4-.8-5.4-3.2-6.2-6.6 3.8.2 5.9 2.5 6.2 6.6Z" fill="#9dbb8c" />
              <path d="M0-7.4c2.6-.8 4.6-3 5.4-6.2-3.6.3-5.1 2.5-5.4 6.2Z" fill="#c2d5b3" />
            </g>
          </g>
        </g>
      </g>

      <g className="landing-scene__layer" style={{ '--depth': 13 }}>
        <g className="landing-scene__enter" style={{ '--enter-delay': '240ms' }}>
          <path d="M-20 283 Q 92 265 198 283 T 500 273 L 500 380 L -20 380 Z" fill="var(--landing-clay)" />
          <path
            d="M-20 283 Q 92 265 198 283 T 500 273"
            fill="none"
            stroke="#fff6ea"
            strokeOpacity="0.22"
            strokeWidth="1.3"
          />
          <g fill="none" stroke="#fbe7d7" strokeOpacity="0.32" strokeWidth="1.3" strokeLinecap="round">
            <path d="M38 303h24" />
            <path d="M128 298h18" />
            <path d="M330 302h26" />
            <path d="M416 294h18" />
          </g>
          <path
            d="M262 284c-2 7 3 12-1 20M262 292c5 2 7 6 8 10M260 297c-5 3-7 6-8 10"
            fill="none"
            stroke="#f4e2cc"
            strokeOpacity="0.4"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </g>
      </g>

      <g className="landing-scene__layer" style={{ '--depth': 17 }}>
        <g className="landing-scene__enter" style={{ '--enter-delay': '320ms' }}>
          <path d="M-20 313 Q 112 299 226 314 T 500 303 L 500 380 L -20 380 Z" fill="var(--landing-ochre)" />
          <path
            d="M-20 313 Q 112 299 226 314 T 500 303"
            fill="none"
            stroke="#fff3d9"
            strokeOpacity="0.24"
            strokeWidth="1.3"
          />
          <g fill="none" stroke="#f8e9c8" strokeOpacity="0.34" strokeWidth="1.3" strokeLinecap="round">
            <path d="M58 329h16" />
            <path d="M176 331h26" />
            <path d="M402 327h20" />
          </g>
        </g>
      </g>

      <g className="landing-scene__layer" style={{ '--depth': 21 }}>
        <g className="landing-scene__enter" style={{ '--enter-delay': '400ms' }}>
          <path d="M-20 340 Q 120 327 244 341 T 500 331 L 500 380 L -20 380 Z" fill="var(--green-deep)" />
          <g fill="#f0e2c8" opacity="0.2">
            <circle cx="110" cy="355" r="1.6" />
            <circle cx="322" cy="357" r="1.3" />
            <circle cx="432" cy="351" r="1.5" />
          </g>
        </g>
      </g>
    </svg>
  );
}

function FieldStamp() {
  const { t } = useI18n();
  const ringId = `landing-stamp-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <div className="landing-field-stamp" aria-hidden="true">
      <svg className="landing-stamp__ring" viewBox="0 0 120 120" focusable="false">
        <defs>
          <path id={ringId} d="M 60,60 m -43,0 a 43,43 0 1,1 86,0 a 43,43 0 1,1 -86,0" />
        </defs>
        <circle
          cx="60"
          cy="60"
          r="57"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.2"
          strokeWidth="1"
          strokeDasharray="2 5"
        />
        <text className="landing-stamp__text">
          <textPath href={`#${ringId}`} startOffset="0">
            {t('READ THE GROUND · SOIL · CROP · SEASON ·')}
          </textPath>
        </text>
      </svg>
      <span className="landing-stamp__center">
        <Sprout size={16} strokeWidth={1.9} aria-hidden="true" />
        <span className="landing-stamp__label">
          <strong>{t('Read the ground')}</strong>
        </span>
      </span>
    </div>
  );
}

function useLandingMotion(rootRef) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const targets = Array.from(root.querySelectorAll('[data-reveal]'));
    const timeline = root.querySelector('[data-timeline]');

    if (reduce) {
      timeline?.classList.add('is-drawn');
      return undefined;
    }
    if (!('IntersectionObserver' in window)) return undefined;

    root.classList.add('is-motion-ready');
    const timers = new Set();
    const settle = (el) => {
      const id = window.setTimeout(() => {
        el.removeAttribute('data-reveal');
        el.classList.remove('is-revealed');
        el.style.removeProperty('--reveal-delay');
        timers.delete(id);
      }, REVEAL_CLEANUP_MS);
      timers.add(id);
    };

    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-revealed');
          revealObserver.unobserve(entry.target);
          settle(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' },
    );
    targets.forEach((el) => revealObserver.observe(el));

    let lineObserver;
    if (timeline) {
      lineObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            timeline.classList.add('is-drawn');
            lineObserver.unobserve(entry.target);
          });
        },
        { threshold: 0.35 },
      );
      lineObserver.observe(timeline);
    }

    return () => {
      revealObserver.disconnect();
      lineObserver?.disconnect();
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [rootRef]);
}

function useHeroParallax(visualRef) {
  useEffect(() => {
    const node = visualRef.current;
    if (!node) return undefined;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || reduce) return undefined;

    let frame = 0;
    let resetTimer = 0;
    const setVars = (px, py) => {
      node.style.setProperty('--px', px.toFixed(3));
      node.style.setProperty('--py', py.toFixed(3));
    };
    const onMove = (event) => {
      const rect = node.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setVars(x, y));
    };
    const onLeave = () => {
      window.cancelAnimationFrame(frame);
      node.classList.add('is-settling');
      setVars(0, 0);
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => node.classList.remove('is-settling'), 700);
    };

    node.addEventListener('pointermove', onMove);
    node.addEventListener('pointerleave', onLeave);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(resetTimer);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerleave', onLeave);
    };
  }, [visualRef]);
}

export function LandingPage() {
  const { t } = useI18n();
  const rootRef = useRef(null);
  const visualRef = useRef(null);
  useLandingMotion(rootRef);
  useHeroParallax(visualRef);

  return (
    <div className="landing" ref={rootRef}>
      <a className="skip-link landing-skip" href="#landing-main">{t('Skip to overview')}</a>

      <header className="landing-nav">
        <div className="landing-wrap landing-nav__inner">
          <Link to="/" className="landing-brand" aria-label={t('CropVeda AI home')}>
            <LogoMark size={40} />
            <span className="brand-text">
              <span className="brand-name">CropVeda AI</span>
              <span className="brand-tag">{t('Field advisory')}</span>
            </span>
          </Link>

          <nav className="landing-nav__links" aria-label={t('Main navigation')}>
            <a href="#what-it-does">{t('What it does')}</a>
            <a href="#how-it-works">{t('How it works')}</a>
          </nav>

          <div className="landing-nav__actions">
            <LanguageToggle />
            <Link className="landing-signin" to="/login">{t('Sign in')}</Link>
            <Link className="landing-nav__join" to="/signup">{t('Create account')}</Link>
          </div>
        </div>
      </header>

      <main id="landing-main">
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-wrap landing-hero__grid">
            <div className="landing-hero__copy">
              <span className="landing-badge">
                <span className="landing-badge__dot" aria-hidden="true" />
                {t('Practical tools for the field')}
              </span>

              <h1 id="landing-title">
                {t('Better field decisions start')} <em>{t('below the surface.')}</em>
              </h1>

              <p className="landing-hero__lede">
                {t('Understand your soil, compare crops, plan nutrition and keep an eye on the conditions around your farm—all in one place.')}
              </p>

              <div className="landing-hero__actions">
                <Link className="landing-btn landing-btn--primary" to="/signup">
                  {t('Get started')}
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <a className="landing-btn landing-btn--outline" href="#what-it-does">
                  {t('See what you can do')}
                  <ArrowDown size={16} aria-hidden="true" />
                </a>
              </div>

              <p className="landing-hero__signin">
                {t('Already have an account?')}
                <Link to="/login">{t('Sign in')}</Link>
              </p>

              <div className="landing-hero__note">
                <span className="landing-hero__note-mark" aria-hidden="true">01</span>
                <p>{t('Start with the field you have. Build the picture one useful reading at a time.')}</p>
              </div>
            </div>

            <div className="landing-hero__visual" ref={visualRef}>
              <div className="landing-field-plate">
                <FieldStamp />

                <div className="landing-field-card">
                  <div className="landing-field-card__head">
                    <span className="landing-card-kicker">{t('Field, in context')}</span>
                    <span className="landing-card-index">{t('Field note · 01')}</span>
                  </div>

                  <div className="landing-field-card__scene">
                    <FieldScene />
                    <div className="landing-scene-pill">
                      <span className="landing-scene-pill__dot" aria-hidden="true" />
                      {t('Soil to season')}
                    </div>
                  </div>

                  <div className="landing-field-card__foot">
                    <div>
                      <strong>{t('One field. Clearer next steps.')}</strong>
                      <span>{t('From soil assessment to crop care')}</span>
                    </div>
                    <span className="landing-field-card__badge" aria-hidden="true">
                      <Sprout size={18} strokeWidth={1.9} />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-features" id="what-it-does" aria-labelledby="features-title">
          <div className="landing-wrap">
            <div className="landing-section-head" data-reveal>
              <span className="landing-eyebrow">{t('A field desk that connects the dots')}</span>
              <h2 id="features-title">{t('From the soil up, your work stays together.')}</h2>
              <p>
                {t('Move from a soil photo to the decisions around your crop, then keep the results close for next time.')}
              </p>
            </div>

            <div className="landing-bento">
              {FEATURES.map((feature, index) => {
                const Icon = feature.icon;
                return (
                  <article
                    className={`landing-feature${feature.wide ? ' landing-feature--wide' : ''}${
                      feature.tone === 'ochre' ? ' landing-feature--ochre' : ''
                    }${feature.id === 'history' ? ' landing-feature--history' : ''}`}
                    key={feature.id}
                    data-reveal
                    style={{ '--reveal-delay': `${(index % 3) * 70}ms` }}
                  >
                    <div className="landing-feature__top">
                      <span className="landing-feature__number">{feature.number}</span>
                      <span className="landing-feature__icon">
                        <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
                      </span>
                    </div>

                    <h3>{t(feature.title)}</h3>
                    <p>{t(feature.description)}</p>

                    {feature.chips ? (
                      <div
                        className="landing-feature__chips"
                        aria-label={t('Soil analysis includes photo classification, model explanation and soil health scoring')}
                      >
                        {feature.chips.map((chip) => (
                          <span key={chip}>{t(chip)}</span>
                        ))}
                      </div>
                    ) : null}

                    <Link
                      className="landing-feature__link"
                      to={feature.to}
                      aria-label={t('{action} — sign in or create an account', { action: t(feature.action) })}
                    >
                      {t(feature.action)}
                      <ArrowRight className="landing-feature__go" size={16} aria-hidden="true" />
                    </Link>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="landing-process" id="how-it-works" aria-labelledby="process-title">
          <div className="landing-wrap">
            <div className="landing-section-head" data-reveal>
              <span className="landing-eyebrow">{t('A simple place to begin')}</span>
              <h2 id="process-title">{t('Start with what you know about your field.')}</h2>
              <p>{t('CropVeda AI brings your photo, readings and practical guidance into a single saved workflow.')}</p>
            </div>

            <div className="landing-timeline" data-timeline>
              <span className="landing-timeline__line" aria-hidden="true" />
              <ol className="landing-steps">
                {STEPS.map((step, index) => (
                  <li
                    className="landing-step"
                    key={step.number}
                    data-reveal
                    style={{ '--reveal-delay': `${index * 90}ms` }}
                  >
                    <span className="landing-step__number" aria-hidden="true">{step.number}</span>
                    <h3>{t(step.title)}</h3>
                    <p>{t(step.copy)}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section className="landing-cta" aria-labelledby="landing-cta-title">
          <div className="landing-wrap">
            <div className="landing-cta__card" data-reveal>
              <HorizonArt className="landing-cta__horizon" />
              <div className="landing-cta__content">
                <span className="landing-cta__eyebrow">{t('Your field desk is ready when you are')}</span>
                <h2 id="landing-cta-title">{t('Make the next field decision with a little more context.')}</h2>
                <div className="landing-cta__actions">
                  <Link className="landing-btn landing-btn--sun" to="/signup">
                    {t('Create account')}
                    <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                  <Link className="landing-btn landing-btn--outline-light" to="/login">
                    {t('Sign in instead')}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-wrap landing-footer__inner">
          <div className="landing-footer__meta">
            <Link to="/" className="landing-footer__brand" aria-label={t('CropVeda AI home')}>
              <LogoMark size={28} />
              <span>CropVeda AI</span>
            </Link>
            <span className="landing-footer__dash" aria-hidden="true">—</span>
            <p>{t('Field insights, kept practical.')}</p>
          </div>
          <div className="landing-footer__links">
            <Link to="/privacy">{t('Privacy notice')}</Link>
            <Link to="/login">{t('Sign in')}</Link>
            <Link to="/signup">{t('Create account')}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
