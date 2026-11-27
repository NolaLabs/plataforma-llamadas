// Admin: cambia el mensaje de espera de un comercial ("Hola, soy Laura, estoy en otra llamada…").
import { z } from "zod";
import { currentAgent, db } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoSaveAgent } from "@/lib/demo/store";

const Body = z.object({ hold_message: z.string().max(400).nullable() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentAgent();
  if (!me || me.role !== "admin") return Response.json({ error: "no autorizado" }, { status: 403 });
  const { id } = await params;
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "Mensaje no válido" }, { status: 400 });
  const hold_message = parsed.data.hold_message?.trim() || null;
  if (isDemo()) {
    demoSaveAgent(id, { hold_message });
    return Response.json({ ok: true });
  }
  const { error } = await db().from("agents").update({ hold_message }).eq("id", id);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}
