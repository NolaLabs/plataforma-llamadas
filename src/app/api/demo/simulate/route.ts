// Solo en modo demostración: el teléfono simulado de la consola crea y avanza llamadas de mentira.
import { currentAgent } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoSimulate, type SimulateBody } from "@/lib/demo/store";

export async function POST(req: Request) {
  if (!isDemo()) return new Response("Not found", { status: 404 });
  const me = await currentAgent();
  if (!me) return Response.json({ error: "no autorizado" }, { status: 401 });
  const body = (await req.json()) as SimulateBody;
  return Response.json(demoSimulate(me, body));
}
