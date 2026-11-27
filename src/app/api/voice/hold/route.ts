// TwiML al que se redirige una llamada cuando el comercial pulsa "Poner en espera".
import { db } from "@/lib/supabase";
import { readTwilioRequest, twiml, forbidden, VoiceResponse } from "@/lib/twilio";
import { enqueueForAgent } from "@/lib/callflow";

export async function POST(req: Request) {
  let query: URLSearchParams;
  try {
    ({ query } = await readTwilioRequest(req));
  } catch {
    return forbidden();
  }
  const { data: agent } = await db()
    .from("agents")
    .select("id, name, hold_message")
    .eq("id", query.get("agentId"))
    .single();
  const vr = new VoiceResponse();
  if (agent) await enqueueForAgent(vr, query.get("callId")!, agent, "agent_hold");
  return twiml(vr);
}
