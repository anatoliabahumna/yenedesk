function normalized(value) {
  return String(value || '').trim().toLowerCase();
}

function usePostgresDataBackend(env = process.env) {
  const configured = normalized(env.DATA_BACKEND);
  if (configured) return configured === 'postgres' || configured === 'supabase';
  return normalized(env.NODE_ENV) === 'production'
    && normalized(env.AUTH_PROVIDER) === 'supabase'
    && Boolean(String(env.DATABASE_URL || '').trim());
}

module.exports = {
  usePostgresDataBackend,
};
