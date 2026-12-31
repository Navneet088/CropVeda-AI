export const USER_COLUMNS = `
  id, email, password_hash, full_name, avatar_url, google_sub, location, farm_name,
  preferred_language, farm_context, created_at, updated_at
`;

export function publicUser(row) {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    avatarUrl: row.avatar_url || null,
    location: row.location || null,
    farmName: row.farm_name || null,
    preferredLanguage: row.preferred_language || 'en-IN',
    farmContext: row.farm_context && typeof row.farm_context === 'object' ? row.farm_context : {},
    googleLinked: Boolean(row.google_sub),
    hasPassword: Boolean(row.password_hash),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}
