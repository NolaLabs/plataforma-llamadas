/**
 * Datos de ejemplo del modo demostración: una tienda de autopartes con cinco comerciales y tres
 * semanas de llamadas. Se generan con una semilla fija (siempre los mismos clientes) y relativos a
 * "ahora", así que hoy siempre tiene llamadas hasta la hora actual.
 *
 * Vive en memoria del servidor de desarrollo (globalThis): los cambios (notas, reasignaciones,
 * ajustes) duran hasta reiniciar `npm run dev`.
 *
 * Las funciones de abajo devuelven exactamente la misma forma que las rutas reales de /api, para que
 * la interfaz no sepa si habla con Supabase o con la demo.
 */
import type { AgentRow } from "../supabase";
import type { SettingsRow } from "../callflow";
import { toE164 } from "../phone";
import { dayKey, shiftDay } from "../format";

/* ── Tipos (las mismas columnas de supabase/migrations/0001_init.sql) ──────── */

interface Line {
  id: string;
  label: string;
  public_number: string;
  virtual_number: string;
  campaign: string;
  created_at: string;
}
interface Customer {
  id: string;
  phone_e164: string;
  name: string | null;
  vehicle: string | null;
  notes: string | null;
  assigned_agent_id: string | null;
  assigned_at: string | null;
  created_at: string;
}
interface Call {
  id: string;
  twilio_call_sid: string;
  direction: "inbound" | "outbound";
  customer_id: string;
  line_id: string | null;
  from_number: string;
  to_number: string;
  agent_id: string | null;
  status: "ringing" | "queued" | "answered" | "completed" | "missed" | "voicemail" | "abandoned";
  routing_reason: string | null;
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  voicemail_url: string | null;
  recording_url: string | null;
}
interface Attempt {
  id: string;
  call_id: string;
  agent_id: string;
  result: "answered" | "no_answer" | "held";
  single_ring: boolean;
  created_at: string;
}
interface Note {
  id: string;
  call_id: string;
  agent_id: string | null;
  outcome: string;
  part_requested: string | null;
  vehicle: string | null;
  quoted_price: number | null;
  follow_up_at: string | null;
  notes: string | null;
  created_at: string;
}
interface Callback {
  id: string;
  customer_id: string;
  agent_id: string | null;
  source_call_id: string | null;
  reason: string;
  due_at: string;
  status: "pendiente" | "hecho" | "cancelado";
  done_call_id: string | null;
  created_at: string;
  done_at: string | null;
}

interface Store {
  agents: AgentRow[];
  lines: Line[];
  customers: Customer[];
  calls: Call[];
  attempts: Attempt[];
  notes: Note[];
  callbacks: Callback[];
  settings: SettingsRow;
  /** Presencia fija de los demás comerciales (el de la sesión la maneja su consola). */
  presence: Record<string, "available" | "in_call" | "paused" | "offline">;
  /** Último latido de las consolas abiertas en la demostración (como last_seen_at). */
  seen?: Record<string, number>;
  seq: number;
}

/* ── Generador con semilla ─────────────────────────────────────────────────── */

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Juan Carlos", "Andrea", "Jorge", "Luz Marina", "Carlos", "Paola", "Hernán", "Yesenia", "Fabián", "Natalia", "Óscar", "Diana Marcela", "John Fredy", "Sandra", "Wilson", "Camila", "Edwin", "Gloria", "Alejandro", "Marcela", "Nelson", "Leidy", "Ricardo", "Viviana", "Germán", "Tatiana", "Mauricio", "Lorena", "Jhon Jairo", "Claudia", "Felipe", "Angélica", "Hugo", "Mónica", "Sebastián", "Adriana", "Libardo", "Johana", "Esteban", "Rocío"];
const LAST = ["Restrepo", "Gómez", "Rodríguez", "Martínez", "Ospina", "Cárdenas", "Moreno", "Vargas", "Salazar", "Arango", "Quintero", "Muñoz", "Zapata", "Henao", "Jaramillo", "Rincón", "Bermúdez", "Londoño", "Castro", "Mejía", "Duque", "Giraldo", "Patiño", "Valencia", "Suárez", "Pineda", "Correa", "Ramírez"];
const VEHICLES = ["Chevrolet Spark GT 2017", "Renault Logan 2016", "Renault Sandero 2019", "Mazda 2 2020", "Mazda 3 2018", "Kia Picanto 2019", "Chevrolet Aveo 2012", "Nissan March 2018", "Toyota Hilux 2015", "Renault Duster 2021", "Suzuki Swift 2019", "Hyundai Accent 2014", "Chevrolet Sail 2017", "Kia Rio 2020", "Volkswagen Gol 2013", "Ford Fiesta 2015", "Renault Twingo 2010", "Nissan Frontier 2019", "Toyota Corolla 2016", "Chevrolet Onix 2022", "Mazda CX-5 2019", "Renault Stepway 2020", "Kia Sportage 2016", "Hyundai Tucson 2018"];
const PARTS: [string, number, number][] = [
  ["Pastillas de freno delanteras", 95_000, 185_000],
  ["Kit de embrague", 450_000, 860_000],
  ["Amortiguadores traseros (par)", 280_000, 520_000],
  ["Bomba de agua", 160_000, 320_000],
  ["Batería 12 V 60 Ah", 380_000, 520_000],
  ["Alternador", 650_000, 1_100_000],
  ["Correa de repartición", 120_000, 260_000],
  ["Kit de distribución", 390_000, 780_000],
  ["Radiador", 340_000, 690_000],
  ["Farola delantera derecha", 210_000, 480_000],
  ["Espejo retrovisor izquierdo", 90_000, 230_000],
  ["Rótulas de suspensión (par)", 110_000, 210_000],
  ["Terminales de dirección", 75_000, 150_000],
  ["Bujías (juego de 4)", 60_000, 140_000],
  ["Sensor de oxígeno", 180_000, 390_000],
  ["Discos de freno (par)", 220_000, 410_000],
  ["Termostato", 55_000, 120_000],
  ["Bobina de encendido", 140_000, 290_000],
  ["Empaque de culata", 85_000, 190_000],
  ["Filtro de aire y de aceite", 45_000, 95_000],
];
const PREFIXES = ["300", "301", "302", "304", "305", "310", "311", "312", "313", "314", "315", "316", "317", "318", "319", "320", "321", "322", "323", "350", "351"];
const NOTE_TEXT = [
  "Pide que se lo tengamos apartado hasta el sábado.",
  "Compara con otro almacén, quedó de confirmar.",
  "Pregunta si hay original y homologado. Le di los dos precios.",
  "Necesita envío a Soacha.",
  "Paga contra entrega.",
  "Mecánico de confianza lo recoge.",
  "Le interesa también el cambio de aceite.",
  null,
  null,
  null,
];

/** Peso de cada hora del día (8 a. m. a 6 p. m.): picos a media mañana y a media tarde. */
const HOUR_WEIGHT: Record<number, number> = { 8: 6, 9: 10, 10: 12, 11: 11, 12: 6, 13: 5, 14: 9, 15: 11, 16: 10, 17: 6 };

function build(now: Date): Store {
  const rnd = mulberry32(20261127);
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rnd() * arr.length)];
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rnd() * 16).toString(16)).join("");
  const uid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
  const round5 = (n: number) => Math.round(n / 5000) * 5000;
  const iso = (t: number) => new Date(t).toISOString();

  const agents: AgentRow[] = [
    ["Cristian Rojas", "cristian@autopartes.demo", "admin"],
    ["Laura Gómez", "laura@autopartes.demo", "agent"],
    ["Manuel Ortiz", "manuel@autopartes.demo", "agent"],
    ["Diana Castaño", "diana@autopartes.demo", "agent"],
    ["Andrés Pineda", "andres@autopartes.demo", "agent"],
  ].map(([name, email, role]) => ({
    id: uid(),
    user_id: null,
    name,
    email,
    role: role as "agent" | "admin",
    status: "available",
    in_call: false,
    last_seen_at: null,
    last_assigned_at: null,
    hold_message: null,
    phone_fallback: null,
    active: true,
  }));
  agents[1].hold_message = "Hola, qué pena contigo, habla Laura. Estoy terminando otra llamada y ya te atiendo, no cuelgues por favor.";

  const lines: Line[] = [
    { id: uid(), label: "312 · Campaña principal", public_number: "+573124478210", virtual_number: "+576015083377", campaign: "Búsqueda autopartes", created_at: iso(now.getTime() - 40 * 86_400_000) },
    { id: uid(), label: "313 · Campaña secundaria", public_number: "+573136620945", virtual_number: "+576015083378", campaign: "Repuestos por marca", created_at: iso(now.getTime() - 40 * 86_400_000) },
  ];

  const customers: Customer[] = [];
  const calls: Call[] = [];
  const attempts: Attempt[] = [];
  const notes: Note[] = [];
  const callbacks: Callback[] = [];
  const quote = new Map<string, { part: string; price: number }>();
  const lastAssigned = new Map<string, number>();
  const usedPhones = new Set<string>();

  function newCustomer(t: number): Customer {
    let phone = "";
    do phone = `+57${pick(PREFIXES)}${String(Math.floor(rnd() * 10_000_000)).padStart(7, "0")}`;
    while (usedPhones.has(phone));
    usedPhones.add(phone);
    const c: Customer = {
      id: uid(),
      phone_e164: phone,
      name: null,
      vehicle: null,
      notes: null,
      assigned_agent_id: null,
      assigned_at: null,
      created_at: iso(t),
    };
    customers.push(c);
    return c;
  }

  function nextByTurn(candidates: AgentRow[]): AgentRow {
    return [...candidates].sort((a, b) => (lastAssigned.get(a.id) ?? 0) - (lastAssigned.get(b.id) ?? 0))[0];
  }

  const today = dayKey(now);
  const nowMs = now.getTime();

  for (let d = 20; d >= 0; d--) {
    const day = shiftDay(today, -d);
    const dow = new Date(`${day}T12:00:00-05:00`).getUTCDay();
    if (dow === 0) continue;
    const close = dow === 6 ? 13 : 18;
    const count = Math.round(dow === 6 ? 30 + rnd() * 12 : 82 + rnd() * 24);

    const hours = Object.entries(HOUR_WEIGHT).filter(([h]) => Number(h) < close);
    const totalW = hours.reduce((s, [, w]) => s + w, 0);
    const times: number[] = [];
    for (let i = 0; i < count; i++) {
      let r = rnd() * totalW;
      let hour = 8;
      for (const [h, w] of hours) {
        if ((r -= w) <= 0) {
          hour = Number(h);
          break;
        }
      }
      const minute = Math.floor(rnd() * 60);
      const second = Math.floor(rnd() * 60);
      const t = new Date(`${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}-05:00`).getTime();
      if (t < nowMs - 4 * 60_000) times.push(t);
    }
    times.sort((a, b) => a - b);

    // Quién trabaja ese día: Andrés no va los sábados, Diana entra a las 10 los días impares
    // y alguien toma una hora de pausa al mediodía.
    const pausedAgent = agents[1 + Math.floor(rnd() * 4)];
    const working = (a: AgentRow, t: number) => {
      const h = Number(new Date(t).toLocaleString("en-US", { timeZone: "America/Bogota", hour: "numeric", hour12: false }));
      if (a.name.startsWith("Andrés") && dow === 6) return false;
      if (a.name.startsWith("Diana") && d % 2 === 1 && h < 10) return false;
      if (a.id === pausedAgent.id && h === 12) return false;
      return true;
    };

    for (const t of times) {
      const known = customers.filter((c) => c.assigned_agent_id && new Date(c.created_at).getTime() < t - 3_600_000);
      const returning = known.length > 10 && rnd() < 0.36;
      const customer = returning ? known[Math.floor(Math.pow(rnd(), 0.6) * known.length)] : newCustomer(t);
      const line = rnd() < 0.64 ? lines[0] : lines[1];
      const online = agents.filter((a) => working(a, t));
      const assigned = agents.find((a) => a.id === customer.assigned_agent_id);

      let agent: AgentRow;
      let reason: string;
      if (assigned && online.includes(assigned) && rnd() < 0.93) {
        agent = assigned;
        reason = "sticky";
      } else if (assigned) {
        agent = nextByTurn(online.filter((a) => a.id !== assigned.id));
        reason = "fallback";
      } else {
        agent = nextByTurn(online);
        reason = "new";
      }

      const roll = rnd();
      const status: Call["status"] = roll < 0.045 ? "missed" : roll < 0.085 ? "voicemail" : roll < 0.1 && reason === "sticky" ? "abandoned" : "completed";
      const durationS = status === "completed" ? Math.round(45 + Math.pow(rnd(), 1.8) * 520) : status === "voicemail" ? Math.round(30 + rnd() * 40) : Math.round(8 + rnd() * 30);
      const call: Call = {
        id: uid(),
        twilio_call_sid: `CA${hex(32)}`,
        direction: "inbound",
        customer_id: customer.id,
        line_id: line.id,
        from_number: customer.phone_e164,
        to_number: line.virtual_number,
        agent_id: status === "completed" ? agent.id : (assigned?.id ?? null),
        status,
        routing_reason: status === "voicemail" ? "exhausted" : status === "abandoned" ? "sticky_busy" : reason,
        started_at: iso(t),
        answered_at: status === "completed" ? iso(t + (6 + rnd() * 14) * 1000) : null,
        ended_at: iso(t + durationS * 1000),
        duration_seconds: durationS,
        voicemail_url: status === "voicemail" ? "/api/demo/buzon" : null,
        recording_url: null,
      };
      calls.push(call);

      if (status === "completed") {
        // A veces le sonó primero a otro que no contestó (cuenta como "no contestó")
        if (reason !== "sticky" && rnd() < 0.08) {
          const other = online.find((a) => a.id !== agent.id);
          if (other) attempts.push({ id: uid(), call_id: call.id, agent_id: other.id, result: "no_answer", single_ring: true, created_at: iso(t) });
        }
        attempts.push({ id: uid(), call_id: call.id, agent_id: agent.id, result: "answered", single_ring: true, created_at: iso(t) });
        lastAssigned.set(agent.id, t);
        if (!customer.assigned_agent_id) {
          customer.assigned_agent_id = agent.id;
          customer.assigned_at = iso(t);
        }

        if (rnd() < 0.9) {
          if (!customer.name && rnd() < 0.82) customer.name = `${pick(FIRST)} ${pick(LAST)}`;
          if (!customer.vehicle) customer.vehicle = pick(VEHICLES);
          let q = quote.get(customer.id);
          if (!q || rnd() < 0.2) {
            const [part, lo, hi] = pick(PARTS);
            q = { part, price: round5(lo + rnd() * (hi - lo)) };
            quote.set(customer.id, q);
          }
          const o = rnd();
          const outcome = returning ? (o < 0.48 ? "venta" : o < 0.72 ? "cotizado" : o < 0.88 ? "seguimiento" : "otro") : o < 0.5 ? "cotizado" : o < 0.66 ? "venta" : o < 0.8 ? "seguimiento" : o < 0.92 ? "no_interesado" : o < 0.96 ? "equivocado" : "otro";
          const hasPrice = outcome === "venta" || outcome === "cotizado" || outcome === "seguimiento";
          const follow = outcome === "seguimiento" ? t + (1 + Math.floor(rnd() * 3)) * 86_400_000 : null;
          notes.push({
            id: uid(),
            call_id: call.id,
            agent_id: agent.id,
            outcome,
            part_requested: outcome === "equivocado" ? null : q.part,
            vehicle: customer.vehicle,
            quoted_price: hasPrice ? q.price : null,
            follow_up_at: follow ? iso(follow) : null,
            notes: outcome === "equivocado" ? "Buscaba un taller, no repuestos." : pick(NOTE_TEXT),
            created_at: iso(t + durationS * 1000 + 40_000),
          });
          if (follow) {
            const due = follow;
            // Quedan pendientes solo los seguimientos de ayer en adelante; los viejos ya se hicieron.
            const done = due < nowMs - 20 * 3_600_000 || (due < nowMs - 2 * 3_600_000 && rnd() < 0.6);
            callbacks.push({ id: uid(), customer_id: customer.id, agent_id: agent.id, source_call_id: call.id, reason: "follow_up", due_at: iso(due), status: done ? "hecho" : "pendiente", done_call_id: null, created_at: iso(t), done_at: done ? iso(due + 1_800_000) : null });
          }
        }
      } else {
        const cbAgent = assigned?.id ?? (status === "voicemail" ? null : agent.id);
        const old = t < nowMs - 26 * 3_600_000;
        const done = old || rnd() < 0.35;
        if (!callbacks.some((c) => c.customer_id === customer.id && c.status === "pendiente")) {
          callbacks.push({ id: uid(), customer_id: customer.id, agent_id: cbAgent, source_call_id: call.id, reason: status === "voicemail" ? "voicemail" : "missed", due_at: iso(t), status: done ? "hecho" : "pendiente", done_call_id: null, created_at: iso(t), done_at: done ? iso(t + (20 + rnd() * 120) * 60_000) : null });
        }
      }
    }
  }

  // Cada devolución hecha fue una llamada saliente del comercial
  for (const cb of callbacks) {
    if (cb.status !== "hecho" || !cb.done_at) continue;
    const customer = customers.find((c) => c.id === cb.customer_id)!;
    const agentId = cb.agent_id ?? customer.assigned_agent_id ?? agents[0].id;
    const t = new Date(cb.done_at).getTime();
    const dur = Math.round(40 + rnd() * 260);
    const out: Call = {
      id: uid(),
      twilio_call_sid: `CA${hex(32)}`,
      direction: "outbound",
      customer_id: customer.id,
      line_id: null,
      from_number: lines[0].virtual_number,
      to_number: customer.phone_e164,
      agent_id: agentId,
      status: "completed",
      routing_reason: null,
      started_at: iso(t),
      answered_at: iso(t + 5000),
      ended_at: iso(t + dur * 1000),
      duration_seconds: dur,
      voicemail_url: null,
      recording_url: null,
    };
    calls.push(out);
    cb.done_call_id = out.id;
  }
  calls.sort((a, b) => a.started_at.localeCompare(b.started_at));

  return {
    agents,
    lines,
    customers,
    calls,
    attempts,
    notes,
    callbacks,
    settings: {
      distribution_mode: "round_robin",
      sticky_fallback: "next_agent",
      ring_timeout_s: 20,
      max_hold_s: 120,
      presence_ttl_s: 60,
      timezone: "America/Bogota",
      business_hours: { "0": null, "1": ["08:00", "18:00"], "2": ["08:00", "18:00"], "3": ["08:00", "18:00"], "4": ["08:00", "18:00"], "5": ["08:00", "18:00"], "6": ["08:00", "13:00"] },
      welcome_message: null,
      after_hours_message: "Gracias por llamar. En este momento estamos fuera de horario. Deja tu mensaje después del tono y te devolvemos la llamada.",
      no_agents_message: "Gracias por llamar. Todos nuestros asesores están ocupados. Deja tu mensaje después del tono y te devolvemos la llamada lo antes posible.",
    },
    presence: {
      [agents[0].id]: "available",
      [agents[1].id]: "in_call",
      [agents[2].id]: "available",
      [agents[3].id]: "paused",
      [agents[4].id]: "offline",
    },
    seq: 0,
  };
}

/* ── Acceso al almacén ─────────────────────────────────────────────────────── */

const G = globalThis as unknown as { __callCenterDemo?: Store };

function store(): Store {
  if (!G.__callCenterDemo) G.__callCenterDemo = build(new Date());
  const s = G.__callCenterDemo;
  expireQueue(s);
  expireStale(s);
  return s;
}

const nowIso = () => new Date().toISOString();
const newId = (s: Store) => {
  s.seq += 1;
  const n = s.seq.toString(16).padStart(12, "0");
  return `00000000-0000-4000-8000-${n}`;
};

/** Igual que la cola real: quien espera más de max_hold_s pasa a buzón y queda por devolver. */
function expireQueue(s: Store) {
  const limit = Date.now() - s.settings.max_hold_s * 1000;
  for (const c of s.calls) {
    if (c.status === "queued" && new Date(c.started_at).getTime() < limit) {
      c.status = "voicemail";
      c.ended_at = new Date(new Date(c.started_at).getTime() + s.settings.max_hold_s * 1000).toISOString();
      c.duration_seconds = s.settings.max_hold_s;
      c.voicemail_url = "/api/demo/buzon";
      addCallback(s, c.customer_id, c.agent_id, c.id, "voicemail");
    }
  }
}

/**
 * Llamadas que quedaron colgadas porque se cerró la pestaña de la demostración: igual que en la
 * vida real, la que timbró sin respuesta queda perdida y la que estaba en curso termina.
 */
function expireStale(s: Store) {
  const now = Date.now();
  for (const c of s.calls) {
    const age = now - new Date(c.started_at).getTime();
    if (c.status === "ringing" && age > s.settings.ring_timeout_s * 3000) {
      c.status = "missed";
      c.ended_at = new Date(new Date(c.started_at).getTime() + s.settings.ring_timeout_s * 1000).toISOString();
      c.duration_seconds = 0;
      if (c.direction === "inbound") addCallback(s, c.customer_id, c.agent_id, c.id, "missed");
    } else if (c.status === "answered" && (age > 20 * 60_000 || (c.agent_id && s.seen?.[c.agent_id] && now - s.seen[c.agent_id] > s.settings.presence_ttl_s * 1000))) {
      // Se cerró la consola en plena llamada: termina en el último latido de esa consola.
      const end = Math.min(now, (c.agent_id && s.seen?.[c.agent_id]) || now);
      c.status = "completed";
      c.duration_seconds = Math.max(30, Math.round((end - new Date(c.started_at).getTime()) / 1000));
      c.ended_at = new Date(end).toISOString();
    }
  }
  // Una consola cerrada deja de latir: pasado un minuto el comercial queda desconectado.
  for (const [id, at] of Object.entries(s.seen ?? {})) {
    if (now - at > s.settings.presence_ttl_s * 1000 && s.presence[id] !== "offline") s.presence[id] = "offline";
  }
}

function addCallback(s: Store, customerId: string, agentId: string | null, sourceCallId: string, reason: string) {
  if (s.callbacks.some((c) => c.customer_id === customerId && c.status === "pendiente")) return;
  s.callbacks.push({ id: newId(s), customer_id: customerId, agent_id: agentId, source_call_id: sourceCallId, reason, due_at: nowIso(), status: "pendiente", done_call_id: null, created_at: nowIso(), done_at: null });
}

/* ── Sesión ────────────────────────────────────────────────────────────────── */

function withPresence(s: Store, a: AgentRow): AgentRow {
  const p = s.presence[a.id] ?? "offline";
  return {
    ...a,
    status: p === "offline" ? "offline" : p === "paused" ? "paused" : "available",
    in_call: p === "in_call",
    last_seen_at: p === "offline" ? new Date(Date.now() - 3 * 3_600_000).toISOString() : nowIso(),
  };
}

export function demoAgents(): AgentRow[] {
  const s = store();
  return s.agents.map((a) => withPresence(s, a));
}

export function demoAgent(id: string | undefined): AgentRow {
  const s = store();
  const a = s.agents.find((x) => x.id === id) ?? s.agents[0];
  return withPresence(s, a);
}

export function demoHeartbeat(agentId: string, patch: { status?: "available" | "paused" | "offline"; inCall?: boolean }) {
  const s = store();
  const current = s.presence[agentId] ?? "offline";
  let next = current;
  if (patch.status) next = patch.status === "available" ? (current === "in_call" ? "in_call" : "available") : patch.status;
  if (patch.inCall === true) next = "in_call";
  if (patch.inCall === false && next === "in_call") next = patch.status === "paused" ? "paused" : "available";
  s.presence[agentId] = next;
  s.seen = { ...(s.seen ?? {}), [agentId]: Date.now() };
}

/* ── Consultas con la forma de las rutas reales ────────────────────────────── */

const custRef = (s: Store, id: string | null) => {
  const c = s.customers.find((x) => x.id === id);
  return c ? { id: c.id, phone_e164: c.phone_e164, name: c.name, vehicle: c.vehicle } : null;
};
const agentRef = (s: Store, id: string | null) => {
  const a = s.agents.find((x) => x.id === id);
  return a ? { name: a.name } : null;
};
const lineRef = (s: Store, id: string | null) => {
  const l = s.lines.find((x) => x.id === id);
  return l ? { label: l.label } : null;
};

/** GET /api/agent/summary */
export function demoSummary(agent: AgentRow) {
  const s = store();
  const since = Date.now() - 24 * 3_600_000;
  return {
    agent: { id: agent.id, name: agent.name, role: agent.role, status: agent.status },
    queued: s.calls
      .filter((c) => c.agent_id === agent.id && c.status === "queued")
      .map((c) => ({ id: c.id, started_at: c.started_at, customers: custRef(s, c.customer_id)! })),
    callbacks: s.callbacks
      .filter((c) => c.agent_id === agent.id && c.status === "pendiente")
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((c) => ({
        id: c.id,
        reason: c.reason,
        due_at: c.due_at,
        created_at: c.created_at,
        customers: custRef(s, c.customer_id)!,
        calls: c.source_call_id ? { voicemail_url: s.calls.find((x) => x.id === c.source_call_id)?.voicemail_url ?? null } : null,
      })),
    recent: s.calls
      .filter((c) => c.agent_id === agent.id && new Date(c.started_at).getTime() >= since)
      .sort((a, b) => b.started_at.localeCompare(a.started_at))
      .slice(0, 50)
      .map((c) => ({ id: c.id, status: c.status, direction: c.direction, started_at: c.started_at, duration_seconds: c.duration_seconds, customers: custRef(s, c.customer_id) })),
  };
}

function notesOf(s: Store, callId: string) {
  return s.notes
    .filter((n) => n.call_id === callId)
    .map((n) => ({ outcome: n.outcome, part_requested: n.part_requested, vehicle: n.vehicle, quoted_price: n.quoted_price, follow_up_at: n.follow_up_at, notes: n.notes, created_at: n.created_at }));
}

/** GET /api/customers/lookup */
export function demoLookup(phoneRaw: string | null) {
  const s = store();
  const phone = toE164(phoneRaw);
  const c = s.customers.find((x) => x.phone_e164 === phone);
  if (!c) return { customer: null, history: [] };
  const history = s.calls
    .filter((x) => x.customer_id === c.id)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
    .slice(0, 15)
    .map((x) => ({ id: x.id, direction: x.direction, status: x.status, started_at: x.started_at, duration_seconds: x.duration_seconds, agents: agentRef(s, x.agent_id), call_notes: notesOf(s, x.id) }));
  return {
    customer: { id: c.id, phone_e164: c.phone_e164, name: c.name, vehicle: c.vehicle, notes: c.notes, assigned_agent_id: c.assigned_agent_id, assigned_at: c.assigned_at, created_at: c.created_at, agents: agentRef(s, c.assigned_agent_id) },
    history,
  };
}

/** GET /api/admin/overview */
export function demoOverview(from: string, to: string) {
  const s = store();
  const inRange = (t: string) => t >= from && t <= to;
  const calls = s.calls.filter((c) => inRange(c.started_at)).sort((a, b) => b.started_at.localeCompare(a.started_at));
  const attempts = s.attempts.filter((a) => inRange(a.created_at));
  const pending = s.callbacks.filter((c) => c.status === "pendiente").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const notes = s.notes.filter((n) => inRange(n.created_at));
  const agents = demoAgents().sort((a, b) => a.name.localeCompare(b.name));

  const stats = agents.map((a) => {
    const mine = calls.filter((c) => c.agent_id === a.id);
    const myAttempts = attempts.filter((x) => x.agent_id === a.id);
    return {
      id: a.id,
      name: a.name,
      role: a.role,
      status: a.status,
      in_call: a.in_call,
      last_seen_at: a.last_seen_at,
      inbound_answered: mine.filter((c) => c.direction === "inbound" && ["answered", "completed"].includes(c.status)).length,
      outbound: mine.filter((c) => c.direction === "outbound").length,
      missed: myAttempts.filter((x) => x.result === "no_answer" && x.single_ring).length,
      held: myAttempts.filter((x) => x.result === "held").length,
      pending_callbacks: pending.filter((c) => c.agent_id === a.id).length,
      sales: notes.filter((n) => n.agent_id === a.id && n.outcome === "venta").length,
      talk_seconds: mine.reduce((sum, c) => sum + (c.duration_seconds ?? 0), 0),
    };
  });

  return {
    range: { from, to },
    totals: {
      inbound: calls.filter((c) => c.direction === "inbound").length,
      answered: calls.filter((c) => ["answered", "completed"].includes(c.status)).length,
      lost: calls.filter((c) => ["missed", "abandoned", "voicemail"].includes(c.status)).length,
      pending_callbacks: pending.length,
    },
    stats,
    calls: calls.slice(0, 500).map((c) => ({
      id: c.id,
      direction: c.direction,
      status: c.status,
      routing_reason: c.routing_reason,
      started_at: c.started_at,
      duration_seconds: c.duration_seconds,
      agent_id: c.agent_id,
      customer_id: c.customer_id,
      voicemail_url: c.voicemail_url,
      customers: custRef(s, c.customer_id),
      agents: agentRef(s, c.agent_id),
      business_lines: lineRef(s, c.line_id),
    })),
    callbacks: pending.map((c) => ({ id: c.id, agent_id: c.agent_id, reason: c.reason, created_at: c.created_at, due_at: c.due_at, customers: custRef(s, c.customer_id)!, agents: agentRef(s, c.agent_id) })),
  };
}

/** GET /api/admin/calls — historial con filtros. */
export function demoCalls(f: { from: string; to: string; agentId?: string | null; status?: string | null; lineId?: string | null; q?: string | null }) {
  const s = store();
  const digits = (f.q ?? "").replace(/\D/g, "");
  const text = (f.q ?? "").trim().toLowerCase();
  const calls = s.calls
    .filter((c) => c.started_at >= f.from && c.started_at <= f.to)
    .filter((c) => !f.agentId || (f.agentId === "none" ? !c.agent_id : c.agent_id === f.agentId))
    .filter((c) => !f.lineId || c.line_id === f.lineId)
    .filter((c) => {
      if (!f.status) return true;
      if (f.status === "contestadas") return ["answered", "completed"].includes(c.status) && c.direction === "inbound";
      if (f.status === "perdidas") return ["missed", "abandoned", "voicemail"].includes(c.status);
      if (f.status === "salientes") return c.direction === "outbound";
      return c.status === f.status;
    })
    .filter((c) => {
      if (!text) return true;
      const cust = s.customers.find((x) => x.id === c.customer_id);
      if (digits.length >= 3 && cust?.phone_e164.includes(digits)) return true;
      return !!cust?.name?.toLowerCase().includes(text);
    })
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
    .slice(0, 1000);
  return {
    calls: calls.map((c) => ({
      id: c.id,
      direction: c.direction,
      status: c.status,
      routing_reason: c.routing_reason,
      started_at: c.started_at,
      duration_seconds: c.duration_seconds,
      agent_id: c.agent_id,
      customer_id: c.customer_id,
      voicemail_url: c.voicemail_url,
      customers: custRef(s, c.customer_id),
      agents: agentRef(s, c.agent_id),
      business_lines: lineRef(s, c.line_id),
      call_notes: notesOf(s, c.id).map((n) => ({ outcome: n.outcome, quoted_price: n.quoted_price, part_requested: n.part_requested })),
    })),
    agents: s.agents.map((a) => ({ id: a.id, name: a.name })),
    lines: s.lines.map((l) => ({ id: l.id, label: l.label })),
  };
}

/** GET /api/customers — directorio de clientes. */
export function demoCustomers(me: AgentRow, f: { q?: string | null; scope?: string | null }) {
  const s = store();
  const text = (f.q ?? "").trim().toLowerCase();
  const digits = text.replace(/\D/g, "");
  const scope = me.role === "admin" ? (f.scope ?? "all") : "mine";
  const rows = s.customers
    .filter((c) => (scope === "mine" ? c.assigned_agent_id === me.id : scope === "unassigned" ? !c.assigned_agent_id : true))
    .filter((c) => {
      if (!text) return true;
      if (digits.length >= 3 && c.phone_e164.includes(digits)) return true;
      return !!(c.name?.toLowerCase().includes(text) || c.vehicle?.toLowerCase().includes(text));
    })
    .map((c) => {
      const mine = s.calls.filter((x) => x.customer_id === c.id).sort((a, b) => b.started_at.localeCompare(a.started_at));
      const lastNote = mine.flatMap((x) => s.notes.filter((n) => n.call_id === x.id && n.quoted_price != null)).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      return {
        id: c.id,
        phone_e164: c.phone_e164,
        name: c.name,
        vehicle: c.vehicle,
        assigned_agent_id: c.assigned_agent_id,
        agent_name: s.agents.find((a) => a.id === c.assigned_agent_id)?.name ?? null,
        created_at: c.created_at,
        calls_count: mine.length,
        last_call_at: mine[0]?.started_at ?? null,
        last_status: mine[0]?.status ?? null,
        last_price: lastNote?.quoted_price ?? null,
        last_part: lastNote?.part_requested ?? null,
        pending_callback: s.callbacks.some((cb) => cb.customer_id === c.id && cb.status === "pendiente"),
      };
    })
    .sort((a, b) => (b.last_call_at ?? b.created_at).localeCompare(a.last_call_at ?? a.created_at))
    .slice(0, 300);
  return { customers: rows, agents: s.agents.map((a) => ({ id: a.id, name: a.name })), scope };
}

/* ── Escrituras ────────────────────────────────────────────────────────────── */

/** POST /api/calls/:id/note */
export function demoSaveNote(
  agent: AgentRow,
  callRef: string,
  b: { outcome: string; customerName?: string; part_requested?: string; vehicle?: string; quoted_price?: number; follow_up_at?: string; notes?: string },
): boolean {
  const s = store();
  const call = s.calls.find((c) => c.id === callRef || c.twilio_call_sid === callRef);
  if (!call) return false;
  s.notes.push({
    id: newId(s),
    call_id: call.id,
    agent_id: agent.id,
    outcome: b.outcome,
    part_requested: b.part_requested ?? null,
    vehicle: b.vehicle ?? null,
    quoted_price: b.quoted_price ?? null,
    follow_up_at: b.follow_up_at ?? null,
    notes: b.notes ?? null,
    created_at: nowIso(),
  });
  const cust = s.customers.find((c) => c.id === call.customer_id);
  if (cust) {
    if (b.customerName) cust.name = b.customerName;
    if (b.vehicle) cust.vehicle = b.vehicle;
    if (b.follow_up_at) {
      s.callbacks.push({ id: newId(s), customer_id: cust.id, agent_id: agent.id, source_call_id: call.id, reason: "follow_up", due_at: b.follow_up_at, status: "pendiente", done_call_id: null, created_at: nowIso(), done_at: null });
    }
  }
  return true;
}

/** PATCH /api/callbacks/:id */
export function demoCallbackStatus(agent: AgentRow, id: string, status: "hecho" | "cancelado" | "pendiente") {
  const s = store();
  const cb = s.callbacks.find((c) => c.id === id && (agent.role === "admin" || c.agent_id === agent.id));
  if (!cb) return;
  cb.status = status;
  cb.done_at = status === "pendiente" ? null : nowIso();
}

/** PATCH /api/admin/customers/:id */
export function demoReassign(customerId: string, agentId: string | null) {
  const s = store();
  const c = s.customers.find((x) => x.id === customerId);
  if (!c) return;
  c.assigned_agent_id = agentId;
  c.assigned_at = agentId ? nowIso() : null;
}

/** GET /api/admin/settings */
export function demoSettings() {
  const s = store();
  return {
    settings: s.settings,
    lines: s.lines.map(({ id, label, public_number, virtual_number, campaign }) => ({ id, label, public_number, virtual_number, campaign })),
    agents: s.agents.map(({ id, name, email, role, hold_message, active }) => ({ id, name, email, role, hold_message, active })),
  };
}

export function demoSaveSettings(patch: Partial<SettingsRow>) {
  const s = store();
  s.settings = { ...s.settings, ...patch };
}

export function demoSaveAgent(id: string, patch: { hold_message?: string | null }) {
  const s = store();
  const a = s.agents.find((x) => x.id === id);
  if (a && patch.hold_message !== undefined) a.hold_message = patch.hold_message?.trim() || null;
}

/* ── Teléfono simulado ─────────────────────────────────────────────────────── */

export type SimulateBody =
  | { action: "incoming"; kind: "sticky" | "new" | "fallback" }
  | { action: "queue" }
  | { action: "answer"; callId: string }
  | { action: "end"; callId: string; seconds: number }
  | { action: "missed"; callId: string }
  | { action: "hold"; callId: string }
  | { action: "dequeue" }
  | { action: "outbound"; to: string; callbackId?: string };

/**
 * Crea y avanza llamadas de mentira para la consola en modo demostración, con los mismos efectos
 * que tendrían los webhooks de Twilio (asignar al cliente, marcar devoluciones hechas, etc.).
 */
export function demoSimulate(me: AgentRow, body: SimulateBody): Record<string, unknown> {
  const s = store();
  const line = s.lines[0];

  const startInbound = (customer: Customer, reason: string, status: Call["status"] = "ringing"): Call => {
    const call: Call = {
      id: newId(s),
      twilio_call_sid: `CAdemo${s.seq}`,
      direction: "inbound",
      customer_id: customer.id,
      line_id: line.id,
      from_number: customer.phone_e164,
      to_number: line.virtual_number,
      agent_id: status === "queued" ? me.id : null,
      status,
      routing_reason: reason,
      started_at: nowIso(),
      answered_at: null,
      ended_at: null,
      duration_seconds: null,
      voicemail_url: null,
      recording_url: null,
    };
    s.calls.push(call);
    if (status === "queued") s.attempts.push({ id: newId(s), call_id: call.id, agent_id: me.id, result: "held", single_ring: true, created_at: nowIso() });
    return call;
  };

  // Clientes con historia y nota con precio: los que mejor muestran la ficha.
  const withQuote = (filter: (c: Customer) => boolean) => {
    const quoted = new Set(s.notes.filter((n) => n.quoted_price != null).map((n) => s.calls.find((c) => c.id === n.call_id)?.customer_id));
    const pool = s.customers.filter((c) => filter(c) && quoted.has(c.id) && c.name);
    return pool[Math.floor(Math.random() * pool.length)];
  };

  switch (body.action) {
    case "incoming": {
      let customer: Customer | undefined;
      if (body.kind === "sticky") customer = withQuote((c) => c.assigned_agent_id === me.id);
      if (body.kind === "fallback") customer = withQuote((c) => !!c.assigned_agent_id && c.assigned_agent_id !== me.id);
      if (!customer) {
        let phone = "";
        do phone = `+573${Math.floor(Math.random() * 3) + 1}${Math.floor(Math.random() * 10)}${String(Math.floor(Math.random() * 10_000_000)).padStart(7, "0")}`;
        while (s.customers.some((c) => c.phone_e164 === phone));
        customer = { id: newId(s), phone_e164: phone, name: null, vehicle: null, notes: null, assigned_agent_id: null, assigned_at: null, created_at: nowIso() };
        s.customers.push(customer);
      }
      const reason = body.kind === "sticky" ? "sticky" : body.kind === "fallback" ? "fallback" : "new";
      const call = startInbound(customer, reason);
      return { callId: call.id, customerPhone: customer.phone_e164, reason };
    }
    case "queue": {
      const customer = withQuote((c) => c.assigned_agent_id === me.id);
      if (!customer) return { ok: false };
      const call = startInbound(customer, "sticky_busy", "queued");
      return { callId: call.id };
    }
    case "answer": {
      const call = s.calls.find((c) => c.id === body.callId);
      if (!call) return { ok: false };
      const now = nowIso();
      call.status = "answered";
      call.agent_id = me.id;
      call.answered_at = now;
      s.attempts.push({ id: newId(s), call_id: call.id, agent_id: me.id, result: "answered", single_ring: call.routing_reason === "sticky", created_at: now });
      const cust = s.customers.find((c) => c.id === call.customer_id);
      if (cust && !cust.assigned_agent_id) {
        cust.assigned_agent_id = me.id;
        cust.assigned_at = now;
      }
      for (const cb of s.callbacks) if (cb.customer_id === call.customer_id && cb.status === "pendiente") Object.assign(cb, { status: "hecho", done_call_id: call.id, done_at: now });
      s.presence[me.id] = "in_call";
      return { ok: true };
    }
    case "end": {
      const call = s.calls.find((c) => c.id === body.callId || c.twilio_call_sid === body.callId);
      if (!call) return { ok: false };
      call.status = "completed";
      call.ended_at = nowIso();
      call.duration_seconds = Math.max(1, Math.round(body.seconds));
      if (s.presence[me.id] === "in_call") s.presence[me.id] = "available";
      return { ok: true };
    }
    case "missed": {
      const call = s.calls.find((c) => c.id === body.callId);
      if (!call || call.status !== "ringing") return { ok: false };
      s.attempts.push({ id: newId(s), call_id: call.id, agent_id: me.id, result: "no_answer", single_ring: true, created_at: nowIso() });
      call.status = "missed";
      call.ended_at = nowIso();
      call.duration_seconds = 20;
      const cust = s.customers.find((c) => c.id === call.customer_id);
      addCallback(s, call.customer_id, cust?.assigned_agent_id ?? me.id, call.id, "missed");
      return { ok: true };
    }
    case "hold": {
      const call = s.calls.find((c) => c.id === body.callId);
      if (!call) return { ok: false };
      call.status = "queued";
      call.agent_id = me.id;
      call.routing_reason = "agent_hold";
      call.started_at = nowIso();
      s.attempts.push({ id: newId(s), call_id: call.id, agent_id: me.id, result: "held", single_ring: true, created_at: nowIso() });
      return { ok: true };
    }
    case "dequeue": {
      const call = s.calls.filter((c) => c.agent_id === me.id && c.status === "queued").sort((a, b) => a.started_at.localeCompare(b.started_at))[0];
      if (!call) return { ok: false };
      const now = nowIso();
      call.status = "answered";
      call.answered_at = now;
      for (const cb of s.callbacks) if (cb.customer_id === call.customer_id && cb.status === "pendiente") Object.assign(cb, { status: "hecho", done_call_id: call.id, done_at: now });
      s.presence[me.id] = "in_call";
      return { ok: true, callId: call.id, callSid: call.twilio_call_sid };
    }
    case "outbound": {
      const to = toE164(body.to);
      if (!to) return { ok: false };
      let cust = s.customers.find((c) => c.phone_e164 === to);
      if (!cust) {
        cust = { id: newId(s), phone_e164: to, name: null, vehicle: null, notes: null, assigned_agent_id: null, assigned_at: null, created_at: nowIso() };
        s.customers.push(cust);
      }
      const now = nowIso();
      const call: Call = {
        id: newId(s),
        twilio_call_sid: `CAdemo${s.seq}`,
        direction: "outbound",
        customer_id: cust.id,
        line_id: null,
        from_number: line.virtual_number,
        to_number: to,
        agent_id: me.id,
        status: "answered",
        routing_reason: null,
        started_at: now,
        answered_at: now,
        ended_at: null,
        duration_seconds: null,
        voicemail_url: null,
        recording_url: null,
      };
      s.calls.push(call);
      if (!cust.assigned_agent_id) {
        cust.assigned_agent_id = me.id;
        cust.assigned_at = now;
      }
      if (body.callbackId) {
        const cb = s.callbacks.find((c) => c.id === body.callbackId);
        if (cb) Object.assign(cb, { status: "hecho", done_call_id: call.id, done_at: now });
      }
      s.presence[me.id] = "in_call";
      return { ok: true, callId: call.id, callSid: call.twilio_call_sid };
    }
  }
}
