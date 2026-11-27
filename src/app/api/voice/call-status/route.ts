// "Call status changes" del número virtual: cierre de la llamada padre.
import { db } from "@/lib/supabase";
import { readTwilioRequest, forbidden } from "@/lib/twilio";
import { createCallback } from "@/lib/callflow";

export async function POST(req: Request) {
  let params: Record<string, string>;
  try {
    ({ params } = await readTwilioRequest(req));
  } catch {
    return forbidden();
  }
  if (params.CallStatus !== "completed" && params.CallStatus !== "no-answer" && params.CallStatus !== "busy" && params.CallStatus !== "canceled" && params.CallStatus !== "failed") {
    return new Response(null, { status: 204 });
  }
  const sb = db();
  const { data: call } = await sb
    .from("calls")
    .select("id, status, customer_id, agent_id")
    .eq("twilio_call_sid", params.CallSid)
    .maybeSingle();
  if (!call) return new Response(null, { status: 204 });

  const patch: Record<string, unknown> = {
    ended_at: new Date().toISOString(),
    duration_seconds: Number(params.CallDuration ?? 0),
  };
  if (call.status === "answered") patch.status = "completed";
  if (call.status === "ringing" || call.status === "queued") {
    // Colgó antes de que alguien contestara
    patch.status = "missed";
    if (call.customer_id) await createCallback(call.customer_id, call.agent_id, call.id, "missed");
  }
  await sb.from("calls").update(patch).eq("id", call.id);
  return new Response(null, { status: 204 });
}
