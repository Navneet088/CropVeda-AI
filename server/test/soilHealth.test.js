import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { checkSoilHealth, DEFICIENCY_ADVICE } from '../src/services/soilHealth.js';

const IDEAL = {
  nitrogen: 600,
  phosphorus: 40,
  potassium: 300,
  ph: 6.8,
  organicCarbon: 1.2,
  moisture: 50,
  electricalConductivity: 1,
};

const ALL_MODERATE = {
  nitrogen: 400,
  phosphorus: 20,
  potassium: 200,
  ph: 5.7,
  organicCarbon: 0.6,
  moisture: 25,
  electricalConductivity: 3,
};

const ALL_POOR = {
  nitrogen: 100,
  phosphorus: 5,
  potassium: 50,
  ph: 4.5,
  organicCarbon: 0.2,
  moisture: 10,
  electricalConductivity: 5,
};

describe('checkSoilHealth', () => {
  test('a field with every parameter in range scores 100 and Excellent', () => {
    const health = checkSoilHealth(IDEAL);
    assert.equal(health.score, 100);
    assert.equal(health.status, 'Excellent');
    assert.deepEqual(health.deficiencies, []);
    assert.equal(health.recommendations.length, 1);
    assert.match(health.recommendations[0], /Maintain current soil management/);
    assert.equal(health.parameters.nitrogen.status, 'High');
    assert.equal(health.parameters.potassium.status, 'High');
    assert.equal(health.parameters.organicCarbon.status, 'High');
    assert.equal(health.parameters.ph.status, 'Optimal');
    assert.equal(health.parameters.moisture.status, 'Optimal');
    assert.equal(health.parameters.electricalConductivity.status, 'Normal');
  });

  test('moderate values score 75 each and are not reported as deficiencies', () => {
    const health = checkSoilHealth(ALL_MODERATE);
    assert.equal(health.score, 75);
    assert.equal(health.status, 'Good');
    assert.deepEqual(health.deficiencies, []);
    for (const parameter of Object.values(health.parameters)) {
      assert.equal(parameter.score, 75);
    }
    assert.equal(health.parameters.nitrogen.status, 'Medium');
    assert.equal(health.parameters.ph.status, 'Moderate');
    assert.equal(health.parameters.moisture.status, 'Moderate');
    assert.equal(health.parameters.electricalConductivity.status, 'Moderate');
  });

  test('poor values flag all seven deficiencies with advice and a Poor rating', () => {
    const health = checkSoilHealth(ALL_POOR);
    assert.equal(health.score, 40);
    assert.equal(health.status, 'Poor');
    assert.equal(health.deficiencies.length, 7);
    assert.deepEqual(
      health.deficiencies.map((item) => item.key),
      ['nitrogen', 'phosphorus', 'potassium', 'organicCarbon', 'ph', 'moisture', 'electricalConductivity'],
    );
    for (const item of health.deficiencies) {
      assert.equal(item.score, 40);
      assert.equal(item.advice, DEFICIENCY_ADVICE[item.key]);
      assert.ok(item.label.length > 0);
    }
    assert.equal(health.parameters.electricalConductivity.status, 'High');
    assert.equal(health.parameters.ph.status, 'Poor');
    assert.equal(health.recommendations.length, 7);
  });

  test('status thresholds follow the Excellent / Good / Moderate / Poor bands', () => {
    // 2 parameters at 100 and 5 at 40 -> 400 / 7 = 57.14 -> Moderate.
    const moderate = checkSoilHealth({
      ...ALL_POOR,
      phosphorus: 40,
      electricalConductivity: 1,
    });
    assert.equal(moderate.score, 57.14);
    assert.equal(moderate.status, 'Moderate');
    assert.equal(moderate.deficiencies.length, 5);

    // 1 parameter at 100 and 6 at 40 -> 340 / 7 = 48.57 -> Poor.
    const poor = checkSoilHealth({ ...ALL_POOR, electricalConductivity: 1 });
    assert.equal(poor.score, 48.57);
    assert.equal(poor.status, 'Poor');

    // 5 at 75 and 2 at 100 -> 575 / 7 = 82.14 -> Excellent.
    const excellent = checkSoilHealth({
      ...ALL_MODERATE,
      phosphorus: 40,
      electricalConductivity: 1,
    });
    assert.equal(excellent.score, 82.14);
    assert.equal(excellent.status, 'Excellent');

    // 5 at 75 and 2 at 40 -> 455 / 7 = 65 -> Good boundary.
    const good = checkSoilHealth({
      ...ALL_MODERATE,
      nitrogen: 100,
      phosphorus: 5,
    });
    assert.equal(good.score, 65);
    assert.equal(good.status, 'Good');
  });

  test('ordered nutrient boundaries (N, P, K, organic carbon)', () => {
    const score = (patch) => checkSoilHealth({ ...IDEAL, ...patch }).parameters;

    assert.equal(score({ nitrogen: 0 }).nitrogen.score, 40);
    assert.equal(score({ nitrogen: 279.99 }).nitrogen.score, 40);
    assert.equal(score({ nitrogen: 280 }).nitrogen.score, 75);
    assert.equal(score({ nitrogen: 560 }).nitrogen.score, 75);
    assert.equal(score({ nitrogen: 560.01 }).nitrogen.score, 100);

    assert.equal(score({ phosphorus: 9.99 }).phosphorus.score, 40);
    assert.equal(score({ phosphorus: 10 }).phosphorus.score, 75);
    assert.equal(score({ phosphorus: 25 }).phosphorus.score, 75);
    assert.equal(score({ phosphorus: 25.01 }).phosphorus.score, 100);

    assert.equal(score({ potassium: 119.99 }).potassium.score, 40);
    assert.equal(score({ potassium: 120 }).potassium.score, 75);
    assert.equal(score({ potassium: 280 }).potassium.score, 75);
    assert.equal(score({ potassium: 280.01 }).potassium.score, 100);

    assert.equal(score({ organicCarbon: 0.49 }).organicCarbon.score, 40);
    assert.equal(score({ organicCarbon: 0.5 }).organicCarbon.score, 75);
    assert.equal(score({ organicCarbon: 0.75 }).organicCarbon.score, 75);
    assert.equal(score({ organicCarbon: 0.76 }).organicCarbon.score, 100);
  });

  test('pH, moisture and salinity boundaries', () => {
    const score = (patch) => checkSoilHealth({ ...IDEAL, ...patch }).parameters;

    assert.equal(score({ ph: 6 }).ph.status, 'Optimal');
    assert.equal(score({ ph: 7.5 }).ph.status, 'Optimal');
    assert.equal(score({ ph: 5.5 }).ph.status, 'Moderate');
    assert.equal(score({ ph: 5.99 }).ph.status, 'Moderate');
    assert.equal(score({ ph: 7.51 }).ph.status, 'Moderate');
    assert.equal(score({ ph: 8 }).ph.status, 'Moderate');
    assert.equal(score({ ph: 5.49 }).ph.status, 'Poor');
    assert.equal(score({ ph: 8.01 }).ph.status, 'Poor');

    assert.equal(score({ moisture: 30 }).moisture.status, 'Optimal');
    assert.equal(score({ moisture: 70 }).moisture.status, 'Optimal');
    assert.equal(score({ moisture: 20 }).moisture.status, 'Moderate');
    assert.equal(score({ moisture: 80 }).moisture.status, 'Moderate');
    assert.equal(score({ moisture: 19.99 }).moisture.status, 'Poor');
    assert.equal(score({ moisture: 80.01 }).moisture.status, 'Poor');

    assert.equal(score({ electricalConductivity: 0 }).electricalConductivity.status, 'Normal');
    assert.equal(score({ electricalConductivity: 2 }).electricalConductivity.status, 'Normal');
    assert.equal(score({ electricalConductivity: 2.01 }).electricalConductivity.status, 'Moderate');
    assert.equal(score({ electricalConductivity: 4 }).electricalConductivity.status, 'Moderate');
    assert.equal(score({ electricalConductivity: 4.01 }).electricalConductivity.status, 'High');
    assert.equal(score({ electricalConductivity: 4.01 }).electricalConductivity.score, 40);
  });

  test('high salinity is flagged as a deficiency while high N, P, K are not', () => {
    const health = checkSoilHealth({ ...IDEAL, electricalConductivity: 6 });
    assert.deepEqual(health.deficiencies.map((item) => item.key), ['electricalConductivity']);
    assert.equal(health.deficiencies[0].status, 'High');
    assert.equal(health.score, 91.43);
    assert.equal(health.status, 'Excellent');
  });

  test('values are rounded to two decimals', () => {
    const health = checkSoilHealth({ ...IDEAL, nitrogen: 90.456, ph: 6.734, organicCarbon: 0.704 });
    assert.equal(health.parameters.nitrogen.value, 90.46);
    assert.equal(health.parameters.ph.value, 6.73);
    assert.equal(health.parameters.organicCarbon.value, 0.7);
  });
});
