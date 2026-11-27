import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "./env";
import { DEMO_AGENT_COOKIE, isDemo } from "./demo/mode";
import { demoAgent } from "./demo/store";

let admin: SupabaseClient | null = null;

/** Cliente con service role: SOLO en el servidor. Salta RLS. */
export function db(): SupabaseClient {
  if (!admin) {
    admin = createClient(env.supabaseUrl, env.supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

/** Cliente ligado a la sesión del usuario (cookies) para saber quién está logueado. */
export async function authClient() {
  const store = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // llamado desde un Server Component: se ignora
        }
      },
    },
  });
}

export interface AgentRow {
  id: string;
  user_id: string | null;
  name: string;
  email: string;
  role: "agent" | "admin";
  status: "available" | "paused" | "offline";
  in_call: boolean;
  last_seen_at: string | null;
  last_assigned_at: string | null;
  hold_message: string | null;
  phone_fallback: string | null;
  active: boolean;
}

/** Comercial de la sesión actual, o null. */
export async function currentAgent(): Promise<AgentRow | null> {
  if (isDemo()) {
    // Modo demostración: sin login; se entra como el comercial elegido en "Ver como" (por defecto, el admin).
    const store = await cookies();
    return demoAgent(store.get(DEMO_AGENT_COOKIE)?.value);
  }
  const sb = await authClient();
  const { data } = await sb.auth.getUser();
  if (!data.user) return null;
  const { data: agent } = await db()
    .from("agents")
    .select("*")
    .eq("user_id", data.user.id)
    .eq("active", true)
    .maybeSingle();
  return (agent as AgentRow) ?? null;
}
