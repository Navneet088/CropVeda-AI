import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Haze,
  Moon,
  Sun,
  Wind,
} from 'lucide-react';

// Pick an icon only from Google's condition type/text; no remote icon images,
// so the strict CSP (img-src 'self') stays untouched.
export function weatherIconFor(condition, isDaytime = true) {
  const type = String(condition?.type || '').toUpperCase();
  const text = String(condition?.text || '').toLowerCase();
  const haystack = `${type} ${text}`;

  if (/THUNDER|STORM/.test(haystack)) return CloudLightning;
  if (/SNOW|SLEET|FLURR|ICE_PELLET|HAIL|FREEZING/.test(haystack)) return CloudSnow;
  if (/DRIZZLE/.test(haystack)) return CloudDrizzle;
  if (/RAIN|SHOWER|PRECIP/.test(haystack) || /\brain\b/.test(text)) return CloudRain;
  if (/FOG|MIST/.test(haystack)) return CloudFog;
  if (/HAZE|SMOKE|DUST|SAND/.test(haystack)) return Haze;
  if (/WIND|GALE|SQUALL/.test(haystack)) return Wind;
  if (type === 'CLEAR' || type === 'MOSTLY_CLEAR' || text === 'clear' || text === 'sunny') {
    return isDaytime ? Sun : Moon;
  }
  if (/PARTLY/.test(haystack)) return isDaytime ? CloudSun : CloudMoon;
  if (/CLOUD|OVERCAST/.test(haystack)) return Cloud;
  return isDaytime ? CloudSun : CloudMoon;
}

export function WeatherIcon({ condition, isDaytime = true, size = 24, strokeWidth = 1.8, className }) {
  const Icon = weatherIconFor(condition, isDaytime);
  return <Icon size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
}
