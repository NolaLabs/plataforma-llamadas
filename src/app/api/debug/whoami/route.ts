// Diagnóstico temporal: qué ve el servidor de la sesión actual. NO muestra claves, solo sí/no y errores.
// Borrar cuando todo funcione.
import { authClient, db } from "@/lib/supabase";

const has = (k: string) => Boolean(process.env[k]);
const kind = (v?: string) =>
  !v ? "vacía" : v.startsWith("sb_secret_") ? "secret (nueva)" : v.startsWith("sb_publishable_") ? "publishable (nueva)" : v.startsWith("eyJ") ? "JWT (legacy)" : "formato desconocido";

function jwtRole(v?: string) {
  try {
    if (!v?.startsWith("eyJ")) return null;
    return JSON.parse(Buffer.from(v.split(".")[1], "base64url").toString()).role ?? null;
  } catch {
    return "no se pudo leer";
  }
}

export async function GET() {
  const out: Record<string, unknown> = {};
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  out.variables = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "vacía",
    anon_key: kind(anon) + (jwtRole(anon) ? ` · role=${jwtRole(anon)}` : ""),
    service_key: kind(service) + (jwtRole(service) ? ` · role=${jwtRole(service)}` : ""),
    service_igual_a_anon: anon === service,
    PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL ?? "vacía",
    twilio: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_API_KEY_SID", "TWILIO_API_KEY_SECRET", "TWILIO_CALLER_ID"].map(
      (k) => `${k}: ${has(k) ? "ok" : "FALTA"}`,
    ),
  };

  try {
    const sb = await authClient();
    const { data, error } = await sb.auth.getUser();
    out.sesion = error ? `error: ${error.message}` : data.user ? { email: data.user.email, user_id: data.user.id } : "sin sesión";

    const { data: agents, error: aErr } = await db().from("agents").select("email, role, active, user_id");
    out.lectura_con_service_key = aErr ? `error: ${aErr.message}` : `ok, ${agents?.length ?? 0} comerciales`;
    if (agents && data.user) {
      const me = agents.find((a) => a.user_id === data.user!.id);
      out.mi_ficha = me ? { email: me.email, role: me.role, active: me.active } : "no hay ficha con mi user_id";
      out.fichas = agents.map((a) => ({ email: a.email, role: a.role, user_id_coincide: a.user_id === data.user!.id }));
    }
  } catch (e) {
    out.excepcion = (e as Error).message;
  }
  return Response.json(out);
}
