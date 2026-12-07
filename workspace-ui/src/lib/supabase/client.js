import { createClient } from '@supabase/supabase-js'
import { supabaseConfig } from './config.js'

export const supabase = createClient(supabaseConfig.url, supabaseConfig.publishableKey, {
  auth: { storageKey: 'vos.supabase.session', flowType: 'pkce' },
})

export async function signInWithEmail(email) {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: new URL('practice.html', location.href).href },
  })
  if (error) throw error
}
export async function verifyEmailCode(email, token) {
  const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
  if (error) throw error
}
export async function signOut() {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}
