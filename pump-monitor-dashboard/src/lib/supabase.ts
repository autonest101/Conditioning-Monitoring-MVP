/**
 * Central Supabase entry — same client as `supabaseClient.ts`.
 * Use this path for new code; `supabaseClient` remains for backward compatibility.
 */
export {
  supabase,
  supabaseProjectUrl,
  supabaseAnonKeyPublic,
  edgeFunctionUrl,
} from "./supabaseClient";
