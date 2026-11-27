// Ajustes de la central (tabla settings, una sola fila) + líneas y equipo para la pantalla de ajustes.
import { z } from "zod";
import { currentAgent, db } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoSaveSettings, demoSettings } from "@/lib/demo/store";

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Patch = z
  .object({
    distribution_mode: z.enum(["simultaneous", "round_robin"]),
    sticky_fallback: z.enum(["next_agent", "voicemail"]),
    ring_timeout_s: z.number().int().min(8).max(60),
    max_hold_s: z.number().int().min(15).max(600),
    presence_ttl_s: z.number().int().min(30).max(300),
    business_hours: z.record(z.enum(["0", "1", "2", "3", "4", "5", "6"]), z.tuple([HHMM, HHMM]).refine(([a, b]) => a < b, "La hora de cierre debe ser después de la de apertura").nullable()),
    welcome_message: z.string().max(400).nullable(),
    after_hours_message: z.string().min(5).max(400),
    no_agents_message: z.string().min(5).max(400),
  })
  .partial();

async function admin() {
  const me = await currentAgent();
  return me && me.role === "admin" ? me : null;
}

export async function GET() {
  if (!(await admin())) return Response.json({ error: "no autorizado" }, { status: 403 });
  if (isDemo()) return Response.json(demoSettings());
  const sb = db();
  const [settings, lines, agents] = await Promise.all([
    sb.from("settings").select("*").eq("id", 1).single(),
    sb.from("business_lines").select("id, label, public_number, virtual_number, campaign").order("label"),
    sb.from("agents").select("id, name, email, role, hold_message, active").order("name"),
  ]);
  if (settings.error) return Response.json({ error: settings.error.message }, { status: 500 });
  return Response.json({ settings: settings.data, lines: lines.data ?? [], agents: agents.data ?? [] });
}

export async function PATCH(req: Request) {
  if (!(await admin())) return Response.json({ error: "no autorizado" }, { status: 403 });
  const parsed = Patch.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Datos no válidos" }, { status: 400 });
  const patch = { ...parsed.data };
  if (patch.welcome_message !== undefined) patch.welcome_message = patch.welcome_message?.trim() || null;
  if (isDemo()) {
    demoSaveSettings(patch);
    return Response.json({ ok: true });
  }
  const { error } = await db().from("settings").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", 1);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}
