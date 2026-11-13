import { createClient } from "@supabase/supabase-js";
import { supabaseAnonKey, supabaseUrl } from "./supabaseEnv";

const url = supabaseUrl();
const anonKey = supabaseAnonKey();

if (!url || !anonKey) {
  throw new Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY");
}

// The anon key is sent explicitly as the Bearer token so every edge function
// call (verify_jwt = true) carries it, in the browser and in Node scripts.
export const supabase = createClient(url, anonKey, {
  global: { headers: { Authorization: `Bearer ${anonKey}` } },
});
