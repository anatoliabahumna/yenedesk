function normalized(value) {
  return String(value || '').trim().toLowerCase();
}

function configuredDataBackend(env = process.env) {
  return normalized(env.DATA_BACKEND);
}

function usePostgresDataBackend(env = process.env) {
  const configured = configuredDataBackend(env);
  if (configured) return configured === 'postgres' || configured === 'supabase';
  return normalized(env.NODE_ENV) === 'production'
    && normalized(env.AUTH_PROVIDER) === 'supabase'
    && Boolean(String(env.DATABASE_URL || '').trim());
}

function assertCloudDataModeSafety(env = process.env) {
  const configured = configuredDataBackend(env);
  if (configured && !['postgres', 'supabase'].includes(configured)) {
    throw new Error('DATA_BACKEND must be postgres or supabase for public cloud mode.');
  }

  const productionSupabase = normalized(env.NODE_ENV) === 'production'
    && normalized(env.AUTH_PROVIDER) === 'supabase';
  const explicitPostgres = ['postgres', 'supabase'].includes(configured);
  const databaseUrl = String(env.DATABASE_URL || '').trim();

  if ((productionSupabase || explicitPostgres) && !databaseUrl) {
    throw new Error('DATABASE_URL is required; production Supabase/cloud mode must not fall back to SQLite.');
  }

  if (productionSupabase && !usePostgresDataBackend(env)) {
    throw new Error('Production Supabase/cloud mode must use the Postgres data backend.');
  }
}

module.exports = {
  assertCloudDataModeSafety,
  configuredDataBackend,
  usePostgresDataBackend,
};
