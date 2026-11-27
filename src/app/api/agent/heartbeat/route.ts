// La consola llama esto cada ~15 s. También cambia estado (available/paused/offline) e in_call.
import { z } from "zod";
import { currentAgent, db } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoHeartbeat } from "@/lib/demo/store";

const Body = z.object({
  status: z.enum(["available", "paused", "offline"]).optional(),
  inCall: z.boolean().optional(),
});

export async function POST(req: Request) {
  const agent = await currentAgent();
  if (!agent) return Response.json({ error: "no autorizado" }, { status: 401 });
  const body = Body.parse(await req.json().catch(() => ({})));
  if (isDemo()) {
    demoHeartbeat(agent.id, body);
    return Response.json({ ok: true });
  }
  const patch: Record<string, unknown> = { last_seen_at: new Date().toISOString() };
  if (body.status) patch.status = body.status;
  if (body.inCall !== undefined) patch.in_call = body.inCall;
  await db().from("agents").update(patch).eq("id", agent.id);
  return Response.json({ ok: true });
}
