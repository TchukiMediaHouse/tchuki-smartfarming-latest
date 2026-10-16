import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// The app defines its own row types in src/types, so use a loosely typed client here.
//
// VITE_SUPABASE_URL must be the project URL only (e.g. https://xyz.supabase.co),
// without /rest/v1. The Supabase client appends /rest/v1 itself, so if the env
// var already contains it, requests become /rest/v1/rest/v1/... and fail.
// Strip it here defensively so a misconfigured env var cannot break queries.
function normalizeSupabaseUrl(url: string): string {
  return url.replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
}

const SUPABASE_URL = import.meta.env['VITE_SUPABASE_URL'] || process.env['SUPABASE_URL'];
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'] || process.env['SUPABASE_PUBLISHABLE_KEY'];

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  throw new Error('Missing Supabase environment variable(s).');
}

export const supabase = createClient<any>(
  normalizeSupabaseUrl(SUPABASE_URL),
  SUPABASE_PUBLISHABLE_KEY,
) as unknown as SupabaseClient<any, 'public', any>;
