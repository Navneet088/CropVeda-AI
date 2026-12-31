# Feature: Soil Health Scoring & Deficiency Check

## Purpose

Turns seven soil parameters into a Soil Health Card style summary: per-parameter status and score, an overall score (0–100) with a status label, a list of deficiencies with plain-language advice, and recommendations. It powers the health gauge and parameter table on the Fertilizer page, the history badges, and the PDF report.

The logic is a 1:1 port of the legacy Flask `calculate_soil_health()` in pure Node (`server/src/services/soilHealth.js`), so results match the original app.

## How it works

Inputs come from the fertilizer step form (19 fields); the health check uses seven of them:

| Parameter key | API field | Unit |
|---|---|---|
| `nitrogen` | `nitrogen` (prefilled from crop step) | kg/ha |
| `phosphorus` | `phosphorus` | kg/ha |
| `potassium` | `potassium` | kg/ha |
| `ph` | `soilPh` | — |
| `organicCarbon` | `organicCarbon` | % |
| `moisture` | `moisture` | % |
| `electricalConductivity` | `electricalConductivity` | dS/m |

### Parameter thresholds

| Parameter | Status | Score | Condition |
|---|---|---|---|
| Nitrogen | Low | 40 | `< 280` |
| | Medium | 75 | `280 – 560` (inclusive) |
| | High | 100 | `> 560` |
| Phosphorus | Low | 40 | `< 10` |
| | Medium | 75 | `10 – 25` (inclusive) |
| | High | 100 | `> 25` |
| Potassium | Low | 40 | `< 120` |
| | Medium | 75 | `120 – 280` (inclusive) |
| | High | 100 | `> 280` |
| pH | Optimal | 100 | `6.0 ≤ pH ≤ 7.5` |
| | Moderate | 75 | `5.5 ≤ pH < 6.0` or `7.5 < pH ≤ 8.0` |
| | Poor | 40 | anything else |
| Organic carbon | Low | 40 | `< 0.5` |
| | Medium | 75 | `0.5 – 0.75` (inclusive) |
| | High | 100 | `> 0.75` |
| Moisture | Optimal | 100 | `30 ≤ moisture ≤ 70` |
| | Moderate | 75 | `20 ≤ moisture < 30` or `70 < moisture ≤ 80` |
| | Poor | 40 | anything else |
| Electrical conductivity | Normal | 100 | `≤ 2` |
| | Moderate | 75 | `≤ 4` |
| | High | 40 | `> 4` |

### Overall score and status

```
score = round(sum(7 parameter scores) / 7, 2)
```

| Score | Status |
|---|---|
| `≥ 80` | Excellent |
| `≥ 65` | Good |
| `≥ 50` | Moderate |
| `< 50` | Poor |

### Deficiencies and recommendations

A parameter is reported as a deficiency only in its worst band, in this order:

- `nitrogen`, `phosphorus`, `potassium`, `organicCarbon` → status `Low`
- `ph`, `moisture` → status `Poor`
- `electricalConductivity` → status `High`

Each deficiency is `{ key, label, status, score, advice }` with this verbatim advice:

| Trigger | Advice |
|---|---|
| Nitrogen Low | "Increase nitrogen availability using suitable nitrogen fertilizer or organic manure." |
| Phosphorus Low | "Improve phosphorus availability using an appropriate phosphorus source." |
| Potassium Low | "Consider potassium supplementation based on crop requirement." |
| Organic carbon Low | "Increase organic matter using compost, FYM or suitable organic amendments." |
| pH Poor | "pH requires correction based on soil testing and local agronomic recommendations." |
| Moisture Poor | "Improve irrigation and soil-water management." |
| EC High | "Monitor salinity and improve drainage/irrigation management." |
| no deficiencies | Recommendation: "Maintain current soil management practices and monitor soil parameters regularly." |

### Return shape

Stored under `fertilizer.result.health` and returned as `analysis.health`; numeric copies live in `analyses.health_score` and `analyses.health_status`:

```json
{
  "score": 79.29,
  "status": "Good",
  "parameters": {
    "nitrogen": { "label": "Nitrogen", "value": 90, "unit": "kg/ha", "status": "Low", "score": 40 },
    "phosphorus": { "label": "Phosphorus", "value": 42, "unit": "kg/ha", "status": "High", "score": 100 },
    "potassium": { "label": "Potassium", "value": 43, "unit": "kg/ha", "status": "Low", "score": 40 },
    "ph": { "label": "pH", "value": 6.5, "unit": "", "status": "Optimal", "score": 100 },
    "organicCarbon": { "label": "Organic carbon", "value": 0.8, "unit": "%", "status": "High", "score": 100 },
    "moisture": { "label": "Moisture", "value": 50, "unit": "%", "status": "Optimal", "score": 100 },
    "electricalConductivity": { "label": "Electrical conductivity", "value": 1.2, "unit": "dS/m", "status": "Normal", "score": 100 }
  },
  "deficiencies": [
    {
      "key": "nitrogen", "label": "Nitrogen", "status": "Low", "score": 40,
      "advice": "Increase nitrogen availability using suitable nitrogen fertilizer or organic manure."
    }
  ],
  "recommendations": [
    "Increase nitrogen availability using suitable nitrogen fertilizer or organic manure.",
    "Consider potassium supplementation based on crop requirement."
  ]
}
```

The index loaded from the data above on the live app showed `MOP · Good · 79.3/100` with deficiencies `Nitrogen` and `Potassium`.

## Files involved

| File | Role |
|---|---|
| `server/src/services/soilHealth.js` | `checkSoilHealth(input)`, thresholds, advice, `DEFICIENCY_ADVICE` |
| `server/src/routes/analyses.js` | Calls `checkSoilHealth` in the fertilizer step; stores health in JSONB and scalar columns; maps parameters into the PDF report payload |
| `server/test/soilHealth.test.js` | Boundary, status and deficiency tests |
| `web/src/components/HealthGauge.jsx` | Score gauge on the Fertilizer page |
| `web/src/lib/format.js` | `healthTone`, `parameterTone`, score formatting |
| `server/src/services/agronomyKnowledge.js` | `DEFICIENCY_MEANING` used in the AI prompt/rules for explanations |
| `backend/report/report_generator.py` | Renders score, parameters and recommendations in the PDF |

## How to use it

Automatic: complete the Fertilizer & Deficiency Check step. The server computes health from the submitted inputs, returns it in the analysis and shows it in the result panel. History rows show the score/status badge.

Direct use from Node:

```js
import { checkSoilHealth } from './server/src/services/soilHealth.js';
console.log(checkSoilHealth({ nitrogen: 90, phosphorus: 42, potassium: 43, ph: 6.5, organicCarbon: 0.8, moisture: 50, electricalConductivity: 1.2 }).status);
// "Good"
```

## Configuration

None. Thresholds and weights are constants in `server/src/services/soilHealth.js`.

## Errors and edge cases

- Inputs are validated by Zod before `checkSoilHealth` runs (values within range), so `NaN`/missing values never reach the scorer through the API.
- Boundary values follow the tables above (`N = 280` → Medium/75, `N = 560` → Medium/75, `N = 560.01` → High/100).
- Medium and Moderate bands are not reported as deficiencies; only the worst band is.
- Values are rounded to two decimals in the returned parameters and score.
- Re-running the crop step clears the fertilizer stage, so health score/status are cleared until the fertilizer step is completed again.

## Tests

```bash
node --test server/test/soilHealth.test.js
```

Eight tests cover: all-optimal 100/Excellent, moderate 75 values, all-poor 40 with all seven deficiencies, status bands, ordered nutrient boundaries (N, P, K, organic carbon), pH/moisture/salinity boundaries, high salinity vs high nutrients, and rounding.

Not covered: how the gauge animates in the browser (visual check done in E2E screenshots).

## Known limits and next steps

- Thresholds are generic Indian Soil Health Card style values, not crop- or region-specific.
- All parameters are weighted equally (simple average).
- Moisture, organic carbon and EC are only collected in the fertilizer step, so the health check appears at step 3 rather than on the soil or crop pages.
- To change thresholds, edit `server/src/services/soilHealth.js`, update `server/test/soilHealth.test.js`, and update the tables here.
