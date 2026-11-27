/**
 * Orquesta una llamada entrante: carga estado de BD → decideRouting() → TwiML + efectos en BD.
 * Lo usan /api/voice/incoming, /api/voice/dial-result y /api/voice/queue-result.
 */
import { db, type AgentRow } from "./supabase";
import { decideRouting, type RoutingDecision, type RoutingSettings } from "./routing";
import { VoiceResponse, agentIdentity, queueName, say, url } from "./twilio";
import { env } from "./env";

export interface SettingsRow {
  distribution_mode: "simultaneous" | "round_robin";
  sticky_fallback: "next_agent" | "voicemail";
  ring_timeout_s: number;
  max_hold_s: number;
  presence_ttl_s: number;
  timezone: string;
  business_hours: Record<string, [string, string] | null>;
  welcome_message: string | null;
  after_hours_message: string;
  no_agents_message: string;
}

export async function loadSettings(): Promise<SettingsRow> {
  const { data, error } = await db().from("settings").select("*").eq("id", 1).single();
  if (error) throw error;
  return data as SettingsRow;
}

export function toRoutingSettings(s: SettingsRow): RoutingSettings {
  return {
    distributionMode: s.distribution_mode,
    stickyFallback: s.sticky_fallback,
    ringTimeoutS: s.ring_timeout_s,
    presenceTtlS: s.presence_ttl_s,
    timezone: s.timezone,
    businessHours: s.business_hours,
  };
}

export async function loadAgents(): Promise<AgentRow[]> {
  const { data, error } = await db().from("agents").select("*").eq("active", true);
  if (error) throw error;
  return data as AgentRow[];
}

export function holdMessage(agent: Pick<AgentRow, "name" | "hold_message">): string {
  return (
    agent.hold_message ??
    `Hola, un gusto atenderte. Soy ${agent.name.split(" ")[0]}. En este momento estoy en otra llamada, en un momento estaré contigo. Por favor no cuelgues.`
  );
}

interface CallCtx {
  callId: string;
  customerId: string;
  customerPhone: string;
  assignedAgentId: string | null;
  tried: string[];
}

/** Decide y construye el TwiML para el paso actual de la llamada. */
export async function routeCall(ctx: CallCtx, opts: { greet?: boolean } = {}) {
  const [settings, agents] = await Promise.all([loadSettings(), loadAgents()]);
  const decision = decideRouting({
    assignedAgentId: ctx.assignedAgentId,
    agents: agents.map((a) => ({
      id: a.id,
      status: a.status,
      inCall: a.in_call,
      lastSeenAt: a.last_seen_at ? new Date(a.last_seen_at) : null,
      lastAssignedAt: a.last_assigned_at ? new Date(a.last_assigned_at) : null,
    })),
    settings: toRoutingSettings(settings),
    now: new Date(),
    tried: ctx.tried,
  });

  const vr = new VoiceResponse();
  if (opts.greet && settings.welcome_message && decision.kind === "ring") say(vr, settings.welcome_message);
  await applyDecision(vr, decision, ctx, settings, agents);
  return vr;
}

async function applyDecision(
  vr: InstanceType<typeof VoiceResponse>,
  d: RoutingDecision,
  ctx: CallCtx,
  settings: SettingsRow,
  agents: AgentRow[],
) {
  const sb = db();

  if (d.kind === "ring") {
    await sb.from("calls").update({ status: "ringing", routing_reason: d.reason }).eq("id", ctx.callId);
    const dial = vr.dial({
      timeout: d.timeoutS,
      answerOnBridge: true,
      action: url("/api/voice/dial-result", {
        callId: ctx.callId,
        rung: d.agentIds.join(","),
        tried: ctx.tried.join(","),
      }),
    });
    for (const agentId of d.agentIds) {
      const c = dial.client(
        {
          statusCallback: url("/api/voice/agent-event", {
            callId: ctx.callId,
            agentId,
            single: d.agentIds.length === 1 ? "1" : "0",
          }),
          statusCallbackEvent: ["answered", "completed"],
        },
      );
      c.identity(agentIdentity(agentId));
      c.parameter({ name: "callId", value: ctx.callId });
      c.parameter({ name: "customerPhone", value: ctx.customerPhone });
      c.parameter({ name: "reason", value: d.reason });
    }
    return;
  }

  if (d.kind === "hold") {
    const agent = agents.find((a) => a.id === d.agentId)!;
    await enqueueForAgent(vr, ctx.callId, agent, d.reason);
    return;
  }

  // Buzón de voz + tarea de devolver llamada
  const status = "voicemail";
  await sb.from("calls").update({ status, routing_reason: d.reason, agent_id: d.callbackAgentId }).eq("id", ctx.callId);
  await createCallback(ctx.customerId, d.callbackAgentId, ctx.callId, d.reason === "after_hours" ? "after_hours" : "voicemail");
  say(vr, d.reason === "after_hours" ? settings.after_hours_message : settings.no_agents_message);
  vr.record({
    maxLength: 120,
    playBeep: true,
    action: url("/api/voice/voicemail-done", { callId: ctx.callId }),
  });
  vr.hangup();
}

/** Pone la llamada en la cola personal del comercial con su mensaje. */
export async function enqueueForAgent(
  vr: InstanceType<typeof VoiceResponse>,
  callId: string,
  agent: Pick<AgentRow, "id" | "name" | "hold_message">,
  reason: string,
) {
  await db()
    .from("calls")
    .update({ status: "queued", agent_id: agent.id, routing_reason: reason })
    .eq("id", callId);
  await db().from("call_attempts").insert({ call_id: callId, agent_id: agent.id, result: "held" });
  say(vr, holdMessage(agent));
  vr.enqueue(
    {
      waitUrl: url("/api/voice/wait", { agentId: agent.id }),
      action: url("/api/voice/queue-result", { callId, agentId: agent.id }),
    },
    queueName(agent.id),
  );
}

export async function createCallback(
  customerId: string,
  agentId: string | null,
  sourceCallId: string,
  reason: string,
) {
  // Evita duplicar: si ya hay una pendiente para este cliente, no crea otra
  const { data: existing } = await db()
    .from("callbacks")
    .select("id")
    .eq("customer_id", customerId)
    .eq("status", "pendiente")
    .maybeSingle();
  if (existing) return;
  await db().from("callbacks").insert({
    customer_id: customerId,
    agent_id: agentId,
    source_call_id: sourceCallId,
    reason,
  });
}

/** Carga el contexto de una llamada existente por su id. */
export async function loadCallCtx(callId: string, tried: string[]): Promise<CallCtx | null> {
  const { data: call } = await db()
    .from("calls")
    .select("id, customer_id, customers(phone_e164, assigned_agent_id)")
    .eq("id", callId)
    .maybeSingle();
  if (!call) return null;
  const cust = call.customers as unknown as { phone_e164: string; assigned_agent_id: string | null };
  return {
    callId: call.id,
    customerId: call.customer_id,
    customerPhone: cust.phone_e164,
    assignedAgentId: cust.assigned_agent_id,
    tried,
  };
}

export function splitIds(v: string | null): string[] {
  return (v ?? "").split(",").filter(Boolean);
}

export { env };
