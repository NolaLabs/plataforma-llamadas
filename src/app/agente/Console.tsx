"use client";
/**
 * Consola del comercial: softphone en el navegador (Twilio Voice SDK) + ficha del cliente +
 * nota post-llamada + clientes en espera + llamadas por devolver.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Device, type Call } from "@twilio/voice-sdk";
import { prettyPhone } from "@/lib/phone";

type Status = "available" | "paused" | "offline";

interface Note {
  outcome: string;
  part_requested: string | null;
  vehicle: string | null;
  quoted_price: number | null;
  notes: string | null;
  created_at: string;
}
interface HistoryItem {
  id: string;
  direction: string;
  status: string;
  started_at: string;
  duration_seconds: number | null;
  agents: { name: string } | null;
  call_notes: Note[];
}
interface Lookup {
  customer: { id: string; phone_e164: string; name: string | null; vehicle: string | null; agents: { name: string } | null } | null;
  history: HistoryItem[];
}
interface Summary {
  agent: { id: string; name: string; role: string; status: Status };
  queued: { id: string; started_at: string; customers: { phone_e164: string; name: string | null } }[];
  callbacks: {
    id: string;
    reason: string;
    created_at: string;
    due_at: string;
    customers: { id: string; phone_e164: string; name: string | null; vehicle: string | null };
    calls: { voicemail_url: string | null } | null;
  }[];
  recent: { id: string; status: string; direction: string; started_at: string; duration_seconds: number | null; customers: { phone_e164: string; name: string | null } | null }[];
}

const OUTCOMES: [string, string][] = [
  ["venta", "Venta"],
  ["cotizado", "Cotizado"],
  ["seguimiento", "Seguimiento"],
  ["no_interesado", "No interesado"],
  ["equivocado", "Número equivocado"],
  ["otro", "Otro"],
];
const REASON_LABEL: Record<string, string> = {
  missed: "Colgó sin ser atendido",
  voicemail: "Dejó buzón",
  after_hours: "Llamó fuera de horario",
  follow_up: "Seguimiento programado",
};

const fmtTime = (s: string) => new Date(s).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" });
const money = (n: number | null) => (n == null ? "" : n.toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }));

export default function Console() {
  const deviceRef = useRef<Device | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("offline");
  const [incoming, setIncoming] = useState<Call | null>(null);
  const [active, setActive] = useState<Call | null>(null);
  const [muted, setMuted] = useState(false);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [callInfo, setCallInfo] = useState<{ callRef: string; phone: string } | null>(null);
  const [noteFor, setNoteFor] = useState<{ callRef: string; phone: string } | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [dial, setDial] = useState("");
  const inCallRef = useRef(false);
  // Llamada que el servidor está creando hacia este navegador (atender cola / devolver llamada)
  const pendingOutRef = useRef<{ callRef: string; phone: string; at: number } | null>(null);
  const wireCallRef = useRef<(call: Call, ref: { callRef: string; phone: string }) => void>(() => {});
  const statusRef = useRef<Status>("offline");

  const heartbeat = useCallback(async (patch: { status?: Status; inCall?: boolean } = {}) => {
    await fetch("/api/agent/heartbeat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
  }, []);

  const refresh = useCallback(async () => {
    const r = await fetch("/api/agent/summary");
    if (r.ok) setSummary(await r.json());
  }, []);

  const loadCustomer = useCallback(async (phone: string) => {
    setLookup(null);
    const r = await fetch(`/api/customers/lookup?phone=${encodeURIComponent(phone)}`);
    if (r.ok) setLookup(await r.json());
  }, []);

  const changeStatus = useCallback(
    async (s: Status) => {
      statusRef.current = s;
      setStatus(s);
      await heartbeat({ status: s });
    },
    [heartbeat],
  );

  const wireCall = useCallback(
    (call: Call, ref: { callRef: string; phone: string }) => {
      setActive(call);
      setCallInfo(ref);
      inCallRef.current = true;
      heartbeat({ inCall: true });
      call.on("disconnect", () => {
        setActive(null);
        setMuted(false);
        inCallRef.current = false;
        heartbeat({ inCall: false });
        // El CallSid de las salientes se conoce cuando ya conectó
        const callRef = ref.callRef || call.parameters.CallSid;
        setNoteFor({ callRef, phone: ref.phone });
        refresh();
      });
    },
    [heartbeat, refresh],
  );

  // Inicializar softphone
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch("/api/token");
        if (!r.ok) throw new Error("No se pudo obtener el token. ¿Tu usuario está creado como comercial?");
        const { token } = await r.json();
        const device = new Device(token, { closeProtection: "Tienes una llamada activa", codecPreferences: ["opus", "pcmu"] as never });
        device.on("registered", () => !cancelled && setReady(true));
        device.on("error", (e) => setError(e.message));
        device.on("tokenWillExpire", async () => {
          const r2 = await fetch("/api/token");
          if (r2.ok) device.updateToken((await r2.json()).token);
        });
        device.on("incoming", (call: Call) => {
          // Pierna que pidió el propio comercial → se contesta sola
          const pending = pendingOutRef.current;
          if (pending && Date.now() - pending.at < 30000) {
            pendingOutRef.current = null;
            call.accept();
            wireCallRef.current(call, { callRef: pending.callRef, phone: pending.phone });
            return;
          }
          setIncoming(call);
          const phone = call.customParameters.get("customerPhone") ?? "";
          loadCustomer(phone);
          const clear = () => setIncoming((c) => (c === call ? null : c));
          call.on("cancel", clear);
          call.on("reject", clear);
          call.on("disconnect", clear);
        });
        await device.register();
        deviceRef.current = device;
        await changeStatus("available");
      } catch (e) {
        setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
      deviceRef.current?.destroy();
      navigator.sendBeacon?.("/api/agent/heartbeat", new Blob([JSON.stringify({ status: "offline", inCall: false })], { type: "application/json" }));
    };
  }, [changeStatus, loadCustomer]);

  // Heartbeat + refresco de datos
  useEffect(() => {
    refresh();
    const t = setInterval(() => {
      heartbeat();
      refresh();
    }, 15000);
    return () => clearInterval(t);
  }, [heartbeat, refresh]);

  useEffect(() => {
    wireCallRef.current = wireCall;
  }, [wireCall]);

  function accept() {
    if (!incoming) return;
    const callRef = incoming.customParameters.get("callId") ?? "";
    const phone = incoming.customParameters.get("customerPhone") ?? "";
    incoming.accept();
    wireCall(incoming, { callRef, phone });
    setIncoming(null);
  }

  async function holdIncoming() {
    if (!incoming) return;
    const callId = incoming.customParameters.get("callId");
    setIncoming(null);
    await fetch(`/api/calls/${callId}/hold`, { method: "POST" });
    refresh();
  }

  function rejectIncoming() {
    incoming?.reject();
    setIncoming(null);
  }

  async function attendQueued() {
    const next = summary?.queued[0];
    if (!next || active) return;
    await loadCustomer(next.customers.phone_e164);
    pendingOutRef.current = { callRef: next.id, phone: next.customers.phone_e164, at: Date.now() };
    const r = await fetch("/api/agent/attend-next", { method: "POST" });
    if (!r.ok) {
      pendingOutRef.current = null;
      setError("No se pudo conectar con el cliente en espera.");
      refresh();
    }
  }

  async function callOut(phone: string, callbackId?: string) {
    if (active) return;
    await loadCustomer(phone);
    // El id real llega en la respuesta; se marca pendiente antes para no perder la llamada entrante
    pendingOutRef.current = { callRef: "", phone, at: Date.now() };
    const r = await fetch("/api/agent/call-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, callbackId }),
    });
    if (!r.ok) {
      pendingOutRef.current = null;
      return setError("No se pudo iniciar la llamada. Revisa el número.");
    }
    const { callId, phone: e164 } = await r.json();
    if (pendingOutRef.current) pendingOutRef.current = { ...pendingOutRef.current, callRef: callId, phone: e164 };
    else setCallInfo({ callRef: callId, phone: e164 });
  }

  async function markCallback(id: string, s: "hecho" | "cancelado") {
    await fetch(`/api/callbacks/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: s }) });
    refresh();
  }

  const incomingReason = incoming?.customParameters.get("reason");

  return (
    <div className="min-h-screen">
      {/* Barra superior */}
      <header className="bg-white border-b border-gray-200 px-6 py-3 flex items-center gap-4">
        <h1 className="font-semibold">Central de llamadas</h1>
        <span className="text-sm text-gray-500">{summary?.agent.name}</span>
        <span className={`ml-2 inline-flex items-center gap-1 text-xs ${ready ? "text-green-700" : "text-gray-400"}`}>
          <span className={`h-2 w-2 rounded-full ${ready ? "bg-green-500" : "bg-gray-300"}`} />
          {ready ? "Teléfono conectado" : "Conectando…"}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {summary?.agent.role === "admin" && (
            <a href="/admin" className="text-sm underline text-gray-600 mr-3">
              Panel admin
            </a>
          )}
          {(["available", "paused"] as Status[]).map((s) => (
            <button
              key={s}
              onClick={() => changeStatus(s)}
              className={`px-3 py-1.5 rounded-md text-sm border ${status === s ? (s === "available" ? "bg-green-600 text-white border-green-600" : "bg-amber-500 text-white border-amber-500") : "bg-white border-gray-300"}`}
            >
              {s === "available" ? "Disponible" : "En pausa"}
            </button>
          ))}
        </div>
      </header>
      {error && <div className="bg-red-50 text-red-700 text-sm px-6 py-2">{error}</div>}

      <main className="p-6 grid gap-6 lg:grid-cols-3">
        {/* Columna llamada */}
        <section className="lg:col-span-2 space-y-6">
          {incoming && (
            <div className="rounded-xl border-2 border-green-500 bg-white p-5 shadow-lg">
              <p className="text-sm text-green-700 font-medium">
                Llamada entrante {incomingReason === "sticky" ? "· Cliente tuyo" : incomingReason === "fallback" ? "· Cliente de otro comercial" : "· Cliente nuevo"}
              </p>
              <p className="text-2xl font-semibold mt-1">{lookup?.customer?.name ?? prettyPhone(incoming.customParameters.get("customerPhone"))}</p>
              <div className="mt-4 flex gap-3">
                <button onClick={accept} className="px-5 py-2.5 rounded-lg bg-green-600 text-white font-medium">
                  Contestar
                </button>
                <button onClick={holdIncoming} className="px-5 py-2.5 rounded-lg bg-amber-500 text-white font-medium" title="El cliente escucha tu mensaje de espera y queda en tu cola">
                  Poner en espera
                </button>
                <button onClick={rejectIncoming} className="px-5 py-2.5 rounded-lg bg-gray-200 font-medium">
                  Rechazar
                </button>
              </div>
            </div>
          )}

          {active && (
            <div className="rounded-xl border border-gray-200 bg-white p-5">
              <p className="text-sm text-gray-500">En llamada con</p>
              <p className="text-2xl font-semibold">{lookup?.customer?.name ?? prettyPhone(callInfo?.phone)}</p>
              <div className="mt-4 flex gap-3">
                <button
                  onClick={() => {
                    active.mute(!muted);
                    setMuted(!muted);
                  }}
                  className="px-4 py-2 rounded-lg border border-gray-300"
                >
                  {muted ? "Activar micrófono" : "Silenciar"}
                </button>
                <button onClick={() => active.disconnect()} className="px-4 py-2 rounded-lg bg-red-600 text-white">
                  Colgar
                </button>
              </div>
            </div>
          )}

          {noteFor && !active && <NoteForm target={noteFor} lookup={lookup} onDone={() => { setNoteFor(null); refresh(); }} />}

          {(incoming || active || noteFor) && <CustomerCard lookup={lookup} />}

          {!incoming && !active && !noteFor && (
            <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-gray-500">
              {status === "available" ? "Esperando llamadas…" : "Estás en pausa: no te entran llamadas nuevas."}
              <div className="mt-6 flex justify-center gap-2">
                <input value={dial} onChange={(e) => setDial(e.target.value)} placeholder="Llamar a… 312 123 4567" className="rounded-md border border-gray-300 px-3 py-2 text-gray-900" />
                <button onClick={() => dial && callOut(dial)} className="px-4 py-2 rounded-md bg-gray-900 text-white">
                  Llamar
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Columna lateral */}
        <aside className="space-y-6">
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <h2 className="font-medium">Clientes esperándote</h2>
            {summary?.queued.length ? (
              <>
                <ul className="mt-2 text-sm space-y-1">
                  {summary.queued.map((q) => (
                    <li key={q.id}>
                      {q.customers.name ?? prettyPhone(q.customers.phone_e164)} · desde {new Date(q.started_at).toLocaleTimeString("es-CO", { timeStyle: "short" })}
                    </li>
                  ))}
                </ul>
                <button disabled={!!active} onClick={attendQueued} className="mt-3 w-full py-2 rounded-md bg-green-600 text-white disabled:opacity-40">
                  Atender siguiente
                </button>
              </>
            ) : (
              <p className="text-sm text-gray-500 mt-1">Nadie en espera.</p>
            )}
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <h2 className="font-medium">Por devolver ({summary?.callbacks.length ?? 0})</h2>
            <ul className="mt-2 space-y-3">
              {summary?.callbacks.map((c) => (
                <li key={c.id} className="text-sm border-t border-gray-100 pt-2">
                  <p className="font-medium">{c.customers.name ?? prettyPhone(c.customers.phone_e164)}</p>
                  <p className="text-gray-500">
                    {REASON_LABEL[c.reason] ?? c.reason} · {fmtTime(c.reason === "follow_up" ? c.due_at : c.created_at)}
                  </p>
                  {c.calls?.voicemail_url && (
                    <audio controls preload="none" src={`${c.calls.voicemail_url}.mp3`} className="mt-1 h-8 w-full" />
                  )}
                  <div className="mt-1 flex gap-2">
                    <button disabled={!!active} onClick={() => callOut(c.customers.phone_e164, c.id)} className="px-2 py-1 rounded bg-gray-900 text-white text-xs disabled:opacity-40">
                      Devolver llamada
                    </button>
                    <button onClick={() => markCallback(c.id, "hecho")} className="px-2 py-1 rounded border border-gray-300 text-xs">
                      Marcar hecha
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <h2 className="font-medium">Mis llamadas (24 h)</h2>
            <ul className="mt-2 text-sm space-y-1">
              {summary?.recent.map((c) => (
                <li key={c.id} className="flex justify-between gap-2">
                  <span>
                    {c.direction === "outbound" ? "↗" : "↙"} {c.customers?.name ?? prettyPhone(c.customers?.phone_e164)}
                  </span>
                  <span className="text-gray-500">{new Date(c.started_at).toLocaleTimeString("es-CO", { timeStyle: "short" })}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </main>
    </div>
  );
}

function CustomerCard({ lookup }: { lookup: Lookup | null }) {
  if (!lookup) return <div className="rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-500">Cargando historial…</div>;
  if (!lookup.customer || lookup.history.length <= 1)
    return <div className="rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-500">Cliente nuevo: sin historial previo.</div>;
  const c = lookup.customer;
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="font-medium">Historial del cliente</h2>
      <p className="text-sm text-gray-500">
        {prettyPhone(c.phone_e164)} {c.vehicle && `· ${c.vehicle}`} {c.agents && `· Asignado a ${c.agents.name}`}
      </p>
      <ul className="mt-3 space-y-3">
        {lookup.history.map((h) => (
          <li key={h.id} className="text-sm border-t border-gray-100 pt-2">
            <p className="text-gray-500">
              {fmtTime(h.started_at)} · {h.direction === "outbound" ? "Saliente" : "Entrante"} · {h.agents?.name ?? "sin atender"}
            </p>
            {h.call_notes.map((n, i) => (
              <p key={i}>
                <b>{OUTCOMES.find((o) => o[0] === n.outcome)?.[1] ?? n.outcome}</b>
                {n.part_requested && ` · ${n.part_requested}`}
                {n.vehicle && ` · ${n.vehicle}`}
                {n.quoted_price != null && <span className="font-semibold text-blue-700"> · Precio dado: {money(n.quoted_price)}</span>}
                {n.notes && <span className="block text-gray-600">{n.notes}</span>}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

function NoteForm({ target, lookup, onDone }: { target: { callRef: string; phone: string }; lookup: Lookup | null; onDone: () => void }) {
  const [outcome, setOutcome] = useState("cotizado");
  const [name, setName] = useState(lookup?.customer?.name ?? "");
  const [part, setPart] = useState("");
  const [vehicle, setVehicle] = useState(lookup?.customer?.vehicle ?? "");
  const [price, setPrice] = useState("");
  const [follow, setFollow] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!target.callRef) return onDone();
    setSaving(true);
    const body: Record<string, unknown> = { outcome };
    if (name) body.customerName = name;
    if (part) body.part_requested = part;
    if (vehicle) body.vehicle = vehicle;
    if (price) body.quoted_price = Number(price.replace(/\D/g, ""));
    if (follow) body.follow_up_at = new Date(follow).toISOString();
    if (notes) body.notes = notes;
    const r = await fetch(`/api/calls/${target.callRef}/note`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setSaving(false);
    if (!r.ok) return setErr("No se pudo guardar. Intenta de nuevo.");
    onDone();
  }

  const input = "mt-1 w-full rounded-md border border-gray-300 px-3 py-2";
  return (
    <form onSubmit={save} className="rounded-xl border-2 border-blue-500 bg-white p-5 space-y-3">
      <h2 className="font-medium">¿Qué pasó en la llamada con {prettyPhone(target.phone)}?</h2>
      <div className="flex flex-wrap gap-2">
        {OUTCOMES.map(([v, l]) => (
          <button type="button" key={v} onClick={() => setOutcome(v)} className={`px-3 py-1.5 rounded-full text-sm border ${outcome === v ? "bg-blue-600 text-white border-blue-600" : "border-gray-300"}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="grid sm:grid-cols-2 gap-3 text-sm">
        <label>Nombre del cliente<input value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
        <label>Vehículo (marca, modelo, año)<input value={vehicle} onChange={(e) => setVehicle(e.target.value)} className={input} /></label>
        <label>Pieza / referencia<input value={part} onChange={(e) => setPart(e.target.value)} className={input} /></label>
        <label>Precio cotizado (COP)<input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className={input} /></label>
        <label>Volver a llamar el<input type="datetime-local" value={follow} onChange={(e) => setFollow(e.target.value)} className={input} /></label>
      </div>
      <label className="block text-sm">Notas<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={input} /></label>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-3">
        <button disabled={saving} className="px-4 py-2 rounded-md bg-blue-600 text-white disabled:opacity-50">{saving ? "Guardando…" : "Guardar"}</button>
        <button type="button" onClick={onDone} className="px-4 py-2 rounded-md border border-gray-300">Omitir</button>
      </div>
    </form>
  );
}
