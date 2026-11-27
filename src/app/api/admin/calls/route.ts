// Historial de llamadas con filtros (rango de fechas, comercial, estado, línea, búsqueda).
import { currentAgent, db } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoCalls } from "@/lib/demo/store";

const MAX_RANGE_MS = 62 * 86_400_000;

export async function GET(req: Request) {
  const me = await currentAgent();
  if (!me || me.role !== "admin") return Response.json({ error: "no autorizado" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const from = sp.get("from");
  const to = sp.get("to");
  if (!from || !to || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to)) || Date.parse(to) - Date.parse(from) > MAX_RANGE_MS) {
    return Response.json({ error: "Rango de fechas no válido (máximo 62 días)." }, { status: 400 });
  }
  const f = { from, to, agentId: sp.get("agent"), status: sp.get("status"), lineId: sp.get("line"), q: sp.get("q") };
  if (isDemo()) return Response.json(demoCalls(f));

  const sb = db();
  let query = sb
    .from("calls")
    .select(
      "id, direction, status, routing_reason, started_at, duration_seconds, agent_id, customer_id, voicemail_url, customers!inner(phone_e164, name, vehicle), agents(name), business_lines(label), call_notes(outcome, quoted_price, part_requested)",
    )
    .gte("started_at", from)
    .lte("started_at", to)
    .order("started_at", { ascending: false })
    .limit(1000);
  if (f.agentId === "none") query = query.is("agent_id", null);
  else if (f.agentId) query = query.eq("agent_id", f.agentId);
  if (f.lineId) query = query.eq("line_id", f.lineId);
  if (f.status === "contestadas") query = query.eq("direction", "inbound").in("status", ["answered", "completed"]);
  else if (f.status === "perdidas") query = query.in("status", ["missed", "abandoned", "voicemail"]);
  else if (f.status === "salientes") query = query.eq("direction", "outbound");
  else if (f.status) query = query.eq("status", f.status);
  const text = (f.q ?? "").trim();
  if (text) {
    const digits = text.replace(/\D/g, "");
    query = digits.length >= 3 ? query.ilike("customers.phone_e164", `%${digits}%`) : query.ilike("customers.name", `%${text.replace(/[,()%]/g, " ")}%`);
  }
  const [calls, agents, lines] = await Promise.all([
    query,
    sb.from("agents").select("id, name").eq("active", true).order("name"),
    sb.from("business_lines").select("id, label").order("label"),
  ]);
  if (calls.error) return Response.json({ error: calls.error.message }, { status: 500 });
  return Response.json({ calls: calls.data ?? [], agents: agents.data ?? [], lines: lines.data ?? [] });
}
