// "Devolver llamada" / "Llamar": el servidor llama primero al navegador del comercial y,
// cuando contesta (automático), marca al cliente mostrando el número del negocio.
import { z } from "zod";
import { currentAgent, db } from "@/lib/supabase";
import { twilioClient, url, agentIdentity } from "@/lib/twilio";
import { toE164 } from "@/lib/phone";
import { env } from "@/lib/env";

const Body = z.object({ phone: z.string().min(7), callbackId: z.string().uuid().optional() });

export async function POST(req: Request) {
  const agent = await currentAgent();
  if (!agent) return Response.json({ error: "no autorizado" }, { status: 401 });
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: "datos inválidos" }, { status: 400 });
  const to = toE164(parsed.data.phone);
  if (!to) return Response.json({ error: "número inválido" }, { status: 400 });

  const sb = db();
  const now = new Date().toISOString();
  const { data: customer } = await sb
    .from("customers")
    .upsert({ phone_e164: to }, { onConflict: "phone_e164" })
    .select("id, assigned_agent_id")
    .single();
  const { data: call, error } = await sb
    .from("calls")
    .insert({
      direction: "outbound",
      customer_id: customer?.id,
      from_number: env.twilioCallerId,
      to_number: to,
      agent_id: agent.id,
      status: "answered",
      answered_at: now,
    })
    .select("id")
    .single();
  if (error) throw error;

  const created = await twilioClient().calls.create({
    to: `client:${agentIdentity(agent.id)}`,
    from: env.twilioCallerId,
    url: url("/api/voice/agent-leg", { mode: "call", agentId: agent.id, to }),
    statusCallback: url("/api/voice/call-status"),
    statusCallbackEvent: ["completed"],
  });
  await sb.from("calls").update({ twilio_call_sid: created.sid }).eq("id", call.id);

  if (customer && !customer.assigned_agent_id) {
    await sb.from("customers").update({ assigned_agent_id: agent.id, assigned_at: now }).eq("id", customer.id);
  }
  if (parsed.data.callbackId) {
    await sb
      .from("callbacks")
      .update({ status: "hecho", done_call_id: call.id, done_at: now })
      .eq("id", parsed.data.callbackId);
  }
  return Response.json({ callId: call.id, phone: to });
}
