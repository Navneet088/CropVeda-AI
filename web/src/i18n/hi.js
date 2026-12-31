import common from './hi/common.js';
import shell from './hi/shell.js';
import publicPages from './hi/public.js';
import overview from './hi/overview.js';
import fertilizer from './hi/fertilizer.js';
import plant from './hi/plant.js';
import weather from './hi/weather.js';
import mandi from './hi/mandi.js';
import records from './hi/records.js';
import security from './hi/security.js';

// Source strings from the interface are the keys; Hindi values live in the
// domain files under ./hi/. Later files win on accidental duplicates, so the
// check-i18n script fails the build on duplicate keys.
const dictionary = {
  ...common,
  ...shell,
  ...publicPages,
  ...overview,
  ...fertilizer,
  ...plant,
  ...weather,
  ...mandi,
  ...records,
  ...security,
};

export const hiDictionary = dictionary;
export default dictionary;
