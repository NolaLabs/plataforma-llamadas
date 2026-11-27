// Admin: configura automáticamente los webhooks del número de Twilio (TWILIO_CALLER_ID u otro con ?number=).
// Útil porque las cuentas de prueba de Twilio no dejan editar el número desde la consola.
// Uso: abrir /api/admin/setup-twilio estando logueado como admin.
//      /api/admin/setup-twilio?buy=1  → si la cuenta no tiene números, intenta comprar uno de EE. UU. con voz
//      (en cuentas de prueba, Twilio permite un número) y lo deja configurado.
import { currentAgent } from "@/lib/supabase";
import { twilioClient, url } from "@/lib/twilio";
import { env } from "@/lib/env";

export async function GET(req: Request) {
  const me = await currentAgent();
  if (!me || me.role !== "admin") return Response.json({ error: "Solo administradores" }, { status: 403 });

  const sp = new URL(req.url).searchParams;
  const target = sp.get("number") ?? env.twilioCallerId;
  const tw = twilioClient();
  const hooks = {
    voiceUrl: url("/api/voice/incoming"),
    voiceMethod: "POST" as const,
    statusCallback: url("/api/voice/call-status"),
    statusCallbackMethod: "POST" as const,
  };
  try {
    if (sp.get("buy") === "1") {
      const existing = await tw.incomingPhoneNumbers.list({ limit: 5 });
      if (existing.length) {
        return Response.json({ ok: false, error: "La cuenta ya tiene números; no compro otro", numeros_en_la_cuenta: existing.map((n) => n.phoneNumber) });
      }
      const available = await tw.availablePhoneNumbers("US").local.list({ voiceEnabled: true, limit: 1 });
      if (!available.length) return Response.json({ ok: false, error: "Twilio no ofreció números disponibles" }, { status: 404 });
      const bought = await tw.incomingPhoneNumbers.create({ phoneNumber: available[0].phoneNumber, ...hooks });
      return Response.json({
        ok: true,
        comprado: bought.phoneNumber,
        siguiente_paso: `Poner TWILIO_CALLER_ID=${bought.phoneNumber} en Vercel y hacer Redeploy`,
        llamada_entrante: bought.voiceUrl,
        estado_llamada: bought.statusCallback,
      });
    }
    const numbers = await tw.incomingPhoneNumbers.list({ limit: 50 });
    const found = numbers.find((n) => n.phoneNumber === target);
    if (!found) {
      return Response.json(
        {
          ok: false,
          error: `No encontré ${target} en la cuenta de Twilio`,
          numeros_en_la_cuenta: numbers.map((n) => n.phoneNumber),
          sugerencia: numbers.length ? undefined : "Abre /api/admin/setup-twilio?buy=1 para intentar obtener un número",
        },
        { status: 404 },
      );
    }
    const updated = await tw.incomingPhoneNumbers(found.sid).update(hooks);
    return Response.json({
      ok: true,
      numero: updated.phoneNumber,
      llamada_entrante: updated.voiceUrl,
      estado_llamada: updated.statusCallback,
    });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
