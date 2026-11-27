// "Atender siguiente": el servidor llama al navegador del comercial y lo conecta con su cola.
import { currentAgent, db } from "@/lib/supabase";
import { twilioClient, url, agentIdentity } from "@/lib/twilio";
import { env } from "@/lib/env";

export async function POST() {
  const agent = await currentAgent();
  if (!agent) return Response.json({ error: "no autorizado" }, { status: 401 });
  const { data: next } = await db()
    .from("calls")
    .select("id, customers(phone_e164)")
    .eq("agent_id", agent.id)
    .eq("status", "queued")
    .order("started_at")
    .limit(1)
    .maybeSingle();
  if (!next) return Response.json({ error: "No hay clientes en espera" }, { status: 404 });

  await twilioClient().calls.create({
    to: `client:${agentIdentity(agent.id)}`,
    from: env.twilioCallerId,
    url: url("/api/voice/agent-leg", { mode: "dequeue", agentId: agent.id }),
  });
  const phone = (next.customers as unknown as { phone_e164: string } | null)?.phone_e164 ?? "";
  return Response.json({ callId: next.id, phone });
}
