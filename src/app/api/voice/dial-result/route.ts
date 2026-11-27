// "action" del <Dial>: se ejecuta cuando termina el intento de timbrar a uno o varios comerciales.
import { db } from "@/lib/supabase";
import { readTwilioRequest, twiml, forbidden, VoiceResponse } from "@/lib/twilio";
import { loadCallCtx, routeCall, splitIds } from "@/lib/callflow";

export async function POST(req: Request) {
  let params: Record<string, string>, query: URLSearchParams;
  try {
    ({ params, query } = await readTwilioRequest(req));
  } catch {
    return forbidden();
  }
  const callId = query.get("callId")!;
  const rung = splitIds(query.get("rung"));
  const tried = [...splitIds(query.get("tried")), ...rung];

  // Contestada y ya terminó la conversación → colgar
  if (params.DialCallStatus === "completed" || params.DialCallStatus === "answered") {
    const vr = new VoiceResponse();
    vr.hangup();
    return twiml(vr);
  }

  // Nadie contestó: registrar intentos fallidos y decidir el siguiente paso
  if (rung.length) {
    await db()
      .from("call_attempts")
      .insert(rung.map((agentId) => ({ call_id: callId, agent_id: agentId, result: "no_answer", single_ring: rung.length === 1 })));
  }

  const ctx = await loadCallCtx(callId, tried);
  if (!ctx) {
    const vr = new VoiceResponse();
    vr.hangup();
    return twiml(vr);
  }
  return twiml(await routeCall(ctx));
}
