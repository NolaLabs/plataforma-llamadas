// Directorio de clientes: el admin ve todos (o los sin asignar); cada comercial ve los suyos.
import { currentAgent, db } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoCustomers } from "@/lib/demo/store";

interface Row {
  id: string;
  phone_e164: string;
  name: string | null;
  vehicle: string | null;
  assigned_agent_id: string | null;
  created_at: string;
  agents: { name: string } | null;
  calls: { started_at: string; status: string; call_notes: { quoted_price: number | null; part_requested: string | null; created_at: string }[] }[];
  callbacks: { status: string }[];
}

export async function GET(req: Request) {
  const me = await currentAgent();
  if (!me) return Response.json({ error: "no autorizado" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const q = sp.get("q");
  if (isDemo()) return Response.json(demoCustomers(me, { q, scope: sp.get("scope") }));

  const scope = me.role === "admin" ? (sp.get("scope") ?? "all") : "mine";
  let query = db()
    .from("customers")
    .select(
      "id, phone_e164, name, vehicle, assigned_agent_id, created_at, agents:assigned_agent_id(name), calls(started_at, status, call_notes(quoted_price, part_requested, created_at)), callbacks(status)",
    )
    .order("created_at", { ascending: false })
    .limit(300);
  if (scope === "mine") query = query.eq("assigned_agent_id", me.id);
  if (scope === "unassigned") query = query.is("assigned_agent_id", null);
  const text = (q ?? "").trim();
  if (text) {
    const digits = text.replace(/\D/g, "");
    const safe = text.replace(/[,()%]/g, " ");
    query = digits.length >= 3 ? query.ilike("phone_e164", `%${digits}%`) : query.or(`name.ilike.%${safe}%,vehicle.ilike.%${safe}%`);
  }
  const [{ data, error }, agents] = await Promise.all([query, db().from("agents").select("id, name").eq("active", true).order("name")]);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const customers = ((data ?? []) as unknown as Row[])
    .map((c) => {
      const calls = [...(c.calls ?? [])].sort((a, b) => b.started_at.localeCompare(a.started_at));
      const priced = calls.flatMap((x) => x.call_notes ?? []).filter((n) => n.quoted_price != null).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      return {
        id: c.id,
        phone_e164: c.phone_e164,
        name: c.name,
        vehicle: c.vehicle,
        assigned_agent_id: c.assigned_agent_id,
        agent_name: c.agents?.name ?? null,
        created_at: c.created_at,
        calls_count: calls.length,
        last_call_at: calls[0]?.started_at ?? null,
        last_status: calls[0]?.status ?? null,
        last_price: priced?.quoted_price ?? null,
        last_part: priced?.part_requested ?? null,
        pending_callback: (c.callbacks ?? []).some((cb) => cb.status === "pendiente"),
      };
    })
    .sort((a, b) => (b.last_call_at ?? b.created_at).localeCompare(a.last_call_at ?? a.created_at));
  return Response.json({ customers, agents: agents.data ?? [], scope });
}
