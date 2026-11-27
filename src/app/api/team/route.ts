// El equipo con su color y su estado: lo usa la barra lateral para mostrar quién está conectado.
import { currentAgent } from "@/lib/supabase";
import { teamRoster } from "@/lib/team-server";

export async function GET() {
  const agent = await currentAgent();
  if (!agent) return Response.json({ error: "no autorizado" }, { status: 401 });
  return Response.json(await teamRoster());
}
