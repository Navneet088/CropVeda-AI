import { z } from 'zod';
import { SUPPORTED_LANGUAGES } from './config.js';
import { CATEGORICAL_OPTIONS } from './services/options.js';
import { MANDI_MIN_DATE, MANDI_STATE_IDS, isValidMandiDate } from './services/mandiCatalog.js';

const COMMON_PASSWORDS = new Set([
  'password1234', '1234567890', 'qwerty12345', 'letmein1234', 'welcome12345',
  'admin12345', 'iloveyou123', 'cropveda123', 'password12345',
]);

const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);
const passwordSchema = z.string().min(10, 'Password must be at least 10 characters.').max(128, 'Password must be at most 128 characters.');
const newPasswordSchema = passwordSchema
  .refine((value) => /[A-Za-z]/.test(value) && /[0-9]/.test(value), 'Password must include at least one letter and one number.')
  .refine((value) => !COMMON_PASSWORDS.has(value.toLowerCase()), 'Choose a less common password.');

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.').max(120, 'Name must be at most 120 characters.'),
  email: emailSchema,
  password: newPasswordSchema,
}).strict();

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(128),
  newPassword: newPasswordSchema,
}).strict();

export const deleteAccountSchema = z.object({
  password: z.string().max(128).optional(),
  confirm: z.literal('DELETE', { message: 'Type DELETE to confirm account deletion.' }),
}).strict();

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(128),
}).strict();

export const googleSchema = z.object({
  credential: z.string().min(20, 'Google credential is missing.').max(4096),
}).strict();

const optionalNullableText = (max, label) => z
  .union([z.string().trim().max(max, `${label} must be at most ${max} characters.`), z.null()])
  .transform((value) => (value === '' ? null : value))
  .optional();

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.').max(120, 'Name must be at most 120 characters.').optional(),
  location: optionalNullableText(120, 'Location'),
  farmName: optionalNullableText(120, 'Farm name'),
  preferredLanguage: z.enum(SUPPORTED_LANGUAGES, { message: 'Choose a supported language.' }).optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: 'Provide at least one field to update.',
});

const inRange = (min, max, label) => z.number({ message: `${label} must be a number.` })
  .finite(`${label} must be a valid number.`)
  .min(min, `${label} must be at least ${min}.`)
  .max(max, `${label} must be at most ${max}.`);

export const cropInputsSchema = z.object({
  nitrogen: inRange(0, 1000, 'Nitrogen'),
  phosphorus: inRange(0, 1000, 'Phosphorus'),
  potassium: inRange(0, 1000, 'Potassium'),
  temperature: inRange(-20, 60, 'Temperature'),
  humidity: inRange(0, 100, 'Humidity'),
  ph: inRange(0, 14, 'pH'),
  rainfall: inRange(0, 10000, 'Rainfall'),
}).strict();

const category = (values, label) => z.enum(values, { message: `Choose a valid ${label}.` });

export const fertilizerInputsSchema = z.object({
  soilType: category(CATEGORICAL_OPTIONS.soilType, 'soil type'),
  soilPh: inRange(0, 14, 'Soil pH'),
  moisture: inRange(0, 100, 'Moisture'),
  organicCarbon: inRange(0, 100, 'Organic carbon'),
  electricalConductivity: inRange(0, 100, 'Electrical conductivity'),
  nitrogen: inRange(0, 1000, 'Nitrogen'),
  phosphorus: inRange(0, 1000, 'Phosphorus'),
  potassium: inRange(0, 1000, 'Potassium'),
  temperature: inRange(-20, 60, 'Temperature'),
  humidity: inRange(0, 100, 'Humidity'),
  rainfall: inRange(0, 10000, 'Rainfall'),
  cropType: category(CATEGORICAL_OPTIONS.cropType, 'crop type'),
  growthStage: category(CATEGORICAL_OPTIONS.growthStage, 'growth stage'),
  season: category(CATEGORICAL_OPTIONS.season, 'season'),
  irrigationType: category(CATEGORICAL_OPTIONS.irrigationType, 'irrigation type'),
  previousCrop: category(CATEGORICAL_OPTIONS.previousCrop, 'previous crop'),
  region: category(CATEGORICAL_OPTIONS.region, 'region'),
  fertilizerUsedLastSeason: inRange(0, 10000, 'Fertilizer used last season'),
  yieldLastSeason: inRange(0, 100000, 'Yield last season'),
}).strict();

export const voiceSchema = z.object({
  language: z.enum(SUPPORTED_LANGUAGES, { message: 'Choose a supported language.' }).optional(),
}).strict();

const placeText = (max, label) => z
  .string({ message: `${label} is required.` })
  .trim()
  .min(2, `${label} is too short.`)
  .max(max, `${label} is too long.`)
  .regex(/^[\p{L}\p{N}\s.,'()\-/]+$/u, `${label} has unsupported characters.`);

export const weatherSearchQuerySchema = z.object({
  q: placeText(80, 'Search text'),
}).strict();

export const weatherLocationSchema = z.object({
  name: placeText(160, 'Location name'),
  latitude: z.number({ message: 'Latitude must be a number.' })
    .finite('Latitude must be a valid number.')
    .min(-90, 'Latitude must be between -90 and 90.')
    .max(90, 'Latitude must be between -90 and 90.'),
  longitude: z.number({ message: 'Longitude must be a number.' })
    .finite('Longitude must be a valid number.')
    .min(-180, 'Longitude must be between -180 and 180.')
    .max(180, 'Longitude must be between -180 and 180.'),
  timezone: z.string().trim().max(64, 'Timezone name is too long.').optional().nullable(),
}).strict();

const mandiDateQuerySchema = z.preprocess(
  (value) => (value === undefined || value === '' ? undefined : value),
  z.string({ message: 'Choose a valid date.' })
    .refine((value) => isValidMandiDate(value) && value >= MANDI_MIN_DATE, 'Choose a valid date.')
    .optional(),
);

export const mandiOverviewQuerySchema = z.object({
  state: z.preprocess(
    (value) => {
      if (value === undefined || value === '') return 0;
      if (typeof value === 'string' && /^\d{1,2}$/.test(value)) return Number(value);
      return value;
    },
    z.number({ message: 'Choose a valid state.' })
      .int('Choose a valid state.')
      .refine((value) => MANDI_STATE_IDS.has(value), 'Choose a valid Indian state or union territory.'),
  ),
  date: mandiDateQuerySchema,
}).strict();

export function formatZodError(error) {
  const fields = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_form';
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}
