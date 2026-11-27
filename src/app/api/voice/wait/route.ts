// waitUrl de la cola personal: lo que escucha el cliente mientras espera a su comercial.
import { db } from "@/lib/supabase";
import { readTwilioRequest, twiml, forbidden, VoiceResponse, say } from "@/lib/twilio";
import { loadSettings } from "@/lib/callflow";
import { env } from "@/lib/env";

export async function POST(req: Request) {
  let params: Record<string, string>, query: URLSearchParams;
  try {
    ({ params, query } = await readTwilioRequest(req));
  } catch {
    return forbidden();
  }
  const settings = await loadSettings();
  const vr = new VoiceResponse();
  if (Number(params.QueueTime ?? 0) >= settings.max_hold_s) {
    vr.leave(); // → queue-result con QueueResult=leave → buzón
    return twiml(vr);
  }
  const { data: agent } = await db().from("agents").select("name").eq("id", query.get("agentId")).maybeSingle();
  const first = agent?.name?.split(" ")[0] ?? "tu asesor";
  if (Number(params.QueueTime ?? 0) > 0) say(vr, `Sigues en línea. ${first} te atiende en un momento.`);
  vr.play(env.holdMusicUrl);
  return twiml(vr);
}
