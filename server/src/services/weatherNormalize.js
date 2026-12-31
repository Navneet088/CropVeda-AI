// Pure shaping helpers for Google Weather API v1 responses together with the
// deterministic farmer advisory rules. No network, database or config access.

const CARDINAL_SHORT = {
  NORTH: 'N',
  NORTH_NORTHEAST: 'NNE',
  NORTHEAST: 'NE',
  EAST_NORTHEAST: 'ENE',
  EAST: 'E',
  EAST_SOUTHEAST: 'ESE',
  SOUTHEAST: 'SE',
  SOUTH_SOUTHEAST: 'SSE',
  SOUTH: 'S',
  SOUTH_SOUTHWEST: 'SSW',
  SOUTHWEST: 'SW',
  WEST_SOUTHWEST: 'WSW',
  WEST: 'W',
  WEST_NORTHWEST: 'WNW',
  NORTHWEST: 'NW',
  NORTH_NORTHWEST: 'NNW',
};

export function num(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function round(value, digits = 1) {
  const parsed = num(value);
  if (parsed === null) return null;
  const factor = 10 ** digits;
  return Math.round(parsed * factor) / factor;
}

function numericList(values) {
  return values.map(num).filter((value) => value !== null);
}

function sumOf(values) {
  return values.reduce((total, value) => total + (num(value) ?? 0), 0);
}

function maxOrNull(values) {
  const list = numericList(values);
  return list.length ? Math.max(...list) : null;
}

function minOrNull(values) {
  const list = numericList(values);
  return list.length ? Math.min(...list) : null;
}

function avgOrNull(values) {
  const list = numericList(values);
  return list.length ? list.reduce((total, value) => total + value, 0) / list.length : null;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function localDate(parts) {
  if (!parts) return null;
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

function parseUtcOffset(value) {
  if (typeof value !== 'string') return null;
  const match = /^(-?\d+)s$/.exec(value);
  return match ? Number(match[1]) : null;
}

export function conditionFrom(raw) {
  const text = typeof raw?.description?.text === 'string' ? raw.description.text.trim() : '';
  return {
    type: typeof raw?.type === 'string' && raw.type ? raw.type : 'UNKNOWN',
    text: text || 'Condition unavailable',
  };
}

function windFrom(raw) {
  const cardinal = typeof raw?.direction?.cardinal === 'string' && raw.direction.cardinal
    ? raw.direction.cardinal
    : null;
  const directionText = cardinal
    ? cardinal.toLowerCase().split('_').map((part, index) => (
      index === 0 ? part.charAt(0).toUpperCase() + part.slice(1) : part
    )).join('-')
    : null;
  return {
    speedKmh: num(raw?.speed?.value),
    gustKmh: num(raw?.gust?.value),
    degrees: num(raw?.direction?.degrees),
    cardinal,
    short: cardinal ? CARDINAL_SHORT[cardinal] || cardinal.slice(0, 3) : null,
    directionText,
  };
}

function precipitationFrom(raw) {
  return {
    probabilityPercent: num(raw?.probability?.percent),
    type: typeof raw?.probability?.type === 'string' ? raw.probability.type : null,
    qpfMm: num(raw?.qpf?.quantity),
    snowQpfMm: num(raw?.snowQpf?.quantity),
  };
}

function visibilityFrom(raw) {
  return num(raw?.distance ?? raw?.value);
}

function localPartsFrom(raw) {
  const source = raw?.displayDateTime;
  if (!source) return null;
  const year = num(source.year);
  const month = num(source.month);
  const day = num(source.day);
  const hours = num(source.hours);
  const minutes = num(source.minutes) ?? 0;
  if (year === null || month === null || day === null || hours === null) return null;
  return {
    year,
    month,
    day,
    hours,
    minutes,
    utcOffsetSeconds: parseUtcOffset(source.utcOffset),
  };
}

export function normalizeCurrent(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const history = source.currentConditionsHistory || {};
  return {
    observedAt: typeof source.currentTime === 'string' ? source.currentTime : null,
    isDaytime: Boolean(source.isDaytime),
    timeZone: typeof source.timeZone?.id === 'string' ? source.timeZone.id : null,
    condition: conditionFrom(source.weatherCondition),
    temperatureC: num(source.temperature?.degrees),
    feelsLikeC: num(source.feelsLikeTemperature?.degrees),
    dewPointC: num(source.dewPoint?.degrees),
    heatIndexC: num(source.heatIndex?.degrees),
    windChillC: num(source.windChill?.degrees),
    humidity: num(source.relativeHumidity),
    uvIndex: num(source.uvIndex),
    cloudCover: num(source.cloudCover),
    thunderstormProbability: num(source.thunderstormProbability),
    pressureMb: num(source.airPressure?.meanSeaLevelMillibars),
    visibilityKm: visibilityFrom(source.visibility),
    wind: windFrom(source.wind),
    precipitation: precipitationFrom(source.precipitation),
    past24h: {
      minTempC: num(history.minTemperature?.degrees),
      maxTempC: num(history.maxTemperature?.degrees),
      tempChangeC: num(history.temperatureChange?.degrees),
      rainMm: num(history.qpf?.quantity),
      snowMm: num(history.snowQpf?.quantity),
    },
  };
}

export function normalizeHourEntry(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const local = localPartsFrom(source);
  return {
    time: typeof source.interval?.startTime === 'string' ? source.interval.startTime : null,
    endTime: typeof source.interval?.endTime === 'string' ? source.interval.endTime : null,
    local,
    date: localDate(local),
    isDaytime: Boolean(source.isDaytime),
    condition: conditionFrom(source.weatherCondition),
    temperatureC: num(source.temperature?.degrees),
    feelsLikeC: num(source.feelsLikeTemperature?.degrees),
    dewPointC: num(source.dewPoint?.degrees),
    heatIndexC: num(source.heatIndex?.degrees),
    windChillC: num(source.windChill?.degrees),
    wetBulbC: num(source.wetBulbTemperature?.degrees),
    humidity: num(source.relativeHumidity),
    uvIndex: num(source.uvIndex),
    cloudCover: num(source.cloudCover),
    thunderstormProbability: num(source.thunderstormProbability),
    pressureMb: num(source.airPressure?.meanSeaLevelMillibars),
    visibilityKm: visibilityFrom(source.visibility),
    wind: windFrom(source.wind),
    precipitation: precipitationFrom(source.precipitation),
  };
}

export function normalizeHourly(rawResponse) {
  const rows = Array.isArray(rawResponse?.forecastHours) ? rawResponse.forecastHours : [];
  return rows.map(normalizeHourEntry);
}

// Google returns history newest first; reverse it so charts read left (oldest) to right (newest).
export function normalizeHistory(rawResponse) {
  const rows = Array.isArray(rawResponse?.historyHours) ? rawResponse.historyHours : [];
  return rows.map(normalizeHourEntry).reverse();
}

function dayPartFrom(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    condition: conditionFrom(raw.weatherCondition),
    precipitation: precipitationFrom(raw.precipitation),
    wind: windFrom(raw.wind),
    humidity: num(raw.relativeHumidity),
    uvIndex: num(raw.uvIndex),
    thunderstormProbability: num(raw.thunderstormProbability),
    cloudCover: num(raw.cloudCover),
    iceThicknessMm: num(raw.iceThickness?.thickness),
  };
}

export function normalizeDailyDay(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const day = dayPartFrom(source.daytimeForecast);
  const night = dayPartFrom(source.nighttimeForecast);
  const date = source.displayDate
    ? localDate({
      year: num(source.displayDate.year),
      month: num(source.displayDate.month),
      day: num(source.displayDate.day),
    })
    : null;
  const dayQpf = day?.precipitation?.qpfMm ?? 0;
  const nightQpf = night?.precipitation?.qpfMm ?? 0;
  const daySnow = day?.precipitation?.snowQpfMm ?? 0;
  const nightSnow = night?.precipitation?.snowQpfMm ?? 0;
  const uvDay = day?.uvIndex ?? null;
  const uvNight = night?.uvIndex ?? null;
  const uvList = numericList([uvDay, uvNight]);
  const humidityList = numericList([day?.humidity, night?.humidity]);
  return {
    date,
    day,
    night,
    maxTempC: num(source.maxTemperature?.degrees),
    minTempC: num(source.minTemperature?.degrees),
    feelsLikeMaxC: num(source.feelsLikeMaxTemperature?.degrees),
    feelsLikeMinC: num(source.feelsLikeMinTemperature?.degrees),
    maxHeatIndexC: num(source.maxHeatIndex?.degrees),
    precipProbability: maxOrNull([day?.precipitation?.probabilityPercent, night?.precipitation?.probabilityPercent]),
    precipMm: round(dayQpf + nightQpf, 1),
    snowMm: round(daySnow + nightSnow, 1),
    precipType: day?.precipitation?.type || night?.precipitation?.type || null,
    humidity: humidityList.length ? round(humidityList.reduce((a, b) => a + b, 0) / humidityList.length, 0) : null,
    uvIndexMax: uvList.length ? Math.max(...uvList) : null,
    thunderstormProbability: maxOrNull([day?.thunderstormProbability, night?.thunderstormProbability]),
    windSpeedMaxKmh: maxOrNull([day?.wind?.speedKmh, night?.wind?.speedKmh]),
    windGustMaxKmh: maxOrNull([day?.wind?.gustKmh, night?.wind?.gustKmh]),
    wind: day?.wind || night?.wind || null,
    sunrise: typeof source.sunEvents?.sunriseTime === 'string' ? source.sunEvents.sunriseTime : null,
    sunset: typeof source.sunEvents?.sunsetTime === 'string' ? source.sunEvents.sunsetTime : null,
    moonPhase: typeof source.moonEvents?.moonPhase === 'string' ? source.moonEvents.moonPhase : null,
  };
}

export function normalizeDaily(rawResponse) {
  const rows = Array.isArray(rawResponse?.forecastDays) ? rawResponse.forecastDays : [];
  return rows.map(normalizeDailyDay).filter((day) => Boolean(day.date));
}

function localizedText(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (Array.isArray(value)) {
    const joined = value.map(localizedText).filter(Boolean).join(' ');
    return joined || null;
  }
  if (value && typeof value === 'object' && typeof value.text === 'string') {
    const trimmed = value.text.trim();
    return trimmed || null;
  }
  return null;
}

function firstText(...values) {
  for (const value of values) {
    const text = localizedText(value);
    if (text) return text;
  }
  return null;
}

function upperOrNull(value) {
  const text = localizedText(value);
  return text ? text.toUpperCase() : null;
}

export function normalizeAlerts(rawResponse) {
  const rows = Array.isArray(rawResponse?.weatherAlerts) ? rawResponse.weatherAlerts : [];
  return rows.map((raw, index) => {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
      id: firstText(source.alertId) || `alert-${index}`,
      eventType: firstText(source.eventType),
      title: firstText(source.alertTitle) || firstText(source.eventType) || 'Weather alert',
      severity: upperOrNull(source.severity),
      urgency: upperOrNull(source.urgency),
      certainty: upperOrNull(source.certainty),
      area: firstText(source.areaName),
      sender: firstText(
        source.dataSource?.name,
        source.dataSource?.displayName,
        source.dataSource?.publisher,
        source.dataSource?.author,
      ),
      onset: typeof source.startTime === 'string' ? source.startTime : null,
      expires: typeof source.expirationTime === 'string' ? source.expirationTime : null,
      description: firstText(source.description),
      instruction: firstText(source.instruction) || firstText(source.safetyRecommendations),
    };
  });
}

// Open-Meteo geocoding results, India first, then by population. Duplicate labels removed.
export function normalizeGeocodeResults(rawResponse) {
  const rows = Array.isArray(rawResponse?.results) ? rawResponse.results : [];
  const mapped = [];
  const seenLabels = new Set();
  for (const raw of rows) {
    if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) continue;
    const latitude = num(raw.latitude);
    const longitude = num(raw.longitude);
    if (latitude === null || longitude === null) continue;
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) continue;
    const name = raw.name.trim().slice(0, 120);
    const admin1 = typeof raw.admin1 === 'string' && raw.admin1.trim() ? raw.admin1.trim().slice(0, 120) : null;
    const country = typeof raw.country === 'string' && raw.country.trim() ? raw.country.trim().slice(0, 120) : null;
    const parts = [];
    for (const part of [name, admin1, country]) {
      if (!part) continue;
      if (parts.some((existing) => existing.toLowerCase() === part.toLowerCase())) continue;
      parts.push(part);
    }
    const label = parts.join(', ');
    const dedupeKey = label.toLowerCase();
    if (seenLabels.has(dedupeKey)) continue;
    seenLabels.add(dedupeKey);
    const timezone = typeof raw.timezone === 'string' && raw.timezone.trim() ? raw.timezone.trim().slice(0, 64) : null;
    mapped.push({
      name: label,
      place: name,
      admin1,
      country,
      countryCode: typeof raw.country_code === 'string' ? raw.country_code.toUpperCase() : null,
      latitude: Number(latitude.toFixed(5)),
      longitude: Number(longitude.toFixed(5)),
      timezone,
      population: num(raw.population) ?? 0,
    });
  }
  mapped.sort((a, b) => {
    const aIndia = a.countryCode === 'IN' ? 0 : 1;
    const bIndia = b.countryCode === 'IN' ? 0 : 1;
    if (aIndia !== bIndia) return aIndia - bIndia;
    return b.population - a.population;
  });
  return mapped.slice(0, 8).map(({ population: _population, ...result }) => result);
}

export function summarizeHistory(items) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) {
    return {
      hours: 0,
      minTempC: null,
      maxTempC: null,
      avgTempC: null,
      avgHumidity: null,
      totalRainMm: null,
      maxWindKmh: null,
      maxGustKmh: null,
      maxUvIndex: null,
      maxPrecipProbability: null,
      rainHours: 0,
      periodStart: null,
      periodEnd: null,
    };
  }
  const temps = list.map((item) => item.temperatureC);
  const avgTemp = avgOrNull(temps);
  return {
    hours: list.length,
    minTempC: round(minOrNull(temps)),
    maxTempC: round(maxOrNull(temps)),
    avgTempC: round(avgTemp),
    avgHumidity: round(avgOrNull(list.map((item) => item.humidity))),
    totalRainMm: round(sumOf(list.map((item) => item.precipitation?.qpfMm)), 1),
    maxWindKmh: round(maxOrNull(list.map((item) => item.wind?.speedKmh))),
    maxGustKmh: round(maxOrNull(list.map((item) => item.wind?.gustKmh))),
    maxUvIndex: round(maxOrNull(list.map((item) => item.uvIndex))),
    maxPrecipProbability: round(maxOrNull(list.map((item) => item.precipitation?.probabilityPercent))),
    rainHours: list.filter((item) => (item.precipitation?.qpfMm ?? 0) >= 0.1).length,
    periodStart: list[0]?.time || null,
    periodEnd: list[list.length - 1]?.time || null,
  };
}

export function buildRainOutlook(hourly) {
  const next = (Array.isArray(hourly) ? hourly : []).slice(0, 24);
  const maxProbability = round(maxOrNull(next.map((hour) => hour.precipitation?.probabilityPercent))) ?? 0;
  const totalMm = round(sumOf(next.map((hour) => hour.precipitation?.qpfMm)), 1) ?? 0;
  const rainHours = next.filter((hour) => (
    (hour.precipitation?.qpfMm ?? 0) >= 0.1 || (hour.precipitation?.probabilityPercent ?? 0) >= 50
  )).length;
  const firstIndex = next.findIndex((hour) => (
    (hour.precipitation?.probabilityPercent ?? 0) >= 40 || (hour.precipitation?.qpfMm ?? 0) >= 0.2
  ));
  const first = firstIndex >= 0 ? next[firstIndex] : null;
  return {
    maxProbability,
    totalMm,
    rainHours,
    firstRain: first
      ? {
        index: firstIndex,
        time: first.time,
        local: first.local,
        probabilityPercent: first.precipitation?.probabilityPercent ?? 0,
        mm: first.precipitation?.qpfMm ?? 0,
      }
      : null,
  };
}

function hourLabel(local) {
  if (!local) return 'later';
  const hour = ((local.hours % 24) + 24) % 24;
  const suffix = hour < 12 ? 'AM' : 'PM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12} ${suffix}`;
}

// Hindi clock label ("दोपहर 2 बजे") used by the Hindi advisory text and rules note.
function hourLabelHi(local) {
  if (!local) return 'बाद में';
  const hour = ((local.hours % 24) + 24) % 24;
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  let part = 'रात';
  if (hour >= 5 && hour < 12) part = 'सुबह';
  else if (hour >= 12 && hour < 16) part = 'दोपहर';
  else if (hour >= 16 && hour < 20) part = 'शाम';
  return `${part} ${hour12} बजे`;
}

const SEVERITY_RANK = { warning: 0, caution: 1, info: 2 };
const CATEGORY_RANK = {
  rain: 0,
  storm: 1,
  heat: 2,
  cold: 3,
  wind: 4,
  spray: 5,
  irrigation: 6,
  uv: 7,
  disease: 8,
  harvest: 9,
  visibility: 10,
};

// Deterministic farmer advisories built only from the shaped weather values.
export function buildAdvisories({ current, hourly = [], daily = [], historySummary = null } = {}) {
  const advisories = [];
  const next = Array.isArray(hourly) ? hourly.slice(0, 24) : [];
  const next6 = next.slice(0, 6);
  const today = Array.isArray(daily) && daily.length ? daily[0] : null;
  const add = (advisory) => advisories.push({ severity: 'info', window: null, ...advisory });

  // ---- Rain and dry spell -------------------------------------------------
  const rainOutlook = buildRainOutlook(next);
  const rainHours = next
    .map((hour, index) => ({ hour, index }))
    .filter(({ hour }) => (
      (hour.precipitation?.probabilityPercent ?? 0) >= 50 || (hour.precipitation?.qpfMm ?? 0) >= 0.5
    ));
  const avgHumidity24 = avgOrNull(next.map((hour) => hour.humidity));
  const avgCloud24 = avgOrNull(next.map((hour) => hour.cloudCover));

  if (rainHours.length) {
    const first = rainHours[0];
    const last = rainHours[rainHours.length - 1];
    const peak = rainHours.reduce((best, item) => {
      const score = (item.hour.precipitation?.qpfMm ?? 0) * 100 + (item.hour.precipitation?.probabilityPercent ?? 0);
      const bestScore = (best.hour.precipitation?.qpfMm ?? 0) * 100 + (best.hour.precipitation?.probabilityPercent ?? 0);
      return score > bestScore ? item : best;
    }, rainHours[0]);
    const peakProbability = peak.hour.precipitation?.probabilityPercent ?? 0;
    const totalMm = rainOutlook.totalMm;
    const sameHour = first.index === last.index;
    const windowText = sameHour
      ? `around ${hourLabel(first.hour.local)}`
      : `${hourLabel(first.hour.local)} – ${hourLabel(last.hour.local)}`;
    const windowTextHi = sameHour
      ? `${hourLabelHi(first.hour.local)} के आसपास`
      : `${hourLabelHi(first.hour.local)} – ${hourLabelHi(last.hour.local)}`;
    const heavy = totalMm >= 10 || peakProbability >= 80;
    add({
      id: 'rain-expected',
      category: 'rain',
      severity: heavy ? 'warning' : 'caution',
      title: sameHour
        ? `Rain likely around ${hourLabel(first.hour.local)}`
        : `Rain likely from ${hourLabel(first.hour.local)}`,
      titleHi: sameHour
        ? `${hourLabelHi(first.hour.local)} के आसपास बारिश की संभावना`
        : `${hourLabelHi(first.hour.local)} से बारिश की संभावना`,
      detail: `${peakProbability}% chance around ${hourLabel(peak.hour.local)}${totalMm > 0 ? `, with about ${totalMm} mm expected over the next 24 hours` : ''}.`,
      detailHi: `${hourLabelHi(peak.hour.local)} के आसपास ${peakProbability}% संभावना${totalMm > 0 ? `, अगले 24 घंटों में लगभग ${totalMm} मिमी बारिश की उम्मीद` : ''}।`,
      action: totalMm >= 2
        ? 'Delay fertilizer top-dressing and spraying until after the rain. Cover harvested produce and check field drainage.'
        : 'Keep harvested produce covered and plan field work around the shower.',
      actionHi: totalMm >= 2
        ? 'खाद की टॉप-ड्रेसिंग और छिड़काव बारिश के बाद तक टालें। कटी उपज ढककर रखें और खेत का जल निकास देखें।'
        : 'कटी उपज ढककर रखें और बारिश को ध्यान में रखते हुए खेत का काम तय करें।',
      window: `Next 24 hours · ${windowText}`,
      windowHi: `अगले 24 घंटे · ${windowTextHi}`,
    });
  } else if (rainOutlook.maxProbability < 25 && rainOutlook.totalMm < 0.5) {
    const goodDrying = (avgHumidity24 ?? 100) < 78 && (avgCloud24 ?? 100) <= 60;
    add({
      id: 'dry-window',
      category: goodDrying ? 'harvest' : 'rain',
      severity: 'info',
      title: goodDrying ? 'Dry, clear spell – good for field work and drying' : 'Dry weather over the next 24 hours',
      titleHi: goodDrying ? 'सूखा, साफ़ मौसम – खेत के काम और सुखाने के लिए अच्छा' : 'अगले 24 घंटों में सूखा मौसम',
      detail: `Rain chance peaks at ${rainOutlook.maxProbability}% with no meaningful rain expected.`,
      detailHi: `बारिश की अधिकतम संभावना ${rainOutlook.maxProbability}% है, कोई खास बारिश की उम्मीद नहीं।`,
      action: goodDrying
        ? 'A good window for spraying, fertilizer application and field work. If crops are mature, bring them in and sun-dry produce; cover at night if dew is likely.'
        : 'A good window for spraying, fertilizer application and field work; check soil moisture and irrigate where the crop needs it.',
      actionHi: goodDrying
        ? 'छिड़काव, खाद देने और खेत के काम के लिए अच्छा समय है। फसल पकी हो तो कटाई करें और उपज धूप में सुखाएं; रात में ओस की संभावना हो तो ढक दें।'
        : 'छिड़काव, खाद देने और खेत के काम के लिए अच्छा समय है; मिट्टी की नमी देखें और जहां फसल को ज़रूरत हो वहां सिंचाई करें।',
      window: 'Next 24 hours',
      windowHi: 'अगले 24 घंटे',
    });
  }

  // ---- Spraying window (next 6 hours) -------------------------------------
  const windNow = current?.wind?.speedKmh ?? 0;
  const gustNow = current?.wind?.gustKmh ?? windNow;
  const next6MaxSpeed = maxOrNull(next6.map((hour) => hour.wind?.speedKmh)) ?? windNow;
  const next6MaxGust = maxOrNull(next6.map((hour) => hour.wind?.gustKmh)) ?? gustNow;
  const rainNext6 = next6.find((hour) => (
    (hour.precipitation?.probabilityPercent ?? 0) >= 50 || (hour.precipitation?.qpfMm ?? 0) >= 0.2
  ));
  if (windNow >= 20 || gustNow >= 35 || next6MaxSpeed >= 20 || next6MaxGust >= 35) {
    add({
      id: 'spray-windy',
      category: 'spray',
      severity: 'warning',
      title: 'Avoid spraying now – windy',
      titleHi: 'अभी छिड़काव न करें – तेज़ हवा',
      detail: `Wind is ${round(windNow)} km/h with gusts up to ${round(Math.max(gustNow, next6MaxGust))} km/h. Spray drift risk is high.`,
      detailHi: `हवा ${round(windNow)} किमी/घंटा है और झोंके ${round(Math.max(gustNow, next6MaxGust))} किमी/घंटा तक जा सकते हैं। छिड़काव के उड़ने का खतरा ज़्यादा है।`,
      action: 'Wait for calmer wind (under 12 km/h) so the spray stays on the crop and does not drift to neighbouring fields.',
      actionHi: 'हवा शांत होने (12 किमी/घंटा से कम) का इंतज़ार करें, ताकि छिड़काव फसल पर ही रहे और पड़ोसी खेतों में न उड़े।',
      window: 'Next 6 hours',
      windowHi: 'अगले 6 घंटे',
    });
  } else if (rainNext6) {
    add({
      id: 'spray-rain',
      category: 'spray',
      severity: 'caution',
      title: 'Rain may wash off a spray',
      titleHi: 'बारिश छिड़काव को धो सकती है',
      detail: `There is a ${rainNext6.precipitation?.probabilityPercent ?? 0}% rain chance around ${hourLabel(rainNext6.local)}.`,
      detailHi: `${hourLabelHi(rainNext6.local)} के आसपास ${rainNext6.precipitation?.probabilityPercent ?? 0}% बारिश की संभावना है।`,
      action: 'Spray only if the product can dry before the rain; otherwise wait until the shower passes.',
      actionHi: 'तभी छिड़काव करें जब दवा बारिश से पहले सूख सके; वरना बारिश रुकने तक इंतज़ार करें।',
      window: 'Next 6 hours',
      windowHi: 'अगले 6 घंटे',
    });
  } else if (windNow <= 12 && next6MaxSpeed <= 15) {
    add({
      id: 'spray-window',
      category: 'spray',
      severity: 'info',
      title: 'Calm window for spraying',
      titleHi: 'छिड़काव के लिए शांत समय',
      detail: `Wind is ${round(windNow)} km/h and no rain is expected in the next 6 hours.`,
      detailHi: `हवा ${round(windNow)} किमी/घंटा है और अगले 6 घंटों में बारिश की उम्मीद नहीं है।`,
      action: 'Spray in the cooler morning or evening hours and always follow the product label.',
      actionHi: 'सुबह या शाम के ठंडे समय में छिड़काव करें और हमेशा उत्पाद के लेबल पर लिखे निर्देश मानें।',
      window: 'Next 6 hours',
      windowHi: 'अगले 6 घंटे',
    });
  } else {
    add({
      id: 'spray-breezy',
      category: 'spray',
      severity: 'caution',
      title: 'Breezy – spray with care',
      titleHi: 'हल्की हवा – सावधानी से छिड़काव करें',
      detail: `Wind is ${round(windNow)} km/h, which can cause some spray drift.`,
      detailHi: `हवा ${round(windNow)} किमी/घंटा है, जिससे छिड़काव थोड़ा उड़ सकता है।`,
      action: 'Use low-drift nozzles, keep the boom low and prefer a calmer morning or evening slot.',
      actionHi: 'कम उड़ान वाले नोज़ल इस्तेमाल करें, बूम नीचे रखें और सुबह या शाम का शांत समय चुनें।',
      window: 'Next 6 hours',
      windowHi: 'अगले 6 घंटे',
    });
  }

  // ---- Irrigation ---------------------------------------------------------
  const forecastRain24 = rainOutlook.totalMm ?? 0;
  const forecastProbabilityMax = rainOutlook.maxProbability ?? 0;
  const recentRain = historySummary?.totalRainMm ?? 0;
  const todayHigh = today?.maxTempC ?? maxOrNull(next.map((hour) => hour.temperatureC));
  const heatFeels = maxOrNull([today?.feelsLikeMaxC, today?.maxHeatIndexC]);
  const heatValue = maxOrNull([todayHigh, heatFeels]);

  if (forecastRain24 >= 5 || (forecastProbabilityMax >= 70 && forecastRain24 >= 2)) {
    add({
      id: 'irrigation-hold',
      category: 'irrigation',
      severity: 'info',
      title: 'Hold irrigation – rain is on the way',
      titleHi: 'सिंचाई रोकें – बारिश आने वाली है',
      detail: `About ${forecastRain24} mm of rain is forecast in the next 24 hours (up to ${forecastProbabilityMax}% chance).`,
      detailHi: `अगले 24 घंटों में लगभग ${forecastRain24} मिमी बारिश का अनुमान है (${forecastProbabilityMax}% तक संभावना)।`,
      action: 'Check soil moisture after the rain before irrigating again; skip the next scheduled irrigation if the root zone gets wet.',
      actionHi: 'बारिश के बाद दोबारा सिंचाई से पहले मिट्टी की नमी जांचें; जड़ क्षेत्र गीला हो तो अगली सिंचाई छोड़ दें।',
      window: 'Next 24 hours',
      windowHi: 'अगले 24 घंटे',
    });
  } else if (recentRain >= 5) {
    add({
      id: 'irrigation-recent-rain',
      category: 'irrigation',
      severity: 'info',
      title: 'Recent rain may cover today’s water need',
      titleHi: 'हाल की बारिश आज की पानी की ज़रूरत पूरी कर सकती है',
      detail: `${recentRain} mm of rain was recorded in the last 24 hours.`,
      detailHi: `पिछले 24 घंटों में ${recentRain} मिमी बारिश दर्ज हुई है।`,
      action: 'Check moisture 10–15 cm below the surface before irrigating; skip if the soil is already moist.',
      actionHi: 'सिंचाई से पहले सतह से 10–15 सेमी नीचे नमी जांचें; मिट्टी पहले से गीली हो तो सिंचाई न करें।',
      window: 'Today',
      windowHi: 'आज',
    });
  } else if (heatValue !== null && (heatValue >= 36 || ((todayHigh ?? 0) >= 34 && (avgHumidity24 ?? 50) < 40))) {
    add({
      id: 'irrigation-high-demand',
      category: 'irrigation',
      severity: 'caution',
      title: 'High heat may raise crop water demand',
      titleHi: 'तेज़ गर्मी से फसल की पानी की ज़रूरत बढ़ सकती है',
      detail: `Today’s high is near ${round(todayHigh ?? heatValue, 0)}°C${heatFeels !== null && heatFeels - (todayHigh ?? 0) >= 2 ? `, feeling like ${round(heatFeels, 0)}°C` : ''}, with little rain expected.`,
      detailHi: `आज का अधिकतम तापमान लगभग ${round(todayHigh ?? heatValue, 0)}°C है${heatFeels !== null && heatFeels - (todayHigh ?? 0) >= 2 ? `, महसूस होगा ${round(heatFeels, 0)}°C जैसा` : ''}, और बारिश की संभावना कम है।`,
      action: 'Irrigate early morning or evening and check moisture at the root zone; avoid midday watering losses.',
      actionHi: 'सुबह जल्दी या शाम को सिंचाई करें और जड़ क्षेत्र की नमी देखें; दोपहर में पानी देने से बचें।',
      window: 'Today',
      windowHi: 'आज',
    });
  } else {
    add({
      id: 'irrigation-check',
      category: 'irrigation',
      severity: 'info',
      title: 'No soaking rain expected in the next 24 hours',
      titleHi: 'अगले 24 घंटों में अच्छी बारिश की उम्मीद नहीं',
      detail: `Forecast rain chance peaks at ${forecastProbabilityMax}% with about ${forecastRain24} mm expected.`,
      detailHi: `बारिश की अधिकतम संभावना ${forecastProbabilityMax}% है और लगभग ${forecastRain24} मिमी बारिश का अनुमान है।`,
      action: 'Irrigate according to your crop stage and soil moisture; check the top 15 cm before watering.',
      actionHi: 'फसल की अवस्था और मिट्टी की नमी के अनुसार सिंचाई करें; पानी देने से पहले ऊपरी 15 सेमी की मिट्टी जांचें।',
      window: 'Next 24 hours',
      windowHi: 'अगले 24 घंटे',
    });
  }

  // ---- Heat ---------------------------------------------------------------
  const todayHighTemp = today?.maxTempC ?? null;
  if (heatValue !== null && heatValue >= 36) {
    const severe = heatValue >= 42 || (todayHighTemp ?? 0) >= 40;
    const feelsText = heatFeels !== null && todayHighTemp !== null && heatFeels - todayHighTemp >= 2
      ? `, feeling like ${round(heatFeels, 0)}°C`
      : '';
    add({
      id: severe ? 'heat-severe' : 'heat-stress',
      category: 'heat',
      severity: severe ? 'warning' : 'caution',
      title: severe
        ? `Severe heat today (${round(todayHighTemp ?? heatValue, 0)}°C high)`
        : `Heat stress risk this afternoon (${round(todayHighTemp ?? heatValue, 0)}°C high)`,
      titleHi: severe
        ? `आज भीषण गर्मी (अधिकतम ${round(todayHighTemp ?? heatValue, 0)}°C)`
        : `आज दोपहर में लू का खतरा (अधिकतम ${round(todayHighTemp ?? heatValue, 0)}°C)`,
      detail: `High of ${round(todayHighTemp ?? heatValue, 0)}°C${feelsText} with heat index up to ${round(heatFeels ?? heatValue, 0)}°C.`,
      detailHi: `अधिकतम तापमान ${round(todayHighTemp ?? heatValue, 0)}°C${heatFeels !== null && todayHighTemp !== null && heatFeels - todayHighTemp >= 2 ? `, महसूस होगा ${round(heatFeels, 0)}°C जैसा` : ''}, हीट इंडेक्स ${round(heatFeels ?? heatValue, 0)}°C तक।`,
      action: severe
        ? 'Avoid field work from 12–4 PM, irrigate early morning or evening, mulch to hold moisture, and give cattle shade and water.'
        : 'Schedule heavy work for early morning or evening, drink water often, and irrigate before the afternoon heat peaks.',
      actionHi: severe
        ? 'दोपहर 12 से 4 बजे तक खेत का काम टालें, सुबह या शाम सिंचाई करें, नमी बनाए रखने के लिए मल्चिंग करें और पशुओं को छाया व पानी दें।'
        : 'भारी काम सुबह जल्दी या शाम को करें, बार-बार पानी पिएं और दोपहर की गर्मी बढ़ने से पहले सिंचाई कर लें।',
      window: 'Today, afternoon',
      windowHi: 'आज, दोपहर',
    });
  }

  // ---- Cold / frost -------------------------------------------------------
  const coldMin = minOrNull([today?.minTempC, today?.feelsLikeMinC]);
  if (coldMin !== null && coldMin <= 4) {
    add({
      id: 'frost-risk',
      category: 'cold',
      severity: 'warning',
      title: `Frost risk tonight (${round(coldMin, 0)}°C)`,
      titleHi: `आज रात पाले का खतरा (${round(coldMin, 0)}°C)`,
      detail: `The night temperature may fall to about ${round(coldMin, 0)}°C.`,
      detailHi: `रात का तापमान लगभग ${round(coldMin, 0)}°C तक गिर सकता है।`,
      action: 'Protect nurseries and sensitive vegetables with covers or straw mulch, and keep young plants sheltered; follow local frost advice.',
      actionHi: 'नर्सरी और संवेदनशील सब्ज़ियों को ढक्कन या पुआल की मल्चिंग से बचाएं और छोटे पौधों को सुरक्षित रखें; स्थानीय पाले की सलाह मानें।',
      window: 'Tonight',
      windowHi: 'आज रात',
    });
  } else if (coldMin !== null && coldMin <= 10) {
    add({
      id: 'cold-night',
      category: 'cold',
      severity: 'caution',
      title: `Cold night ahead (${round(coldMin, 0)}°C)`,
      titleHi: `आगे ठंडी रात (${round(coldMin, 0)}°C)`,
      detail: `The night temperature may fall to about ${round(coldMin, 0)}°C.`,
      detailHi: `रात का तापमान लगभग ${round(coldMin, 0)}°C तक गिर सकता है।`,
      action: 'Cover sensitive seedlings and delay early-morning irrigation; cold nights can slow germination.',
      actionHi: 'संवेदनशील पौधों को ढकें और सुबह की सिंचाई टालें; ठंडी रातें अंकुरण धीमा कर सकती हैं।',
      window: 'Tonight',
      windowHi: 'आज रात',
    });
  }

  // ---- UV -----------------------------------------------------------------
  const uvMax = maxOrNull([today?.uvIndexMax, today?.day?.uvIndex]);
  if (uvMax !== null && uvMax >= 8) {
    add({
      id: 'uv-very-high',
      category: 'uv',
      severity: 'caution',
      title: `Very high UV around midday (index ${round(uvMax, 0)})`,
      titleHi: `दोपहर के आसपास बहुत तेज़ UV (इंडेक्स ${round(uvMax, 0)})`,
      detail: `UV index is expected to peak at ${round(uvMax, 0)} today${uvMax >= 11 ? ' (extreme)' : ''}.`,
      detailHi: `आज UV इंडेक्स ${round(uvMax, 0)} तक पहुंच सकता है${uvMax >= 11 ? ' (अत्यधिक)' : ''}।`,
      action: 'Avoid spraying or heavy field work around midday, cover arms and head, and drink water often.',
      actionHi: 'दोपहर के आसपास छिड़काव या भारी खेत का काम टालें, हाथ-सिर ढकें और बार-बार पानी पिएं।',
      window: 'Today, about 11 AM – 3 PM',
      windowHi: 'आज, लगभग 11 बजे – 3 बजे',
    });
  }

  // ---- Thunderstorm -------------------------------------------------------
  const thunderPeak = next.reduce((best, hour) => (
    (hour.thunderstormProbability ?? 0) > (best?.thunderstormProbability ?? -1) ? hour : best
  ), null);
  const thunderMax = maxOrNull([today?.thunderstormProbability, ...next.map((hour) => hour.thunderstormProbability)]);
  if (thunderMax !== null && thunderMax >= 50) {
    add({
      id: 'thunderstorm-risk',
      category: 'storm',
      severity: thunderMax >= 80 ? 'warning' : 'caution',
      title: `Thunderstorm risk (${round(thunderMax, 0)}%)`,
      titleHi: `आंधी-तूफान का खतरा (${round(thunderMax, 0)}%)`,
      detail: `Thunderstorms are possible in the next 24 hours${thunderPeak ? `, most likely around ${hourLabel(thunderPeak.local)}` : ''}.`,
      detailHi: `अगले 24 घंटों में आंधी-तूफान आ सकता है${thunderPeak ? `, सबसे ज़्यादा संभावना ${hourLabelHi(thunderPeak.local)} के आसपास` : ''}।`,
      action: 'Stay off open fields and away from tall trees during lightning. Secure pumps, shade nets and equipment, and switch off irrigation during the storm.',
      actionHi: 'बिजली चमकते समय खुले खेत और ऊंचे पेड़ों से दूर रहें। पंप, शेड नेट और उपकरण सुरक्षित करें और तूफान के दौरान सिंचाई बंद रखें।',
      window: 'Next 24 hours',
      windowHi: 'अगले 24 घंटे',
    });
  }

  // ---- Strong wind --------------------------------------------------------
  const windPeak = next.reduce((best, hour) => (
    (hour.wind?.gustKmh ?? hour.wind?.speedKmh ?? 0) > (best?.wind?.gustKmh ?? best?.wind?.speedKmh ?? 0) ? hour : best
  ), null);
  const maxGust24 = maxOrNull([...next.map((hour) => hour.wind?.gustKmh), today?.windGustMaxKmh]);
  const maxSpeed24 = maxOrNull([...next.map((hour) => hour.wind?.speedKmh), today?.windSpeedMaxKmh, current?.wind?.speedKmh]);
  if ((maxGust24 ?? 0) >= 40 || (maxSpeed24 ?? 0) >= 25) {
    add({
      id: 'strong-wind',
      category: 'wind',
      severity: (maxGust24 ?? 0) >= 55 ? 'warning' : 'caution',
      title: `Strong wind expected (gusts up to ${round(maxGust24 ?? maxSpeed24, 0)} km/h)`,
      titleHi: `तेज़ हवा की संभावना (झोंके ${round(maxGust24 ?? maxSpeed24, 0)} किमी/घंटा तक)`,
      detail: `Sustained wind near ${round(maxSpeed24 ?? maxGust24, 0)} km/h${windPeak ? `, strongest around ${hourLabel(windPeak.local)}` : ''}.`,
      detailHi: `लगातार हवा की रफ़्तार लगभग ${round(maxSpeed24 ?? maxGust24, 0)} किमी/घंटा रह सकती है${windPeak ? `, सबसे तेज़ ${hourLabelHi(windPeak.local)} के आसपास` : ''}।`,
      action: 'Support tall crops, check shade nets and polyhouse covers, secure light equipment and avoid spraying.',
      actionHi: 'लंबी फसलों को सहारा दें, शेड नेट और पॉलीहाउस के आवरण जांचें, हल्के उपकरण सुरक्षित रखें और छिड़काव न करें।',
      window: 'Next 24 hours',
      windowHi: 'अगले 24 घंटे',
    });
  }

  // ---- Humid / fungal disease risk ---------------------------------------
  const avgTemp24 = avgOrNull(next.map((hour) => hour.temperatureC));
  if (avgHumidity24 !== null && avgHumidity24 >= 80 && avgTemp24 !== null && avgTemp24 >= 18 && avgTemp24 <= 32) {
    add({
      id: 'fungal-risk',
      category: 'disease',
      severity: 'caution',
      title: 'High humidity – watch for fungal disease',
      titleHi: 'ज़्यादा नमी – फफूंद जनित रोगों पर नज़र रखें',
      detail: `Humidity averages ${round(avgHumidity24, 0)}% over the next 24 hours with temperatures near ${round(avgTemp24, 0)}°C.`,
      detailHi: `अगले 24 घंटों में औसत नमी ${round(avgHumidity24, 0)}% और तापमान लगभग ${round(avgTemp24, 0)}°C रह सकता है।`,
      action: 'Scout leaves for spots, blight or mildew, avoid overhead irrigation and keep good airflow between plants.',
      actionHi: 'पत्तियों पर धब्बे, झुलसा या फफूंद के लक्षण देखें, ऊपर से सिंचाई न करें और पौधों के बीच हवा का आवागमन ठीक रखें।',
      window: 'Next 24 hours',
      windowHi: 'अगले 24 घंटे',
    });
  }

  // ---- Visibility ---------------------------------------------------------
  const minVisibility = minOrNull([current?.visibilityKm, ...next6.map((hour) => hour.visibilityKm)]);
  if (minVisibility !== null && minVisibility < 1) {
    add({
      id: 'low-visibility',
      category: 'visibility',
      severity: 'caution',
      title: `Low visibility (${round(minVisibility)} km)`,
      titleHi: `कम दृश्यता (${round(minVisibility)} किमी)`,
      detail: 'Fog, haze or dust is reducing visibility.',
      detailHi: 'कोहरा, धुंध या धूल के कारण दृश्यता कम हो रही है।',
      action: 'Delay long trips and field machinery movement until visibility improves; use headlights if you must travel.',
      actionHi: 'दृश्यता सुधरने तक लंबी यात्राएं और खेत की मशीनरी चलाना टालें; यात्रा करनी ही हो तो हेडलाइट जलाएं।',
      window: 'Now and next 6 hours',
      windowHi: 'अभी और अगले 6 घंटे',
    });
  }

  advisories.sort((a, b) => (
    (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9)
    || (CATEGORY_RANK[a.category] ?? 99) - (CATEGORY_RANK[b.category] ?? 99)
  ));
  return advisories.slice(0, 7);
}

// Compact, PII-free context for the weather AI field note.
export function buildWeatherContext({ location, weather, crop = null }) {
  const current = weather.current || {};
  const today = weather.today || null;
  const hourly = Array.isArray(weather.hourly) ? weather.hourly.slice(0, 24) : [];
  const daily = Array.isArray(weather.daily) ? weather.daily.slice(0, 3) : [];
  const temps = numericList(hourly.map((hour) => hour.temperatureC));
  return {
    location: location?.name || weather.location?.name || null,
    current: {
      condition: current.condition?.text || null,
      temperatureC: current.temperatureC,
      feelsLikeC: current.feelsLikeC,
      humidity: current.humidity,
      windKmh: current.wind?.speedKmh,
      windGustKmh: current.wind?.gustKmh,
      windDirection: current.wind?.directionText,
      rainChancePercent: current.precipitation?.probabilityPercent,
      uvIndex: current.uvIndex,
      cloudCover: current.cloudCover,
      visibilityKm: current.visibilityKm,
      pressureMb: current.pressureMb,
      thunderstormProbability: current.thunderstormProbability,
      past24hMinC: current.past24h?.minTempC,
      past24hMaxC: current.past24h?.maxTempC,
    },
    today: today
      ? {
        date: today.date,
        condition: today.day?.condition?.text || null,
        maxC: today.maxTempC,
        minC: today.minTempC,
        feelsLikeMaxC: today.feelsLikeMaxC,
        feelsLikeMinC: today.feelsLikeMinC,
        rainChancePercent: today.precipProbability,
        rainMm: today.precipMm,
        uvIndexMax: today.uvIndexMax,
        thunderstormProbability: today.thunderstormProbability,
        sunrise: today.sunrise,
        sunset: today.sunset,
      }
      : null,
    next24h: {
      minTempC: temps.length ? Math.min(...temps) : null,
      maxTempC: temps.length ? Math.max(...temps) : null,
      maxWindKmh: maxOrNull(hourly.map((hour) => hour.wind?.speedKmh)),
      maxGustKmh: maxOrNull(hourly.map((hour) => hour.wind?.gustKmh)),
      avgHumidity: round(avgOrNull(hourly.map((hour) => hour.humidity)), 0),
    },
    rainOutlook: weather.rainOutlook || null,
    history24h: weather.historySummary || null,
    nextDays: daily.map((day) => ({
      date: day.date,
      condition: day.day?.condition?.text || null,
      maxC: day.maxTempC,
      minC: day.minTempC,
      rainChancePercent: day.precipProbability,
      rainMm: day.precipMm,
    })),
    advisories: (weather.advisories || []).map((item) => ({
      severity: item.severity,
      title: item.title,
      detail: item.detail,
      action: item.action,
      window: item.window,
      titleHi: item.titleHi,
      detailHi: item.detailHi,
      actionHi: item.actionHi,
      windowHi: item.windowHi,
    })),
    officialAlerts: (weather.alerts || []).map((alert) => ({
      title: alert.title,
      severity: alert.severity,
      area: alert.area,
      expires: alert.expires,
    })),
    crop,
    units: weather.units || null,
  };
}
