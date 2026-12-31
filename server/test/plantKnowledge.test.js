import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLANT_CROPS,
  PLANT_DISEASE_GUIDES,
  PLANT_DISEASE_LABELS,
  guideCount,
  parsePlantDiseaseLabel,
  plantDiseaseGuide,
} from '../src/services/plantDiseaseKnowledge.js';

describe('plant disease knowledge', () => {
  test('class labels and guides stay in lockstep', () => {
    assert.equal(PLANT_DISEASE_LABELS.length, 76);
    assert.equal(PLANT_DISEASE_LABELS.length, new Set(PLANT_DISEASE_LABELS).size);
    assert.equal(guideCount(), 76);
    assert.equal(PLANT_CROPS.length, 18);
    const missing = PLANT_DISEASE_LABELS.filter((label) => !PLANT_DISEASE_GUIDES[label]);
    assert.deepEqual(missing, []);
    assert.ok(PLANT_CROPS.includes('Bell Pepper'));
    assert.ok(PLANT_CROPS.includes('Sugarcane'));
  });

  test('every guide has symptoms, spread and management with the local-officer consult line', () => {
    for (const label of PLANT_DISEASE_LABELS) {
      const parsed = parsePlantDiseaseLabel(label);
      const guide = plantDiseaseGuide(label);
      assert.ok(parsed, `parse failed for ${label}`);
      assert.ok(guide, `guide missing for ${label}`);
      assert.ok(parsed.crop.length > 1);
      assert.ok(parsed.condition.length > 1);
      assert.ok(guide.conditionType.length > 3, `conditionType missing for ${label}`);
      assert.ok(guide.summary.length > 30, `summary too short for ${label}`);
      assert.ok(Array.isArray(guide.symptoms) && guide.symptoms.length >= 2, `symptoms too few for ${label}`);
      assert.ok(guide.spread.length > 30, `spread too short for ${label}`);
      assert.ok(Array.isArray(guide.management) && guide.management.length >= 3, `management too few for ${label}`);
      if (label.endsWith('___Healthy')) {
        assert.equal(parsed.healthy, true);
        assert.equal(parsed.condition, 'Healthy');
      } else {
        assert.equal(parsed.healthy, false);
        assert.match(guide.management.at(-1), /local agriculture officer/);
      }
    }
  });

  test('healthy and diseased labels parse into readable crop and condition names', () => {
    assert.deepEqual(parsePlantDiseaseLabel('Tomato___Early_Blight'), {
      label: 'Tomato___Early_Blight',
      cropKey: 'Tomato',
      crop: 'Tomato',
      conditionKey: 'Early_Blight',
      condition: 'Early Blight',
      healthy: false,
    });
    const pepper = parsePlantDiseaseLabel('Bell_Pepper___Bacterial_Spot');
    assert.equal(pepper.crop, 'Bell Pepper');
    assert.equal(pepper.condition, 'Bacterial Spot');
    assert.equal(pepper.healthy, false);

    assert.equal(parsePlantDiseaseLabel('Grape___Esca_Black_Measles').condition, 'Esca (Black Measles)');
    assert.equal(parsePlantDiseaseLabel('Orange___Citrus_Greening').condition, 'Citrus Greening (HLB)');
    assert.equal(parsePlantDiseaseLabel('Tomato___Yellow_Leaf_Curl_Virus').condition, 'Yellow Leaf Curl Virus');
    assert.equal(parsePlantDiseaseLabel('Potato___Healthy').healthy, true);
    assert.equal(parsePlantDiseaseLabel('Potato___Healthy').condition, 'Healthy');
  });

  test('malformed or unknown labels are rejected safely', () => {
    assert.equal(parsePlantDiseaseLabel('TomatoEarlyBlight'), null);
    assert.equal(parsePlantDiseaseLabel('___Early_Blight'), null);
    assert.equal(parsePlantDiseaseLabel('Tomato___'), null);
    assert.equal(parsePlantDiseaseLabel('Banana___Panama_Disease'), null);
    assert.equal(parsePlantDiseaseLabel(null), null);
    assert.equal(plantDiseaseGuide('Tomato___Not_A_Real_Class'), null);
  });
});
