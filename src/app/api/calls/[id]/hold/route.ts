// Botón "Poner en espera" del popup: saca la llamada del timbrado y la mete a MI cola con mi mensaje.
import { currentAgent, db } from "@/lib/supabase";
import { twilioClient, url } from "@/lib/twilio";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const agent = await currentAgent();
  if (!agent) return Response.json({ error: "no autorizado" }, { status: 401 });
  const { id } = await params;
  const { data: call } = await db().from("calls").select("twilio_call_sid").eq("id", id).single();
  if (!call?.twilio_call_sid) return Response.json({ error: "llamada no existe" }, { status: 404 });
  await twilioClient()
    .calls(call.twilio_call_sid)
    .update({ url: url("/api/voice/hold", { callId: id, agentId: agent.id }), method: "POST" });
  return Response.json({ ok: true });
}
