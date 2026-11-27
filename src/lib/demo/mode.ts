/**
 * Modo demostración: la plataforma corre sin Supabase ni Twilio, con datos de ejemplo en memoria
 * y un teléfono simulado. Sirve para desarrollar en local y para mostrarle la plataforma al cliente.
 *
 * Se enciende solo con DEMO_MODE=true y NUNCA en producción de Vercel, aunque alguien deje la
 * variable puesta: en demo no hay login y cualquiera entra como cualquier comercial.
 */
export function isDemo(): boolean {
  return process.env.DEMO_MODE === "true" && process.env.VERCEL_ENV !== "production";
}

export const DEMO_AGENT_COOKIE = "demo_agent";
