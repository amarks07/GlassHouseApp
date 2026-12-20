import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

/**
 * The Supabase project comes from the build's environment (.env, or EAS environment
 * variables). Both values are public by design: what a signed-in user can read and write is
 * decided by row-level security in supabase/migrations. Never put the service_role key here.
 * Without them the app works as before, with no sign-in.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const accountsEnabled = url !== '' && key !== '';

export const supabase: SupabaseClient | null = accountsEnabled
  ? createClient(url, key, {
      auth: {
        // web keeps the session in localStorage (Supabase's default)
        ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

// Refresh the session only while the app is in front (Supabase's guidance for React Native).
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
