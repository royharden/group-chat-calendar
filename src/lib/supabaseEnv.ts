// import.meta.env exists in the browser/Vite; Node scripts fall back to process.env.
// This module must not create a client or throw: callers decide the local path.

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
const procEnv = typeof process !== "undefined" ? (process.env as Record<string, string | undefined>) : {};

export function supabaseUrl(): string | undefined {
  return env.VITE_SUPABASE_URL ?? procEnv.VITE_SUPABASE_URL;
}

export function supabaseAnonKey(): string | undefined {
  return env.VITE_SUPABASE_ANON_KEY ?? procEnv.VITE_SUPABASE_ANON_KEY;
}

export function supabaseConfigured(): boolean {
  return Boolean(supabaseUrl() && supabaseAnonKey());
}
