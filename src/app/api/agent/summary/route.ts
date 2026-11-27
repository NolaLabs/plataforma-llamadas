// Datos de la consola: clientes esperándome, llamadas por devolver y mis números del día.
import { currentAgent, db } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoSummary } from "@/lib/demo/store";

export async function GET() {
  const agent = await currentAgent();
  if (!agent) return Response.json({ error: "no autorizado" }, { status: 401 });
  if (isDemo()) return Response.json(demoSummary(agent));
  const sb = db();
  const since = new Date();
  since.setHours(since.getHours() - 24);

  const [queued, callbacks, today] = await Promise.all([
    sb
      .from("calls")
      .select("id, started_at, customers(phone_e164, name)")
      .eq("agent_id", agent.id)
      .eq("status", "queued")
      .order("started_at"),
    sb
      .from("callbacks")
      .select("id, reason, due_at, created_at, customers(id, phone_e164, name, vehicle), calls:source_call_id(voicemail_url)")
      .eq("agent_id", agent.id)
      .eq("status", "pendiente")
      .order("created_at"),
    sb
      .from("calls")
      .select("id, status, direction, started_at, duration_seconds, customers(phone_e164, name)")
      .eq("agent_id", agent.id)
      .gte("started_at", since.toISOString())
      .order("started_at", { ascending: false })
      .limit(50),
  ]);

  return Response.json({
    agent: { id: agent.id, name: agent.name, role: agent.role, status: agent.status },
    queued: queued.data ?? [],
    callbacks: callbacks.data ?? [],
    recent: today.data ?? [],
  });
}
