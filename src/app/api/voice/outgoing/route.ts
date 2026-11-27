// Voice URL de la TwiML App: llamadas que INICIA el comercial desde el navegador.
//  - action=dequeue → atender al siguiente cliente que lo espera en su cola
//  - action=call&To=+57... (&callbackId=) → devolver una llamada
import { db } from "@/lib/supabase";
import { toE164 } from "@/lib/phone";
import { readTwilioRequest, twiml, forbidden, VoiceResponse, say, url, queueName } from "@/lib/twilio";
import { env } from "@/lib/env";

export async function POST(req: Request) {
  let params: Record<string, string>;
  try {
    ({ params } = await readTwilioRequest(req));
  } catch {
    return forbidden();
  }
  const sb = db();
  const identity = (params.From ?? "").replace("client:", "");
  const { data: agents } = await sb.from("agents").select("id").eq("active", true);
  const agent = agents?.find((a) => `agent_${a.id.replace(/-/g, "")}` === identity);
  const vr = new VoiceResponse();
  if (!agent) {
    say(vr, "Usuario no autorizado.");
    return twiml(vr);
  }

  if (params.action === "dequeue") {
    const dial = vr.dial();
    dial.queue({ url: url("/api/voice/dequeued", { agentId: agent.id }) }, queueName(agent.id));
    return twiml(vr);
  }

  const to = toE164(params.To);
  if (!to) {
    say(vr, "Número inválido.");
    return twiml(vr);
  }
  const { data: customer } = await sb
    .from("customers")
    .upsert({ phone_e164: to }, { onConflict: "phone_e164" })
    .select("id, assigned_agent_id")
    .single();
  const now = new Date().toISOString();
  const { data: call } = await sb
    .from("calls")
    .insert({
      twilio_call_sid: params.CallSid,
      direction: "outbound",
      customer_id: customer?.id,
      from_number: env.twilioCallerId,
      to_number: to,
      agent_id: agent.id,
      status: "answered",
      answered_at: now,
    })
    .select("id")
    .single();
  if (customer && !customer.assigned_agent_id) {
    await sb.from("customers").update({ assigned_agent_id: agent.id, assigned_at: now }).eq("id", customer.id);
  }
  if (params.callbackId) {
    await sb
      .from("callbacks")
      .update({ status: "hecho", done_call_id: call?.id, done_at: now })
      .eq("id", params.callbackId);
  }
  vr.dial({ callerId: env.twilioCallerId }, to);
  return twiml(vr);
}
