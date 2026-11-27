// Ficha del cliente + historial (para el popup de llamada entrante).
import { currentAgent, db } from "@/lib/supabase";
import { toE164 } from "@/lib/phone";
import { isDemo } from "@/lib/demo/mode";
import { demoLookup } from "@/lib/demo/store";

export async function GET(req: Request) {
  const agent = await currentAgent();
  if (!agent) return Response.json({ error: "no autorizado" }, { status: 401 });
  if (isDemo()) return Response.json(demoLookup(new URL(req.url).searchParams.get("phone")));
  const phone = toE164(new URL(req.url).searchParams.get("phone"));
  if (!phone) return Response.json({ customer: null, history: [] });
  const sb = db();
  const { data: customer } = await sb
    .from("customers")
    .select("id, phone_e164, name, vehicle, notes, assigned_agent_id, assigned_at, created_at, agents:assigned_agent_id(name)")
    .eq("phone_e164", phone)
    .maybeSingle();
  if (!customer) return Response.json({ customer: null, history: [] });
  const { data: history } = await sb
    .from("calls")
    .select(
      "id, direction, status, started_at, duration_seconds, agents(name), call_notes(outcome, part_requested, vehicle, quoted_price, follow_up_at, notes, created_at)",
    )
    .eq("customer_id", customer.id)
    .order("started_at", { ascending: false })
    .limit(15);
  return Response.json({ customer, history: history ?? [] });
}
