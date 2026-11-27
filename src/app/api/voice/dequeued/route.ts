// <Queue url>: se ejecuta sobre la llamada del CLIENTE justo antes de conectarlo con su comercial.
import { db } from "@/lib/supabase";
import { readTwilioRequest, twiml, forbidden, VoiceResponse } from "@/lib/twilio";

export async function POST(req: Request) {
  let params: Record<string, string>, query: URLSearchParams;
  try {
    ({ params, query } = await readTwilioRequest(req));
  } catch {
    return forbidden();
  }
  const now = new Date().toISOString();
  const agentId = query.get("agentId")!;
  const { data: call } = await db()
    .from("calls")
    .update({ status: "answered", answered_at: now, agent_id: agentId })
    .eq("twilio_call_sid", params.CallSid)
    .select("id, customer_id")
    .maybeSingle();
  if (call) {
    await db()
      .from("callbacks")
      .update({ status: "hecho", done_call_id: call.id, done_at: now })
      .eq("customer_id", call.customer_id)
      .eq("status", "pendiente");
  }
  return twiml(new VoiceResponse());
}
