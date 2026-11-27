// statusCallback de cada <Client>: sabemos QUÉ comercial contestó y cuándo colgó.
import { db } from "@/lib/supabase";
import { readTwilioRequest, forbidden } from "@/lib/twilio";

export async function POST(req: Request) {
  let params: Record<string, string>, query: URLSearchParams;
  try {
    ({ params, query } = await readTwilioRequest(req));
  } catch {
    return forbidden();
  }
  const callId = query.get("callId")!;
  const agentId = query.get("agentId")!;
  const single = query.get("single") === "1";
  const sb = db();
  const now = new Date().toISOString();

  if (params.CallStatus === "in-progress") {
    await sb.from("agents").update({ in_call: true, last_assigned_at: now }).eq("id", agentId);
    const { data: call } = await sb
      .from("calls")
      .update({ status: "answered", agent_id: agentId, answered_at: now })
      .eq("id", callId)
      .select("customer_id")
      .single();
    await sb.from("call_attempts").insert({ call_id: callId, agent_id: agentId, result: "answered", single_ring: single });
    // Primer comercial que atiende al cliente → queda asignado
    if (call?.customer_id) {
      await sb
        .from("customers")
        .update({ assigned_agent_id: agentId, assigned_at: now })
        .eq("id", call.customer_id)
        .is("assigned_agent_id", null);
      // Si tenía una devolución pendiente, se marca hecha
      await sb
        .from("callbacks")
        .update({ status: "hecho", done_call_id: callId, done_at: now })
        .eq("customer_id", call.customer_id)
        .eq("status", "pendiente");
    }
  } else if (params.CallStatus === "completed") {
    // Solo libera al comercial si la pierna sí se contestó (duración > 0)
    if (Number(params.CallDuration ?? 0) > 0) {
      await sb.from("agents").update({ in_call: false }).eq("id", agentId);
    }
  }
  return new Response(null, { status: 204 });
}
