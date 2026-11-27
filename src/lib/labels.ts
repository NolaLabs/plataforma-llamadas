/**
 * Nombres que ve la gente para los valores que guarda la base. Un solo lugar para que la consola,
 * el panel y el historial digan lo mismo.
 */

export type Tone = "go" | "busy" | "hold" | "stop" | "neutral" | "tag";

export const OUTCOMES = [
  { value: "venta", label: "Venta", tone: "go" },
  { value: "cotizado", label: "Cotizado", tone: "busy" },
  { value: "seguimiento", label: "Seguimiento", tone: "hold" },
  { value: "no_interesado", label: "No le interesó", tone: "neutral" },
  { value: "equivocado", label: "Número equivocado", tone: "neutral" },
  { value: "otro", label: "Otro", tone: "neutral" },
] as const satisfies readonly { value: string; label: string; tone: Tone }[];

export type Outcome = (typeof OUTCOMES)[number]["value"];

export function outcomeOf(value: string | null | undefined) {
  return OUTCOMES.find((o) => o.value === value) ?? { value: value ?? "", label: value ?? "—", tone: "neutral" as Tone };
}

/** Estado de una llamada (tabla calls.status). */
export const CALL_STATUS: Record<string, { label: string; tone: Tone }> = {
  ringing: { label: "Timbrando", tone: "busy" },
  queued: { label: "En espera", tone: "hold" },
  answered: { label: "En curso", tone: "busy" },
  completed: { label: "Contestada", tone: "go" },
  missed: { label: "Perdida", tone: "stop" },
  abandoned: { label: "Colgó esperando", tone: "stop" },
  voicemail: { label: "Dejó mensaje", tone: "hold" },
};

export function callStatus(status: string) {
  return CALL_STATUS[status] ?? { label: status, tone: "neutral" as Tone };
}

/** Por qué le sonó a quien le sonó (calls.routing_reason). */
export const ROUTING_REASON: Record<string, string> = {
  sticky: "Cliente que vuelve",
  new: "Cliente nuevo",
  fallback: "Su comercial no contestó",
  sticky_busy: "Esperó a su comercial",
  agent_hold: "Puesto en espera",
  after_hours: "Fuera de horario",
  no_agents: "Nadie disponible",
  exhausted: "Nadie contestó",
};

/** Por qué hay que devolver una llamada (callbacks.reason). */
export const CALLBACK_REASON: Record<string, { label: string; tone: Tone }> = {
  missed: { label: "Colgó sin ser atendido", tone: "stop" },
  voicemail: { label: "Dejó mensaje", tone: "hold" },
  after_hours: { label: "Llamó fuera de horario", tone: "hold" },
  follow_up: { label: "Seguimiento programado", tone: "busy" },
};

export type Presence = "available" | "in_call" | "paused" | "offline";

export const PRESENCE: Record<Presence, { label: string; tone: Tone }> = {
  available: { label: "Disponible", tone: "go" },
  in_call: { label: "En llamada", tone: "busy" },
  paused: { label: "En pausa", tone: "hold" },
  offline: { label: "Desconectado", tone: "neutral" },
};

/** Presencia real de un comercial: el estado que eligió + si la consola sigue viva + si está hablando. */
export function presenceOf(
  a: { status: string; in_call: boolean; last_seen_at: string | null },
  now = Date.now(),
  ttlMs = 60_000,
): Presence {
  const online = !!a.last_seen_at && now - new Date(a.last_seen_at).getTime() < ttlMs;
  if (!online || a.status === "offline") return "offline";
  if (a.in_call) return "in_call";
  if (a.status === "paused") return "paused";
  return "available";
}

export const WEEKDAYS = [
  { key: "1", label: "Lunes" },
  { key: "2", label: "Martes" },
  { key: "3", label: "Miércoles" },
  { key: "4", label: "Jueves" },
  { key: "5", label: "Viernes" },
  { key: "6", label: "Sábado" },
  { key: "0", label: "Domingo" },
] as const;
