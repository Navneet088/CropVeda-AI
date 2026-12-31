-- CropVeda AI schema (PostgreSQL 14+)
-- Safe to run more than once. Apply with: npm run db:setup
-- Tables: users, user_sessions, analyses, weather_daily_history, plant_disease_scans,
-- mandi_price_cache and usage_counters.

-- ---------------------------------------------------------------------------
-- Application tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY,
    email VARCHAR(254) NOT NULL,
    password_hash TEXT,
    full_name VARCHAR(120) NOT NULL,
    avatar_url TEXT,
    google_sub VARCHAR(255) UNIQUE,
    location VARCHAR(120),
    farm_name VARCHAR(120),
    preferred_language VARCHAR(10) NOT NULL DEFAULT 'en-IN',
    farm_context JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT users_email_lowercase CHECK (email = lower(email))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users (email);

-- Server-side sessions (connect-pg-simple)
CREATE TABLE IF NOT EXISTS user_sessions (
    sid VARCHAR NOT NULL PRIMARY KEY,
    sess JSON NOT NULL,
    expire TIMESTAMP(6) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_expire ON user_sessions (expire);

CREATE TABLE IF NOT EXISTS analyses (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(16) NOT NULL DEFAULT 'draft',
    soil_result JSONB,
    soil_explanation JSONB,
    crop_inputs JSONB,
    crop_result JSONB,
    crop_explanation JSONB,
    fertilizer_inputs JSONB,
    fertilizer_result JSONB,
    fertilizer_explanation JSONB,
    health_score NUMERIC(5, 2),
    health_status VARCHAR(20),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    CONSTRAINT analyses_status_check CHECK (status IN ('draft', 'complete'))
);

CREATE INDEX IF NOT EXISTS idx_analyses_user_created ON analyses (user_id, created_at DESC);

-- Daily weather log for the saved farm location (one row per user, location and local day).
CREATE TABLE IF NOT EXISTS weather_daily_history (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    location_key TEXT NOT NULL,
    observed_date DATE NOT NULL,
    location_name VARCHAR(160) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    min_temp_c DOUBLE PRECISION,
    max_temp_c DOUBLE PRECISION,
    avg_humidity DOUBLE PRECISION,
    precipitation_mm DOUBLE PRECISION,
    max_wind_kmh DOUBLE PRECISION,
    max_uv DOUBLE PRECISION,
    max_precip_probability DOUBLE PRECISION,
    condition_type VARCHAR(64),
    condition_text VARCHAR(200),
    sunrise TIMESTAMPTZ,
    sunset TIMESTAMPTZ,
    source VARCHAR(32) NOT NULL DEFAULT 'google_weather',
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT weather_daily_history_unique UNIQUE (user_id, location_key, observed_date)
);

CREATE INDEX IF NOT EXISTS idx_weather_daily_history_user_date
    ON weather_daily_history (user_id, observed_date DESC);

-- Plant leaf scans. Results and field notes only: leaf photos live in the
-- runtime cache and are never written to the database.
CREATE TABLE IF NOT EXISTS plant_disease_scans (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label VARCHAR(120) NOT NULL,
    crop VARCHAR(80) NOT NULL,
    condition VARCHAR(120) NOT NULL,
    healthy BOOLEAN NOT NULL DEFAULT FALSE,
    confidence DOUBLE PRECISION NOT NULL,
    predictions JSONB NOT NULL DEFAULT '[]'::jsonb,
    explanation JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT plant_disease_scans_confidence_check CHECK (confidence >= 0 AND confidence <= 1)
);

CREATE INDEX IF NOT EXISTS idx_plant_disease_scans_user_created
    ON plant_disease_scans (user_id, created_at DESC);

-- Shared cache for CEDA Agmarknet mandi prices (one row per state + catalog item,
-- plus small metadata keys for the feed anchor and upstream quota). Prices are
-- public data, so rows are not tied to a user; only the server reads this table.
CREATE TABLE IF NOT EXISTS mandi_price_cache (
    cache_key TEXT PRIMARY KEY,
    payload JSONB NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mandi_price_cache_expires
    ON mandi_price_cache (expires_at);

-- Shared daily feature budgets and login-failure counters (UTC day).
-- The application role only needs SELECT/INSERT/UPDATE/DELETE on this table.
CREATE TABLE IF NOT EXISTS usage_counters (
    bucket TEXT NOT NULL,
    day DATE NOT NULL,
    count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (bucket, day)
);

CREATE INDEX IF NOT EXISTS idx_usage_counters_day ON usage_counters (day);
