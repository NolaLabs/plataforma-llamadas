// Nota post-llamada (y actualiza nombre/vehículo del cliente si se envían).
import { z } from "zod";
import { currentAgent, db } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoSaveNote } from "@/lib/demo/store";

const Body = z.object({
  outcome: z.enum(["venta", "cotizado", "seguimiento", "no_interesado", "equivocado", "otro"]),
  customerName: z.string().max(120).optional(),
  part_requested: z.string().max(300).optional(),
  vehicle: z.string().max(200).optional(),
  quoted_price: z.number().nonnegative().optional(),
  follow_up_at: z.string().datetime({ offset: true }).optional(),
  notes: z.string().max(4000).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const agent = await currentAgent();
  if (!agent) return Response.json({ error: "no autorizado" }, { status: 401 });
  const { id } = await params;
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const b = parsed.data;
  if (isDemo()) {
    return demoSaveNote(agent, id, b) ? Response.json({ ok: true }) : Response.json({ error: "llamada no existe" }, { status: 404 });
  }
  const sb = db();

  // Acepta el id interno (uuid) o el CallSid de Twilio (llamadas salientes desde el navegador)
  const isUuid = /^[0-9a-f-]{36}$/i.test(id);
  const { data: call } = await sb
    .from("calls")
    .select("id, customer_id")
    .eq(isUuid ? "id" : "twilio_call_sid", id)
    .maybeSingle();
  if (!call) return Response.json({ error: "llamada no existe" }, { status: 404 });

  const { customerName, ...note } = b;
  await sb.from("call_notes").insert({ ...note, call_id: call.id, agent_id: agent.id });

  const custPatch: Record<string, unknown> = {};
  if (customerName) custPatch.name = customerName;
  if (b.vehicle) custPatch.vehicle = b.vehicle;
  if (Object.keys(custPatch).length && call.customer_id) {
    await sb.from("customers").update(custPatch).eq("id", call.customer_id);
  }
  if (b.follow_up_at && call.customer_id) {
    await sb.from("callbacks").insert({
      customer_id: call.customer_id,
      agent_id: agent.id,
      source_call_id: call.id,
      reason: "follow_up",
      due_at: b.follow_up_at,
    });
  }
  return Response.json({ ok: true });
}
