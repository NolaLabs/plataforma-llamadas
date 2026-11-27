// Panel admin: métricas por comercial en un rango + llamadas + devoluciones pendientes.
import { currentAgent, db } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoOverview } from "@/lib/demo/store";

export async function GET(req: Request) {
  const me = await currentAgent();
  if (!me || me.role !== "admin") return Response.json({ error: "no autorizado" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  // por defecto: hoy (hora Bogotá, UTC-5)
  const from = sp.get("from") ?? new Date(new Date().setUTCHours(5, 0, 0, 0)).toISOString();
  const to = sp.get("to") ?? new Date().toISOString();
  if (isDemo()) return Response.json(demoOverview(from, to));
  const sb = db();

  const [agents, calls, attempts, callbacks, notes] = await Promise.all([
    sb.from("agents").select("id, name, role, status, in_call, last_seen_at").eq("active", true).order("name"),
    sb
      .from("calls")
      .select("id, direction, status, routing_reason, started_at, duration_seconds, agent_id, customer_id, voicemail_url, customers(phone_e164, name), agents(name), business_lines(label)")
      .gte("started_at", from)
      .lte("started_at", to)
      .order("started_at", { ascending: false })
      .limit(500),
    sb.from("call_attempts").select("agent_id, result, single_ring").gte("created_at", from).lte("created_at", to),
    sb
      .from("callbacks")
      .select("id, agent_id, reason, created_at, due_at, customers(phone_e164, name), agents(name)")
      .eq("status", "pendiente")
      .order("created_at"),
    sb.from("call_notes").select("agent_id, outcome").gte("created_at", from).lte("created_at", to),
  ]);

  const stats = (agents.data ?? []).map((a) => {
    const myCalls = (calls.data ?? []).filter((c) => c.agent_id === a.id);
    const myAttempts = (attempts.data ?? []).filter((x) => x.agent_id === a.id);
    return {
      ...a,
      inbound_answered: myCalls.filter((c) => c.direction === "inbound" && ["answered", "completed"].includes(c.status)).length,
      outbound: myCalls.filter((c) => c.direction === "outbound").length,
      missed: myAttempts.filter((x) => x.result === "no_answer" && x.single_ring).length,
      held: myAttempts.filter((x) => x.result === "held").length,
      pending_callbacks: (callbacks.data ?? []).filter((c) => c.agent_id === a.id).length,
      sales: (notes.data ?? []).filter((n) => n.agent_id === a.id && n.outcome === "venta").length,
      talk_seconds: myCalls.reduce((s, c) => s + (c.duration_seconds ?? 0), 0),
    };
  });

  const all = calls.data ?? [];
  return Response.json({
    range: { from, to },
    totals: {
      inbound: all.filter((c) => c.direction === "inbound").length,
      answered: all.filter((c) => ["answered", "completed"].includes(c.status)).length,
      lost: all.filter((c) => ["missed", "abandoned", "voicemail"].includes(c.status)).length,
      pending_callbacks: (callbacks.data ?? []).length,
    },
    stats,
    calls: all,
    callbacks: callbacks.data ?? [],
  });
}
