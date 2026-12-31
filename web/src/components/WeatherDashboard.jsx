import {
  CalendarDays,
  Cloud,
  CloudLightning,
  CloudRain,
  Clock,
  Droplets,
  Eye,
  Gauge,
  Info,
  Leaf,
  MapPin,
  Moon,
  ShieldAlert,
  Snowflake,
  SprayCan,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  ThermometerSun,
  Umbrella,
  Wheat,
  Wind,
} from 'lucide-react';
import {
  conditionLabel,
  dateLabel,
  farmDateTime,
  farmTime,
  formatDecimal,
  formatHpa,
  formatKm,
  formatPercent,
  formatRainMm,
  formatTemp,
  formatTempC,
  formatWindKmh,
  hourLabel,
  isNum,
  moonPhaseLabel,
  relativeUpdated,
  severityMeta,
  uvLevel,
  weekdayShort,
} from '../lib/weather.js';
import { useI18n } from '../i18n/index.jsx';
import { HorizonArt } from './HorizonArt.jsx';
import { TempRainChart } from './WeatherChart.jsx';
import { WeatherIcon } from './WeatherIcon.jsx';
import { WeatherNote } from './WeatherNote.jsx';

const ADVISORY_ICONS = {
  rain: CloudRain,
  storm: CloudLightning,
  heat: ThermometerSun,
  cold: Snowflake,
  wind: Wind,
  spray: SprayCan,
  irrigation: Droplets,
  uv: Sun,
  disease: Leaf,
  harvest: Wheat,
  visibility: Eye,
};

function makePoints(hours) {
  return hours.map((hour, index) => ({
    key: hour.time || `${hour.date || 'hour'}-${index}`,
    label: hourLabel(hour.local),
    tempC: hour.temperatureC,
    rainMm: hour.precipitation?.qpfMm,
    rainProb: hour.precipitation?.probabilityPercent,
  }));
}

function signedTemp(value) {
  if (!isNum(value)) return '';
  const rounded = Math.round(value);
  if (rounded === 0) return '0°';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}°`;
}

export function WeatherDashboard({ data }) {
  const { t } = useI18n();
  const weather = data.weather;
  const location = data.location;
  const timeZone = weather.location?.timezone || location.timezone || 'Asia/Kolkata';
  const locationName = weather.location?.name || location.name;

  return (
    <div className="stack-24 wx-dashboard">
      <div className="wx-top">
        <WeatherHero weather={weather} locationName={locationName} timeZone={timeZone} />
        <TodayCard weather={weather} timeZone={timeZone} />
      </div>

      <OfficialAlerts weather={weather} timeZone={timeZone} />
      <Advisories advisories={weather.advisories || []} />
      <WeatherNote locationName={locationName} weatherKey={`${locationName}|${weather.fetchedAt}`} />
      <HourlyCard weather={weather} />
      <TenDayCard days={weather.daily || []} />
      <HistoryCard weather={weather} timeZone={timeZone} />
      <DailyLogCard rows={weather.dailyLog || []} timeZone={timeZone} />
      <DetailsCard weather={weather} />

      <p className="wx-foot tiny muted">
        <Info size={14} aria-hidden="true" />
        <span>
          {t('Weather data from Google Weather API; place search from Open-Meteo. Farm advisories are rule-based guidance from the forecast, not official warnings. Always follow local authority alerts and check your field before acting.')}
        </span>
      </p>
    </div>
  );
}

function WeatherHero({ weather, locationName, timeZone }) {
  const { t } = useI18n();
  const current = weather.current || {};
  const today = weather.today || null;
  const wind = current.wind || {};
  const hasTemp = isNum(current.temperatureC);
  const feels = isNum(current.feelsLikeC)
    ? t('Feels like {temp}', { temp: formatTempC(current.feelsLikeC) })
    : '';
  const highLow = today && isNum(today.maxTempC) && isNum(today.minTempC)
    ? t('High {high} · Low {low}', { high: formatTemp(today.maxTempC), low: formatTemp(today.minTempC) })
    : '';
  const subline = [feels, highLow].filter(Boolean).join(' · ');
  const observed = current.observedAt
    ? t('Observed {time}', { time: farmTime(current.observedAt, timeZone) })
    : t('Updated {when}', { when: relativeUpdated(weather.fetchedAt) });
  const windText = isNum(wind.speedKmh)
    ? t('Wind {speed}{dir}', { speed: formatWindKmh(wind.speedKmh), dir: wind.short ? ` ${wind.short}` : '' })
    : t('Wind —');
  const chips = [
    {
      key: 'rain',
      icon: Droplets,
      text: t('Rain chance {pct}', { pct: formatPercent(current.precipitation?.probabilityPercent) }),
    },
    { key: 'wind', icon: Wind, text: windText },
    { key: 'humidity', icon: Thermometer, text: t('Humidity {pct}', { pct: formatPercent(current.humidity) }) },
  ];

  return (
    <section className="wx-hero" aria-labelledby="wx-hero-title">
      <HorizonArt className="wx-hero__art" />
      <div className="wx-hero__body">
        <div className="wx-hero__top">
          <span className="eyebrow eyebrow--light wx-hero__place">
            <MapPin size={13} aria-hidden="true" />
            <span>{locationName}</span>
          </span>
          <span
            className="wx-hero__when"
            title={weather.cached
              ? t('Served from the short server cache')
              : t('Fresh from Google Weather')}
          >
            {observed}
          </span>
        </div>

        <div className="wx-hero__main">
          <div
            className="wx-hero__temp"
            aria-label={hasTemp
              ? t('{temp} degrees Celsius', { temp: Math.round(current.temperatureC) })
              : t('Temperature unavailable')}
          >
            {hasTemp ? Math.round(current.temperatureC) : '—'}
            {hasTemp ? <span className="wx-hero__unit" aria-hidden="true">°C</span> : null}
          </div>
          <div className="wx-hero__now">
            <span className="wx-hero__icon" aria-hidden="true">
              <WeatherIcon condition={current.condition} isDaytime={current.isDaytime} size={38} strokeWidth={1.55} />
            </span>
            <div>
              <h2 id="wx-hero-title" className="wx-hero__cond">
                {conditionLabel(current.condition, 'Current conditions')}
              </h2>
              {subline ? <p className="wx-hero__feels">{subline}</p> : null}
            </div>
          </div>
        </div>

        <div className="wx-hero__chips">
          {chips.map(({ key, icon: Icon, text }) => (
            <span className="wx-chip" key={key}>
              <Icon size={15} aria-hidden="true" />
              {text}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

function TodayCard({ weather, timeZone }) {
  const { t } = useI18n();
  const today = weather.today || null;
  const rain = weather.rainOutlook || { maxProbability: 0, totalMm: 0, rainHours: 0, firstRain: null };
  const wet = Boolean(rain.firstRain) || (rain.totalMm ?? 0) >= 0.5;
  const uv = today?.uvIndexMax;

  let rainLead;
  let rainDetail;
  if (rain.firstRain) {
    rainLead = t('Rain may begin around {time}', { time: hourLabel(rain.firstRain.local) });
    rainDetail = t('{pct} chance at the first sign, with about {rain} expected over the next 24 hours.', {
      pct: formatPercent(rain.firstRain.probabilityPercent),
      rain: formatRainMm(rain.totalMm),
    });
  } else if ((rain.maxProbability ?? 0) >= 25) {
    rainLead = t('Rain chance peaks at {pct}', { pct: formatPercent(rain.maxProbability) });
    rainDetail = t('Up to {pct} chance, with about {rain} possible over the next 24 hours.', {
      pct: formatPercent(rain.maxProbability),
      rain: formatRainMm(rain.totalMm),
    });
  } else {
    rainLead = t('No meaningful rain expected');
    rainDetail = t('Rain chance stays low, so plan spraying and field work with wind and heat in mind.');
  }

  return (
    <section className="card wx-today" aria-labelledby="wx-today-title">
      <div className="wx-today__top">
        <div className="card__title-group">
          <span className="eyebrow">{t('Today')}</span>
          <h2 id="wx-today-title" className="card__title">
            {t('The day ahead')}
          </h2>
        </div>
        {today?.date ? (
          <span className="badge badge--neutral">
            {dateLabel(today.date, { weekday: 'short', day: 'numeric', month: 'short' })}
          </span>
        ) : null}
      </div>

      <div className="wx-sun">
        <div className="wx-sun__cell">
          <Sunrise size={20} aria-hidden="true" />
          <div>
            <span className="eyebrow">{t('Sunrise')}</span>
            <strong>{today?.sunrise ? farmTime(today.sunrise, timeZone) : '—'}</strong>
          </div>
        </div>
        <div className="wx-sun__cell">
          <Sunset size={20} aria-hidden="true" />
          <div>
            <span className="eyebrow">{t('Sunset')}</span>
            <strong>{today?.sunset ? farmTime(today.sunset, timeZone) : '—'}</strong>
          </div>
        </div>
      </div>

      <div className={`wx-rain-callout${wet ? ' is-wet' : ''}`}>
        <span className="eyebrow">{t('Rain · next 24 hours')}</span>
        <p className="wx-rain-callout__lead">{rainLead}</p>
        <p className="small muted">{rainDetail}</p>
        <dl className="wx-rain-facts">
          <div>
            <dt>{t('Peak chance')}</dt>
            <dd>{formatPercent(rain.maxProbability)}</dd>
          </div>
          <div>
            <dt>{t('Expected')}</dt>
            <dd>{formatRainMm(rain.totalMm)}</dd>
          </div>
          <div>
            <dt>{t('Wet hours')}</dt>
            <dd>{isNum(rain.rainHours) ? t('{count} of 24', { count: rain.rainHours }) : '—'}</dd>
          </div>
        </dl>
      </div>

      <dl className="wx-today__facts">
        <div className="wx-fact">
          <dt>
            <ThermometerSun size={15} aria-hidden="true" />
            {t('High / low')}
          </dt>
          <dd>
            {formatTemp(today?.maxTempC)} / {formatTemp(today?.minTempC)}
          </dd>
        </div>
        <div className="wx-fact">
          <dt>
            <Wind size={15} aria-hidden="true" />
            {t('Peak wind')}
          </dt>
          <dd>{formatWindKmh(today?.windSpeedMaxKmh)}</dd>
          {isNum(today?.windGustMaxKmh) ? (
            <dd className="wx-fact__sub tiny muted">
              {t('Gusts {speed}', { speed: formatWindKmh(today.windGustMaxKmh) })}
            </dd>
          ) : null}
        </div>
        <div className="wx-fact">
          <dt>
            <Sun size={15} aria-hidden="true" />
            {t('Max UV')}
          </dt>
          <dd>{formatDecimal(uv, 1)}</dd>
          <dd className="wx-fact__sub tiny muted">{isNum(uv) ? uvLevel(uv).label : t('Not recorded')}</dd>
        </div>
        <div className="wx-fact">
          <dt>
            <Moon size={15} aria-hidden="true" />
            {t('Moon phase')}
          </dt>
          <dd>{moonPhaseLabel(today?.moonPhase) || '—'}</dd>
        </div>
      </dl>
    </section>
  );
}

function OfficialAlerts({ weather, timeZone }) {
  const { t } = useI18n();
  const alerts = Array.isArray(weather.alerts) ? weather.alerts.slice(0, 4) : [];

  if (alerts.length) {
    return (
      <section className="stack-12 wx-alerts" aria-label={t('Official weather alerts')}>
        {alerts.map((alert, index) => {
          const metaParts = [];
          if (alert.area) metaParts.push(alert.area);
          if (alert.onset) metaParts.push(t('From {time}', { time: farmDateTime(alert.onset, timeZone) }));
          if (alert.expires) metaParts.push(t('Until {time}', { time: farmDateTime(alert.expires, timeZone) }));
          if (alert.sender) metaParts.push(alert.sender);
          return (
            <article key={alert.id || `alert-${index}`} className="wx-alert">
              <span className="wx-alert__icon" aria-hidden="true">
                <ShieldAlert size={21} />
              </span>
              <div className="wx-alert__body">
                <div className="row wx-alert__tags">
                  <span className="eyebrow eyebrow--accent">{t('Official alert')}</span>
                  {alert.severity ? <span className="badge badge--bad">{alert.severity}</span> : null}
                </div>
                <h2 className="wx-alert__title">{alert.title || t('Weather alert')}</h2>
                {metaParts.length ? <p className="tiny muted wx-alert__meta">{metaParts.join(' · ')}</p> : null}
                {alert.description ? <p className="wx-alert__text">{alert.description}</p> : null}
                {alert.instruction ? (
                  <p className="wx-alert__how">
                    <strong>{t('Official guidance:')}</strong> {alert.instruction}
                  </p>
                ) : null}
              </div>
            </article>
          );
        })}
      </section>
    );
  }

  if (weather.alertsStatus === 'unavailable') {
    return (
      <p className="wx-alert-note tiny muted">
        <Info size={14} aria-hidden="true" />
        {t('Official weather alerts could not be loaded right now. Check local warnings before heading to the field.')}
      </p>
    );
  }

  return null;
}

function Advisories({ advisories }) {
  const { locale, t } = useI18n();
  const warningCount = advisories.filter((item) => item.severity === 'warning').length;
  const cautionCount = advisories.filter((item) => item.severity === 'caution').length;
  const hi = locale === 'hi';

  return (
    <section className="wx-section" aria-labelledby="wx-advisories-title">
      <div className="wx-section__head">
        <div className="card__title-group">
          <span className="eyebrow">{t('What to do')}</span>
          <h2 id="wx-advisories-title" className="card__title">
            {t('Farm advisories')}
          </h2>
          <p className="card__sub">
            {t('Built from the forecast for spraying, irrigation, heat, wind, disease risk and harvest timing.')}
          </p>
        </div>
        <div className="wx-section__meta">
          {warningCount ? (
            <span className="badge badge--bad">
              {warningCount === 1
                ? t('{count} warning', { count: warningCount })
                : t('{count} warnings', { count: warningCount })}
            </span>
          ) : null}
          {cautionCount ? (
            <span className="badge badge--warn">
              {cautionCount === 1
                ? t('{count} caution', { count: cautionCount })
                : t('{count} cautions', { count: cautionCount })}
            </span>
          ) : null}
          {!warningCount && !cautionCount ? (
            <span className="badge badge--good">{t('No warnings')}</span>
          ) : null}
        </div>
      </div>

      {advisories.length ? (
        <div className="wx-adv-grid">
          {advisories.map((item) => {
            const Icon = ADVISORY_ICONS[item.category] || Info;
            const severity = severityMeta(item.severity);
            const title = hi ? item.titleHi || item.title : item.title;
            const detail = hi ? item.detailHi || item.detail : item.detail;
            const action = hi ? item.actionHi || item.action : item.action;
            const windowText = hi ? item.windowHi || item.window : item.window;
            return (
              <article key={item.id} className={`wx-adv wx-adv--${item.severity}`}>
                <div className="wx-adv__top">
                  <span className="wx-adv__icon" aria-hidden="true">
                    <Icon size={19} />
                  </span>
                  <span className={`badge badge--${severity.tone}`}>{severity.label}</span>
                  {windowText ? (
                    <span className="wx-adv__window tiny muted">
                      <Clock size={12} aria-hidden="true" />
                      {windowText}
                    </span>
                  ) : null}
                </div>
                <h3 className="wx-adv__title">{title}</h3>
                <p className="wx-adv__detail">{detail}</p>
                <p className="wx-adv__action">
                  <span className="eyebrow">{t('Do this')}</span>
                  {action}
                </p>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card wx-inline-empty">
          <strong>{t('No weather stress is flagged for the next 24 hours.')}</strong>
          <p className="small muted">
            {t('Keep to your normal field schedule and check the forecast again before spraying or irrigating.')}
          </p>
        </div>
      )}
    </section>
  );
}

function HourlyCard({ weather }) {
  const { t } = useI18n();
  const hours = Array.isArray(weather.hourly) ? weather.hourly.slice(0, 24) : [];
  const points = makePoints(hours);
  const temps = hours.map((hour) => hour.temperatureC).filter(isNum);

  let summary = t('Hourly forecast for the next 24 hours.');
  if (temps.length) {
    const minTemp = Math.min(...temps);
    const maxTemp = Math.max(...temps);
    const peak = hours.reduce((best, hour) => {
      const probability = hour.precipitation?.probabilityPercent ?? 0;
      if (!best || probability > best.probability) return { probability, hour };
      return best;
    }, null);
    const rainPart = peak && peak.probability >= 25
      ? t('rain chance peaks at {pct} around {time}', {
        pct: formatPercent(peak.probability),
        time: hourLabel(peak.hour.local),
      })
      : t('no meaningful rain expected');
    summary = t('Temperatures stay between {min} and {max}; {rain}.', {
      min: formatTemp(minTemp),
      max: formatTemp(maxTemp),
      rain: rainPart,
    });
  }

  return (
    <section className="card wx-hours-card" aria-labelledby="wx-hours-title">
      <div className="card__head">
        <div className="card__title-group">
          <span className="eyebrow">{t('Hour by hour')}</span>
          <h2 id="wx-hours-title" className="card__title">
            {t('Next 24 hours')}
          </h2>
          <p className="card__sub">{summary}</p>
        </div>
        {hours.length ? (
          <div className="wx-legend" aria-hidden="true">
            <span className="wx-legend__item">
              <span className="wx-legend__line" />
              {t('Temperature')}
            </span>
            <span className="wx-legend__item">
              <span className="wx-legend__bar" />
              {t('Rain (mm)')}
            </span>
          </div>
        ) : null}
      </div>

      {hours.length ? (
        <>
          <div className="wx-chart-wrap">
            <TempRainChart
              points={points}
              tone="forecast"
              ariaLabel={t('Hourly temperature and rain forecast for the next 24 hours')}
            />
          </div>
          <div
            className="wx-hours-scroll"
            tabIndex={0}
            role="region"
            aria-label={t('Hourly forecast tiles, scroll horizontally')}
          >
            <ol className="wx-hours-strip">
              {hours.map((hour, index) => {
                const probability = hour.precipitation?.probabilityPercent;
                const mm = hour.precipitation?.qpfMm ?? 0;
                const conditionText = conditionLabel(hour.condition, 'Forecast');
                const tip = t('{time}: {condition}, {temp}{prob}{rain}', {
                  time: hourLabel(hour.local),
                  condition: conditionText,
                  temp: formatTempC(hour.temperatureC),
                  prob: isNum(probability)
                    ? t(', {pct} rain chance', { pct: formatPercent(probability) })
                    : '',
                  rain: mm > 0 ? t(', {mm} rain', { mm: formatRainMm(mm) }) : '',
                });
                return (
                  <li
                    key={hour.time || `hour-${index}`}
                    className={`wx-hour${index === 0 ? ' wx-hour--first' : ''}`}
                    title={tip}
                  >
                    <span className="wx-hour__time mono tiny">{hourLabel(hour.local)}</span>
                    <WeatherIcon condition={hour.condition} isDaytime={hour.isDaytime} size={22} />
                    <span className="wx-hour__temp">{formatTemp(hour.temperatureC)}</span>
                    <span className={`wx-hour__prob tiny${(probability ?? 0) >= 40 ? ' is-wet' : ''}`}>
                      <Droplets size={12} aria-hidden="true" />
                      {formatPercent(probability)}
                    </span>
                    <span className="wx-hour__mm tiny muted mono">{mm > 0 ? formatRainMm(mm) : '\u00a0'}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </>
      ) : (
        <div className="wx-inline-empty">
          <strong>{t('Hourly forecast is not available right now.')}</strong>
          <p className="small muted">{t('Look at the 10-day outlook below for the daily picture.')}</p>
        </div>
      )}
    </section>
  );
}

function TenDayCard({ days }) {
  const { t } = useI18n();
  const rows = Array.isArray(days) ? days.slice(0, 10) : [];
  const allTemps = rows.flatMap((day) => [day.minTempC, day.maxTempC]).filter(isNum);
  const minAll = allTemps.length ? Math.min(...allTemps) : 0;
  const maxAll = allTemps.length ? Math.max(...allTemps) : 1;
  const span = Math.max(maxAll - minAll, 1);

  return (
    <section className="card wx-days-card" aria-labelledby="wx-days-title">
      <div className="card__head">
        <div className="card__title-group">
          <span className="eyebrow">{t('Looking ahead')}</span>
          <h2 id="wx-days-title" className="card__title">
            {t('10-day outlook')}
          </h2>
          <p className="card__sub">
            {t('Plan spraying, irrigation and harvest around the wetter, hotter and windier days.')}
          </p>
        </div>
        {rows.length ? (
          <span className="badge badge--neutral">{t('{count} days', { count: rows.length })}</span>
        ) : null}
      </div>

      {rows.length ? (
        <>
          <ol className="wx-days">
            {rows.map((day, index) => {
              const condition = day.day?.condition || day.night?.condition || null;
              const conditionText = conditionLabel(condition, 'Forecast');
              const dayLabel = index === 0 ? t('Today') : index === 1 ? t('Tomorrow') : weekdayShort(day.date);
              const hasRange = isNum(day.minTempC) && isNum(day.maxTempC);
              const left = hasRange ? Math.max(0, Math.min(92, ((day.minTempC - minAll) / span) * 100)) : 0;
              const rawWidth = hasRange ? ((day.maxTempC - day.minTempC) / span) * 100 : 0;
              const width = hasRange ? Math.max(8, Math.min(100 - left, rawWidth)) : 0;
              const probability = day.precipProbability;
              const mm = day.precipMm;
              const metaParts = [];
              if (isNum(day.uvIndexMax)) {
                metaParts.push(t('UV {value}', { value: formatDecimal(day.uvIndexMax, 0) }));
              }
              if (isNum(day.windSpeedMaxKmh)) {
                metaParts.push(t('Wind {speed} km/h', { speed: Math.round(day.windSpeedMaxKmh) }));
              }
              return (
                <li key={day.date} className={`wx-day${index === 0 ? ' wx-day--today' : ''}`}>
                  <div className="wx-day__date">
                    <strong>{dayLabel}</strong>
                    <span className="tiny muted mono">{dateLabel(day.date, { day: 'numeric', month: 'short' })}</span>
                  </div>
                  <div className="wx-day__cond">
                    <span className="wx-day__icon" aria-hidden="true">
                      <WeatherIcon condition={condition} isDaytime size={21} />
                    </span>
                    <div className="wx-day__cond-text">
                      <span className="wx-day__cond-label">{conditionText}</span>
                      {metaParts.length ? (
                        <span className="wx-day__meta tiny muted">{metaParts.join(' · ')}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className={`wx-day__rain${(probability ?? 0) >= 50 ? ' is-wet' : ''}`}>
                    <span className="wx-day__prob">
                      <Droplets size={13} aria-hidden="true" />
                      {formatPercent(probability)}
                    </span>
                    <span className="wx-day__mm tiny muted mono">{mm > 0 ? formatRainMm(mm) : '\u00a0'}</span>
                  </div>
                  <div className="wx-day__range" aria-hidden="true">
                    <span className="wx-day__range-track">
                      {hasRange ? (
                        <span
                          className="wx-day__range-fill"
                          style={{ left: `${left}%`, width: `${width}%` }}
                        />
                      ) : null}
                    </span>
                  </div>
                  <div className="wx-day__temps">
                    <span className="wx-day__hi">{formatTemp(day.maxTempC)}</span>
                    <span className="wx-day__lo muted">{formatTemp(day.minTempC)}</span>
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="wx-days__foot tiny muted">
            {t('Highs and lows are daily forecasts. The bar shows each day’s range against the full outlook.')}
          </p>
        </>
      ) : (
        <div className="wx-inline-empty">
          <strong>{t('Daily forecast is not available right now.')}</strong>
          <p className="small muted">{t('Current conditions and history are still shown above.')}</p>
        </div>
      )}
    </section>
  );
}

function HistoryCard({ weather, timeZone }) {
  const { t } = useI18n();
  const hours = Array.isArray(weather.hourlyHistory) ? weather.hourlyHistory : [];
  const summary = weather.historySummary || {};
  const hasHours = hours.length > 0;

  const gustSub = isNum(summary.maxGustKmh)
    ? t('Gusts up to {speed}', { speed: formatWindKmh(summary.maxGustKmh) })
    : t('No gust reading');
  const uvLabel = isNum(summary.maxUvIndex) ? uvLevel(summary.maxUvIndex).label : t('Not recorded');
  const period = summary.periodStart || summary.periodEnd
    ? `${summary.periodStart ? farmTime(summary.periodStart, timeZone) : '—'} – ${summary.periodEnd ? farmTime(summary.periodEnd, timeZone) : '—'}`
    : '—';
  const rainHours = summary.rainHours ?? 0;

  return (
    <section className="card wx-hist-card" aria-labelledby="wx-hist-title">
      <div className="card__head">
        <div className="card__title-group">
          <span className="eyebrow">{t('Past 24 hours')}</span>
          <h2 id="wx-hist-title" className="card__title">
            {t('Weather history')}
          </h2>
          <p className="card__sub">
            {t('Hourly readings recorded at your farm location, oldest to newest.')}
          </p>
        </div>
        {hasHours ? (
          <span className="badge badge--neutral">
            {t('{count} hourly readings', { count: summary.hours || hours.length })}
          </span>
        ) : null}
      </div>

      {hasHours ? (
        <div className="wx-hist-layout">
          <div className="wx-hist-chart">
            <TempRainChart
              points={makePoints(hours)}
              tone="history"
              ariaLabel={t('Temperature and rain over the last 24 hours')}
            />
          </div>
          <dl className="wx-hist-stats">
            <div>
              <dt className="eyebrow">{t('Temperature')}</dt>
              <dd>
                {formatTemp(summary.minTempC)} – {formatTemp(summary.maxTempC)}
              </dd>
              <span className="tiny muted">{t('Avg {temp}', { temp: formatTempC(summary.avgTempC) })}</span>
            </div>
            <div>
              <dt className="eyebrow">{t('Rain total')}</dt>
              <dd>{formatRainMm(summary.totalRainMm)}</dd>
              <span className="tiny muted">
                {rainHours === 1
                  ? t('Across {count} wet hour', { count: rainHours })
                  : t('Across {count} wet hours', { count: rainHours })}
              </span>
            </div>
            <div>
              <dt className="eyebrow">{t('Humidity')}</dt>
              <dd>{formatPercent(summary.avgHumidity)}</dd>
              <span className="tiny muted">
                {t('Peak rain chance {pct}', { pct: formatPercent(summary.maxPrecipProbability) })}
              </span>
            </div>
            <div>
              <dt className="eyebrow">{t('Peak wind')}</dt>
              <dd>{formatWindKmh(summary.maxWindKmh)}</dd>
              <span className="tiny muted">{gustSub}</span>
            </div>
            <div>
              <dt className="eyebrow">{t('Highest UV')}</dt>
              <dd>{formatDecimal(summary.maxUvIndex, 1)}</dd>
              <span className="tiny muted">{uvLabel}</span>
            </div>
            <div>
              <dt className="eyebrow">{t('Period')}</dt>
              <dd className="wx-hist-stats__period">{period}</dd>
              <span className="tiny muted">{t('Local farm time')}</span>
            </div>
          </dl>
        </div>
      ) : (
        <div className="wx-inline-empty">
          <strong>{t('Hourly history is not available for this location right now.')}</strong>
          <p className="small muted">
            {t('Your saved daily log below still records each day you check the forecast.')}
          </p>
        </div>
      )}
    </section>
  );
}

function DailyLogCard({ rows, timeZone }) {
  const { t } = useI18n();
  return (
    <section className="card wx-log-card" aria-labelledby="wx-log-title">
      <div className="card__head">
        <div className="card__title-group">
          <span className="eyebrow">{t('Saved history')}</span>
          <h2 id="wx-log-title" className="card__title">
            {t('Daily weather log')}
          </h2>
          <p className="card__sub">
            {t('One line is saved for each day you open this page, keeping the last 14 days for this location.')}
          </p>
        </div>
        <span className="badge badge--neutral">
          {rows.length === 1
            ? t('{count} day saved', { count: rows.length })
            : t('{count} days saved', { count: rows.length })}
        </span>
      </div>

      {rows.length ? (
        <>
          <div
            className="wx-log-wrap"
            tabIndex={0}
            role="region"
            aria-label={t('Daily weather log, scroll horizontally')}
          >
            <table className="wx-log">
              <thead>
                <tr>
                  <th scope="col">{t('Date')}</th>
                  <th scope="col">{t('Conditions')}</th>
                  <th scope="col">{t('Min / max')}</th>
                  <th scope="col">{t('Rain')}</th>
                  <th scope="col">{t('Wind · UV')}</th>
                  <th scope="col">{t('Humidity')}</th>
                  <th scope="col">{t('Sunrise / sunset')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const sunText = row.sunrise || row.sunset
                    ? `${row.sunrise ? farmTime(row.sunrise, timeZone) : '—'} / ${row.sunset ? farmTime(row.sunset, timeZone) : '—'}`
                    : '—';
                  return (
                    <tr key={row.date}>
                      <td>
                        <span className="wx-log__date">
                          {dateLabel(row.date, { weekday: 'short', day: 'numeric', month: 'short' })}
                        </span>
                        {index === 0 ? <span className="wx-log__latest">{t('Latest')}</span> : null}
                      </td>
                      <td>
                        <span className="wx-log__cond">
                          <WeatherIcon condition={row.condition} isDaytime size={17} />
                          <span>{row.condition?.text ? conditionLabel(row.condition) : '—'}</span>
                        </span>
                      </td>
                      <td className="mono wx-log__nowrap">
                        {formatTemp(row.minTempC)} / {formatTemp(row.maxTempC)}
                      </td>
                      <td>
                        <span className="mono wx-log__nowrap">{formatRainMm(row.precipitationMm)}</span>
                        {isNum(row.maxPrecipProbability) ? (
                          <span className="wx-log__sub tiny muted">
                            {t('{pct} chance', { pct: formatPercent(row.maxPrecipProbability) })}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <span className="mono wx-log__nowrap">{formatWindKmh(row.maxWindKmh)}</span>
                        {isNum(row.maxUv) ? (
                          <span className="wx-log__sub tiny muted">
                            {t('UV {value}', { value: formatDecimal(row.maxUv, 0) })}
                          </span>
                        ) : null}
                      </td>
                      <td className="mono wx-log__nowrap">{formatPercent(row.avgHumidity)}</td>
                      <td className="mono wx-log__nowrap wx-log__sun">{sunText}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="wx-log__foot tiny muted">
            {t('Today’s row updates whenever the weather refreshes. History is stored per location, so changing your farm location shows that place’s own log; days without a visit are not backfilled.')}
          </p>
        </>
      ) : (
        <div className="wx-inline-empty">
          <strong>{t('No daily rows saved yet.')}</strong>
          <p className="small muted">
            {t('Today’s row is saved the next time the weather loads successfully.')}
          </p>
        </div>
      )}
    </section>
  );
}

function DetailsCard({ weather }) {
  const { t } = useI18n();
  const current = weather.current || {};
  const today = weather.today || null;
  const wind = current.wind || {};
  const past = current.past24h || {};

  const windValue = isNum(wind.speedKmh)
    ? `${formatWindKmh(wind.speedKmh)}${wind.short ? ` ${wind.short}` : ''}`
    : '—';
  const windSubParts = [];
  if (isNum(wind.gustKmh)) windSubParts.push(t('Gusts {speed}', { speed: formatWindKmh(wind.gustKmh) }));
  if (isNum(wind.degrees)) {
    windSubParts.push(
      `${Math.round(wind.degrees)}°${wind.directionText ? ` ${t(wind.directionText)}` : ''}`,
    );
  }
  const windSub = windSubParts.join(' · ') || t('Calm');

  let feelsSub = t('Not recorded');
  if (isNum(current.heatIndexC) && (current.feelsLikeC ?? current.heatIndexC) >= 27) {
    feelsSub = t('Heat index {temp}', { temp: formatTempC(current.heatIndexC) });
  } else if (isNum(current.windChillC) && (current.feelsLikeC ?? current.windChillC) <= 15) {
    feelsSub = t('Wind chill {temp}', { temp: formatTempC(current.windChillC) });
  } else if (isNum(current.dewPointC)) {
    feelsSub = t('Dew point {temp}', { temp: formatTempC(current.dewPointC) });
  }

  const uvNow = current.uvIndex;
  const uvSubParts = [];
  if (isNum(uvNow)) uvSubParts.push(uvLevel(uvNow).label);
  if (isNum(today?.uvIndexMax)) {
    uvSubParts.push(t('peaks at {value} today', { value: formatDecimal(today.uvIndexMax, 0) }));
  }
  const uvSub = uvSubParts.join(' · ') || t('Not recorded');

  const thunderValue = isNum(current.thunderstormProbability)
    ? current.thunderstormProbability
    : today?.thunderstormProbability;
  const thunderSub = isNum(today?.thunderstormProbability)
    ? t('Today peaks at {pct}', { pct: formatPercent(today.thunderstormProbability) })
    : t('Over the next 24 hours');

  const pastRange = isNum(past.minTempC) && isNum(past.maxTempC)
    ? `${formatTemp(past.minTempC)} – ${formatTemp(past.maxTempC)}`
    : '—';
  const pastSubParts = [];
  if (isNum(past.rainMm)) pastSubParts.push(t('Rain {mm}', { mm: formatRainMm(past.rainMm) }));
  if (isNum(past.tempChangeC)) pastSubParts.push(t('Changed {temp}', { temp: signedTemp(past.tempChangeC) }));
  if (isNum(past.snowMm) && past.snowMm > 0) pastSubParts.push(t('Snow {mm}', { mm: formatRainMm(past.snowMm) }));
  const pastSub = pastSubParts.join(' · ') || t('No past 24 h readings');

  const tiles = [
    {
      key: 'feels',
      icon: Thermometer,
      label: t('Feels like'),
      value: formatTempC(current.feelsLikeC),
      sub: feelsSub,
    },
    {
      key: 'humidity',
      icon: Droplets,
      label: t('Humidity'),
      value: formatPercent(current.humidity),
      sub: t('Dew point {temp}', { temp: formatTempC(current.dewPointC) }),
    },
    {
      key: 'wind',
      icon: Wind,
      label: t('Wind'),
      value: windValue,
      sub: windSub,
    },
    {
      key: 'rain-now',
      icon: Umbrella,
      label: t('Rain chance now'),
      value: formatPercent(current.precipitation?.probabilityPercent),
      sub: t('Past 24 h: {mm}', { mm: formatRainMm(past.rainMm) }),
    },
    {
      key: 'uv',
      icon: Sun,
      label: t('UV index'),
      value: formatDecimal(uvNow, 1),
      sub: uvSub,
    },
    {
      key: 'pressure',
      icon: Gauge,
      label: t('Pressure'),
      value: formatHpa(current.pressureMb),
      sub: t('Mean sea level'),
    },
    {
      key: 'visibility',
      icon: Eye,
      label: t('Visibility'),
      value: formatKm(current.visibilityKm),
      sub: t('Horizontal visibility'),
    },
    {
      key: 'cloud',
      icon: Cloud,
      label: t('Cloud cover'),
      value: formatPercent(current.cloudCover),
      sub: t('Share of sky covered'),
    },
    {
      key: 'storm',
      icon: CloudLightning,
      label: t('Thunderstorm chance'),
      value: formatPercent(thunderValue),
      sub: thunderSub,
    },
    {
      key: 'past',
      icon: CalendarDays,
      label: t('Past 24 hours'),
      value: pastRange,
      sub: pastSub,
    },
  ];

  return (
    <section className="card wx-details-card" aria-labelledby="wx-details-title">
      <div className="card__head">
        <div className="card__title-group">
          <span className="eyebrow">{t('Full conditions')}</span>
          <h2 id="wx-details-title" className="card__title">
            {t('Current conditions in detail')}
          </h2>
          <p className="card__sub">
            {t('Everything reported for your location right now, plus the last 24 hours.')}
          </p>
        </div>
        <span className="badge badge--neutral">{t('Metric units')}</span>
      </div>

      <dl className="wx-detail-grid">
        {tiles.map(({ key, icon: Icon, label, value, sub }) => (
          <div key={key} className="wx-detail">
            <dt>
              <span className="wx-detail__icon" aria-hidden="true">
                <Icon size={15} />
              </span>
              {label}
            </dt>
            <dd className="wx-detail__value">{value}</dd>
            <dd className="wx-detail__sub tiny muted">{sub}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
