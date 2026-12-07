// Only public connection settings. Authorization is enforced by Postgres RLS.
export const supabaseConfig = {
  url: import.meta.env?.VITE_SUPABASE_URL || 'https://flujtgatnpqhfgxfdzxx.supabase.co',
  publishableKey: import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_SF1nvfQ0BUHeEQURw3Fb8Q_6Y78lNVr',
}
