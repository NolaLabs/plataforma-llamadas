// Solo en modo demostración: "Ver como" otro comercial (cambia la cookie de sesión de la demo).
import { cookies } from "next/headers";
import { DEMO_AGENT_COOKIE, isDemo } from "@/lib/demo/mode";

export async function POST(req: Request) {
  if (!isDemo()) return new Response("Not found", { status: 404 });
  const { agentId } = (await req.json()) as { agentId: string };
  (await cookies()).set(DEMO_AGENT_COOKIE, agentId, { path: "/", sameSite: "lax", httpOnly: true });
  return Response.json({ ok: true });
}
