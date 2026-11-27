/**
 * Lógica de ruteo de llamadas — función pura, sin dependencias externas.
 * Toda decisión de "a quién le suena" sale de aquí. Ver docs/RUTEO.md.
 */

export type DistributionMode = "simultaneous" | "round_robin";
export type StickyFallback = "next_agent" | "voicemail";

export interface AgentState {
  id: string;
  status: "available" | "paused" | "offline";
  inCall: boolean;
  lastSeenAt: Date | null;
  lastAssignedAt: Date | null;
}

export interface RoutingSettings {
  distributionMode: DistributionMode;
  stickyFallback: StickyFallback;
  ringTimeoutS: number;
  presenceTtlS: number;
  timezone: string;
  /** "0".."6" (0 = domingo) → ["HH:MM","HH:MM"] o null (cerrado) */
  businessHours: Record<string, [string, string] | null>;
}

export interface RoutingInput {
  assignedAgentId: string | null;
  agents: AgentState[];
  settings: RoutingSettings;
  now: Date;
  /** Comerciales a los que ya les sonó esta llamada sin contestar */
  tried: string[];
}

export type RoutingDecision =
  | { kind: "ring"; agentIds: string[]; reason: "sticky" | "new" | "fallback"; timeoutS: number }
  | { kind: "hold"; agentId: string; reason: "sticky_busy" }
  | {
      kind: "voicemail";
      reason: "after_hours" | "no_agents" | "exhausted";
      callbackAgentId: string | null;
    };

export function isOnline(a: AgentState, now: Date, ttlS: number): boolean {
  if (a.status !== "available" || !a.lastSeenAt) return false;
  return now.getTime() - a.lastSeenAt.getTime() <= ttlS * 1000;
}

/** Hora local "HH:MM" y día (0-6) en la zona horaria dada. */
export function localDayAndTime(now: Date, timezone: string): { day: number; hhmm: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return { day: days.indexOf(get("weekday")), hhmm: `${get("hour")}:${get("minute")}` };
}

export function isOpen(now: Date, s: Pick<RoutingSettings, "timezone" | "businessHours">): boolean {
  const { day, hhmm } = localDayAndTime(now, s.timezone);
  const range = s.businessHours[String(day)];
  if (!range) return false;
  return hhmm >= range[0] && hhmm < range[1];
}

export function decideRouting(input: RoutingInput): RoutingDecision {
  const { assignedAgentId, agents, settings, now, tried } = input;
  const timeoutS = settings.ringTimeoutS;

  if (!isOpen(now, settings)) {
    return { kind: "voicemail", reason: "after_hours", callbackAgentId: assignedAgentId };
  }

  const online = (a: AgentState) => isOnline(a, now, settings.presenceTtlS);

  // 1) Cliente conocido → su comercial
  let reason: "new" | "fallback" = "new";
  if (assignedAgentId) {
    const assigned = agents.find((a) => a.id === assignedAgentId);
    const alreadyTried = tried.includes(assignedAgentId);
    if (assigned && !alreadyTried && online(assigned)) {
      if (!assigned.inCall) {
        return { kind: "ring", agentIds: [assigned.id], reason: "sticky", timeoutS };
      }
      return { kind: "hold", agentId: assigned.id, reason: "sticky_busy" };
    }
    // Su comercial no está o no contestó
    if (settings.stickyFallback === "voicemail") {
      return {
        kind: "voicemail",
        reason: alreadyTried ? "exhausted" : "no_agents",
        callbackAgentId: assignedAgentId,
      };
    }
    reason = "fallback";
  }

  // 2) Cliente nuevo (o respaldo) → reparto
  const candidates = agents
    .filter((a) => online(a) && !a.inCall && !tried.includes(a.id))
    .sort((a, b) => (a.lastAssignedAt?.getTime() ?? 0) - (b.lastAssignedAt?.getTime() ?? 0));

  const triedOthers = tried.some((id) => id !== assignedAgentId);
  if (candidates.length === 0 || (settings.distributionMode === "simultaneous" && triedOthers)) {
    return {
      kind: "voicemail",
      reason: tried.length > 0 ? "exhausted" : "no_agents",
      callbackAgentId: assignedAgentId,
    };
  }

  if (settings.distributionMode === "simultaneous") {
    return { kind: "ring", agentIds: candidates.map((a) => a.id), reason, timeoutS };
  }
  return { kind: "ring", agentIds: [candidates[0].id], reason, timeoutS };
}
