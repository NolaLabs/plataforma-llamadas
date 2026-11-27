// Admin: configura automáticamente los webhooks del número de Twilio (TWILIO_CALLER_ID u otro con ?number=).
// Útil porque las cuentas de prueba de Twilio no dejan editar el número desde la consola.
// Uso: abrir /api/admin/setup-twilio estando logueado como admin.
import { currentAgent } from "@/lib/supabase";
import { twilioClient, url } from "@/lib/twilio";
import { env } from "@/lib/env";

export async function GET(req: Request) {
  const me = await currentAgent();
  if (!me || me.role !== "admin") return Response.json({ error: "Solo administradores" }, { status: 403 });

  const target = new URL(req.url).searchParams.get("number") ?? env.twilioCallerId;
  const tw = twilioClient();
  try {
    const numbers = await tw.incomingPhoneNumbers.list({ limit: 50 });
    const found = numbers.find((n) => n.phoneNumber === target);
    if (!found) {
      return Response.json(
        {
          ok: false,
          error: `No encontré ${target} en la cuenta de Twilio`,
          numeros_en_la_cuenta: numbers.map((n) => n.phoneNumber),
        },
        { status: 404 },
      );
    }
    const updated = await tw.incomingPhoneNumbers(found.sid).update({
      voiceUrl: url("/api/voice/incoming"),
      voiceMethod: "POST",
      statusCallback: url("/api/voice/call-status"),
      statusCallbackMethod: "POST",
    });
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
