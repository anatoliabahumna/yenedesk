import { createClient } from '@supabase/supabase-js'
import { publicConfigValue, runtimeConfig } from './runtime-config'

export const supabaseUrl = publicConfigValue('supabaseUrl', 'VITE_SUPABASE_URL')
export const supabasePublishableKey =
  publicConfigValue('supabasePublishableKey', 'VITE_SUPABASE_PUBLISHABLE_KEY') ||
  publicConfigValue('supabaseAnonKey', 'VITE_SUPABASE_ANON_KEY')
export const turnstileSiteKey = publicConfigValue('turnstileSiteKey', 'VITE_TURNSTILE_SITE_KEY')
export const publicRuntimeConfig = runtimeConfig()

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null
