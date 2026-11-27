// Marcar una devolución como hecha / cancelada.
import { z } from "zod";
import { currentAgent, db } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoCallbackStatus } from "@/lib/demo/store";

const Body = z.object({ status: z.enum(["hecho", "cancelado", "pendiente"]) });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const agent = await currentAgent();
  if (!agent) return Response.json({ error: "no autorizado" }, { status: 401 });
  const { id } = await params;
  const { status } = Body.parse(await req.json());
  if (isDemo()) {
    demoCallbackStatus(agent, id, status);
    return Response.json({ ok: true });
  }
  let q = db()
    .from("callbacks")
    .update({ status, done_at: status === "pendiente" ? null : new Date().toISOString() })
    .eq("id", id);
  if (agent.role !== "admin") q = q.eq("agent_id", agent.id);
  await q;
  return Response.json({ ok: true });
}
