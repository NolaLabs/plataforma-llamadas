// "action" del <Enqueue>: el cliente salió de la cola (lo atendieron, se cansó o venció el tiempo).
import { db } from "@/lib/supabase";
import { readTwilioRequest, twiml, forbidden, VoiceResponse, say } from "@/lib/twilio";
import { createCallback, loadSettings, loadCallCtx } from "@/lib/callflow";
import { url } from "@/lib/twilio";

export async function POST(req: Request) {
  let params: Record<string, string>, query: URLSearchParams;
  try {
    ({ params, query } = await readTwilioRequest(req));
  } catch {
    return forbidden();
  }
  const callId = query.get("callId")!;
  const agentId = query.get("agentId")!;
  const vr = new VoiceResponse();

  if (params.QueueResult === "bridged") {
    vr.hangup();
    return twiml(vr);
  }

  const ctx = await loadCallCtx(callId, []);
  if (!ctx) {
    vr.hangup();
    return twiml(vr);
  }

  if (params.QueueResult === "hangup") {
    // El cliente colgó esperando → tarea para su comercial
    await db().from("calls").update({ status: "abandoned" }).eq("id", callId);
    await createCallback(ctx.customerId, agentId, callId, "missed");
    return twiml(vr);
  }

  // leave / error / system-shutdown → buzón para su comercial
  const settings = await loadSettings();
  await db().from("calls").update({ status: "voicemail" }).eq("id", callId);
  await createCallback(ctx.customerId, agentId, callId, "voicemail");
  say(vr, settings.no_agents_message);
  vr.record({ maxLength: 120, playBeep: true, action: url("/api/voice/voicemail-done", { callId }) });
  vr.hangup();
  return twiml(vr);
}
