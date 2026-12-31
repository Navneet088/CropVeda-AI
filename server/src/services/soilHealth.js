// Soil Health Card style scoring, ported 1:1 from the original Flask
// `calculate_soil_health()` so recommendation logic stays consistent.

export const DEFICIENCY_ADVICE = {
  nitrogen: 'Increase nitrogen availability using suitable nitrogen fertilizer or organic manure.',
  phosphorus: 'Improve phosphorus availability using an appropriate phosphorus source.',
  potassium: 'Consider potassium supplementation based on crop requirement.',
  organicCarbon: 'Increase organic matter using compost, FYM or suitable organic amendments.',
  ph: 'pH requires correction based on soil testing and local agronomic recommendations.',
  moisture: 'Improve irrigation and soil-water management.',
  electricalConductivity: 'Monitor salinity and improve drainage/irrigation management.',
};

const DEFAULT_RECOMMENDATION = 'Maintain current soil management practices and monitor soil parameters regularly.';

function scoreOrdered(value, lowMax, mediumMax) {
  if (value < lowMax) return { status: 'Low', score: 40 };
  if (value <= mediumMax) return { status: 'Medium', score: 75 };
  return { status: 'High', score: 100 };
}

function scorePh(value) {
  if (value >= 6.0 && value <= 7.5) return { status: 'Optimal', score: 100 };
  if ((value >= 5.5 && value < 6.0) || (value > 7.5 && value <= 8.0)) return { status: 'Moderate', score: 75 };
  return { status: 'Poor', score: 40 };
}

function scoreMoisture(value) {
  if (value >= 30 && value <= 70) return { status: 'Optimal', score: 100 };
  if ((value >= 20 && value < 30) || (value > 70 && value <= 80)) return { status: 'Moderate', score: 75 };
  return { status: 'Poor', score: 40 };
}

function scoreEc(value) {
  if (value <= 2) return { status: 'Normal', score: 100 };
  if (value <= 4) return { status: 'Moderate', score: 75 };
  return { status: 'High', score: 40 };
}

export function checkSoilHealth(input) {
  const nitrogen = scoreOrdered(input.nitrogen, 280, 560);
  const phosphorus = scoreOrdered(input.phosphorus, 10, 25);
  const potassium = scoreOrdered(input.potassium, 120, 280);
  const ph = scorePh(input.ph);
  const organicCarbon = scoreOrdered(input.organicCarbon, 0.5, 0.75);
  const moisture = scoreMoisture(input.moisture);
  const electricalConductivity = scoreEc(input.electricalConductivity);

  const parameters = {
    nitrogen: { label: 'Nitrogen', value: round2(input.nitrogen), unit: 'kg/ha', ...nitrogen },
    phosphorus: { label: 'Phosphorus', value: round2(input.phosphorus), unit: 'kg/ha', ...phosphorus },
    potassium: { label: 'Potassium', value: round2(input.potassium), unit: 'kg/ha', ...potassium },
    ph: { label: 'pH', value: round2(input.ph), unit: '', ...ph },
    organicCarbon: { label: 'Organic carbon', value: round2(input.organicCarbon), unit: '%', ...organicCarbon },
    moisture: { label: 'Moisture', value: round2(input.moisture), unit: '%', ...moisture },
    electricalConductivity: {
      label: 'Electrical conductivity',
      value: round2(input.electricalConductivity),
      unit: 'dS/m',
      ...electricalConductivity,
    },
  };

  const deficiencyKeys = [
    ['nitrogen', 'Low'],
    ['phosphorus', 'Low'],
    ['potassium', 'Low'],
    ['organicCarbon', 'Low'],
    ['ph', 'Poor'],
    ['moisture', 'Poor'],
    ['electricalConductivity', 'High'],
  ];

  const deficiencies = deficiencyKeys
    .filter(([key, badStatus]) => parameters[key].status === badStatus)
    .map(([key]) => ({
      key,
      label: parameters[key].label,
      status: parameters[key].status,
      score: parameters[key].score,
      advice: DEFICIENCY_ADVICE[key],
    }));

  const recommendations = deficiencies.length
    ? deficiencies.map((item) => item.advice)
    : [DEFAULT_RECOMMENDATION];

  const total = Object.values(parameters).reduce((sum, item) => sum + item.score, 0);
  const score = round2(total / Object.keys(parameters).length);
  const status = score >= 80 ? 'Excellent' : score >= 65 ? 'Good' : score >= 50 ? 'Moderate' : 'Poor';

  return { score, status, parameters, deficiencies, recommendations };
}

function round2(value) {
  return Math.round(value * 100) / 100;
}
