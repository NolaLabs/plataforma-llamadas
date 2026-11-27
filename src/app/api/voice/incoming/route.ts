// Webhook "A call comes in" del número virtual. Primer punto de entrada de toda llamada.
import { db } from "@/lib/supabase";
import { toE164 } from "@/lib/phone";
import { readTwilioRequest, twiml, forbidden, VoiceResponse, say } from "@/lib/twilio";
import { routeCall } from "@/lib/callflow";

export async function POST(req: Request) {
  let params: Record<string, string>;
  try {
    ({ params } = await readTwilioRequest(req));
  } catch {
    return forbidden();
  }
  const sb = db();
  const from = toE164(params.From);
  const to = toE164(params.To);

  if (!from) {
    // Sin caller ID no podemos asignar; se reparte como cliente nuevo sin guardar
    const vr = new VoiceResponse();
    say(vr, "Lo sentimos, no pudimos identificar tu número. Por favor intenta de nuevo.");
    return twiml(vr);
  }

  // Cliente (crear si no existe)
  const { data: customer, error: cErr } = await sb
    .from("customers")
    .upsert({ phone_e164: from }, { onConflict: "phone_e164", ignoreDuplicates: false })
    .select("id, phone_e164, assigned_agent_id")
    .single();
  if (cErr) throw cErr;

  const { data: line } = await sb.from("business_lines").select("id").eq("virtual_number", to).maybeSingle();

  const { data: call, error } = await sb
    .from("calls")
    .upsert(
      {
        twilio_call_sid: params.CallSid,
        direction: "inbound",
        customer_id: customer.id,
        line_id: line?.id ?? null,
        from_number: from,
        to_number: to,
      },
      { onConflict: "twilio_call_sid" },
    )
    .select("id")
    .single();
  if (error) throw error;

  const vr = await routeCall(
    {
      callId: call.id,
      customerId: customer.id,
      customerPhone: from,
      assignedAgentId: customer.assigned_agent_id,
      tried: [],
    },
    { greet: true },
  );
  return twiml(vr);
}
