/** Formas de las respuestas de /api que usan las pantallas. */

export type AgentStatus = "available" | "paused" | "offline";
export type Role = "agent" | "admin";

export interface Me {
  id: string;
  name: string;
  role: Role;
}

export interface NoteRow {
  outcome: string;
  part_requested: string | null;
  vehicle: string | null;
  quoted_price: number | null;
  follow_up_at?: string | null;
  notes: string | null;
  created_at: string;
}

export interface HistoryItem {
  id: string;
  direction: "inbound" | "outbound";
  status: string;
  started_at: string;
  duration_seconds: number | null;
  agents: { name: string } | null;
  call_notes: NoteRow[];
}

export interface LookupCustomer {
  id: string;
  phone_e164: string;
  name: string | null;
  vehicle: string | null;
  notes?: string | null;
  assigned_agent_id: string | null;
  assigned_at?: string | null;
  created_at?: string;
  agents: { name: string } | null;
}

export interface Lookup {
  customer: LookupCustomer | null;
  history: HistoryItem[];
}

export interface CustomerRef {
  id?: string;
  phone_e164: string;
  name: string | null;
  vehicle?: string | null;
}

export interface Summary {
  agent: { id: string; name: string; role: Role; status: AgentStatus };
  queued: { id: string; started_at: string; customers: CustomerRef }[];
  callbacks: {
    id: string;
    reason: string;
    created_at: string;
    due_at: string;
    customers: CustomerRef & { id: string };
    calls: { voicemail_url: string | null } | null;
  }[];
  recent: { id: string; status: string; direction: string; started_at: string; duration_seconds: number | null; customers: CustomerRef | null }[];
}

export interface AgentStat {
  id: string;
  name: string;
  role?: Role;
  status: string;
  in_call: boolean;
  last_seen_at: string | null;
  inbound_answered: number;
  outbound: number;
  missed: number;
  held: number;
  pending_callbacks: number;
  sales: number;
  talk_seconds: number;
}

export interface CallRow {
  id: string;
  direction: string;
  status: string;
  routing_reason: string | null;
  started_at: string;
  duration_seconds: number | null;
  agent_id: string | null;
  customer_id?: string | null;
  voicemail_url: string | null;
  customers: CustomerRef | null;
  agents: { name: string } | null;
  business_lines: { label: string } | null;
  call_notes?: { outcome: string; quoted_price: number | null; part_requested: string | null }[];
}

export interface Overview {
  range: { from: string; to: string };
  totals: { inbound: number; answered: number; lost: number; pending_callbacks: number };
  stats: AgentStat[];
  calls: CallRow[];
  callbacks: { id: string; agent_id: string | null; reason: string; created_at: string; due_at: string; customers: CustomerRef; agents: { name: string } | null }[];
}

export interface CustomerListItem {
  id: string;
  phone_e164: string;
  name: string | null;
  vehicle: string | null;
  assigned_agent_id: string | null;
  agent_name: string | null;
  created_at: string;
  calls_count: number;
  last_call_at: string | null;
  last_status: string | null;
  last_price: number | null;
  last_part: string | null;
  pending_callback: boolean;
}

export interface SettingsData {
  settings: {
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
  };
  lines: { id: string; label: string; public_number: string | null; virtual_number: string; campaign: string | null }[];
  agents: { id: string; name: string; email: string; role: Role; hold_message: string | null; active: boolean }[];
}

/** Twilio sirve las grabaciones agregando la extensión; la demo sirve su propio archivo. */
export function voicemailSrc(url: string): string {
  return url.startsWith("http") ? `${url}.mp3` : url;
}

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    cache: "no-store",
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json", ...(rest.headers ?? {}) } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (!res.ok) {
    let message = `Error ${res.status}`;
    try {
      const body = await res.json();
      if (typeof body.error === "string") message = body.error;
    } catch {
      /* sin cuerpo */
    }
    throw new Error(message);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}
