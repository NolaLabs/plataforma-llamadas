// Admin: configura automáticamente los webhooks del número de Twilio (TWILIO_CALLER_ID u otro con ?number=).
// Útil porque las cuentas de prueba de Twilio no dejan editar el número desde la consola.
// Uso: abrir /api/admin/setup-twilio estando logueado como admin.
//      /api/admin/setup-twilio?buy=1  → si la cuenta no tiene números, intenta comprar uno de EE. UU. con voz
//      (en cuentas de prueba, Twilio permite un número) y lo deja configurado.
//      /api/admin/setup-twilio?verify=3001234567 → Twilio llama a ese celular; se marca el código que muestra
//      esta página (necesario en cuentas de prueba antes de comprar y para poder llamar a ese número).
//      /api/admin/setup-twilio?verified=1 → lista los celulares ya verificados
import { currentAgent } from "@/lib/supabase";
import { twilioClient, url } from "@/lib/twilio";
import { env } from "@/lib/env";
import { toE164 } from "@/lib/phone";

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
    const toVerify = sp.get("verify");
    if (toVerify) {
      const phone = toE164(toVerify);
      if (!phone) return Response.json({ ok: false, error: "Número inválido" }, { status: 400 });
      const v = await tw.validationRequests.create({ phoneNumber: phone, friendlyName: me.name });
      return Response.json({
        ok: true,
        codigo: v.validationCode,
        instrucciones: `Twilio va a llamar a ${phone} en unos segundos. Contesta y marca el código ${v.validationCode} en el teclado del celular. Luego abre ?verified=1 para confirmar.`,
      });
    }
    if (sp.get("verified") === "1") {
      const ids = await tw.outgoingCallerIds.list({ limit: 20 });
      return Response.json({ ok: true, verificados: ids.map((i) => i.phoneNumber) });
    }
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
