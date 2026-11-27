// Admin: reasignar un cliente a otro comercial (o liberarlo con agentId = null).
import { z } from "zod";
import { currentAgent, db } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoReassign } from "@/lib/demo/store";

const Body = z.object({ agentId: z.string().uuid().nullable() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentAgent();
  if (!me || me.role !== "admin") return Response.json({ error: "no autorizado" }, { status: 403 });
  const { id } = await params;
  const { agentId } = Body.parse(await req.json());
  if (isDemo()) {
    demoReassign(id, agentId);
    return Response.json({ ok: true });
  }
  await db()
    .from("customers")
    .update({ assigned_agent_id: agentId, assigned_at: agentId ? new Date().toISOString() : null })
    .eq("id", id);
  return Response.json({ ok: true });
}
