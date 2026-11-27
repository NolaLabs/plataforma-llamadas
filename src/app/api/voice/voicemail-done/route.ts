// "action" del <Record>: guarda la URL del mensaje de voz.
import { db } from "@/lib/supabase";
import { readTwilioRequest, twiml, forbidden, VoiceResponse, say } from "@/lib/twilio";

export async function POST(req: Request) {
  let params: Record<string, string>, query: URLSearchParams;
  try {
    ({ params, query } = await readTwilioRequest(req));
  } catch {
    return forbidden();
  }
  if (params.RecordingUrl && Number(params.RecordingDuration ?? 0) > 1) {
    await db().from("calls").update({ voicemail_url: params.RecordingUrl }).eq("id", query.get("callId"));
  }
  const vr = new VoiceResponse();
  say(vr, "Gracias, te devolvemos la llamada pronto.");
  vr.hangup();
  return twiml(vr);
}
