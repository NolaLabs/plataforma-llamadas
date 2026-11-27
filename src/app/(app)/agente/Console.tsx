"use client";
/**
 * Consola del comercial: softphone en el navegador (Twilio Voice SDK) + ficha del cliente +
 * nota de la llamada + clientes en espera + llamadas por devolver.
 *
 * En modo demostración el teléfono es simulado (lib/client/phone.ts) y aparece un panel para
 * provocar llamadas de ejemplo; el resto del flujo es idéntico.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Device } from "@twilio/voice-sdk";
import {
  CalendarClock,
  Car,
  Check,
  Hourglass,
  Mic,
  MicOff,
  Pause,
  Phone,
  PhoneCall as PhoneCallIcon,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Play,
  RotateCcw,
  Sparkles,
  Voicemail,
  X,
} from "lucide-react";
import { Avatar, Button, Chip, Dot, Empty, Input, PriceTag, Segmented, Spinner, cn } from "@/components/ui";
import { CustomerHistory, lastQuote } from "@/components/call/CustomerHistory";
import { NoteForm } from "@/components/call/NoteForm";
import { prettyPhone } from "@/lib/phone";
import { clock, dayKey, duration, firstName, minutes, when } from "@/lib/format";
import { CALLBACK_REASON } from "@/lib/labels";
import { DemoDevice, type PhoneCall, type PhoneDevice } from "@/lib/client/phone";
import { api, voicemailSrc, type Lookup, type Summary } from "@/lib/types";

type Status = "available" | "paused" | "offline";
type PhoneState = "connecting" | "ready" | "error";

interface Session {
  key: string;
  phone: string;
  direction: "inbound" | "outbound";
  /** id interno de la llamada (entrantes y cola); en salientes se usa el CallSid al conectar */
  callRef: string;
  call: PhoneCall;
  connectedAt: number | null;
  ended: boolean;
  /** La nota ya se guardó (se puede guardar en plena llamada). */
  saved: boolean;
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export default function Console() {
  const deviceRef = useRef<PhoneDevice | null>(null);
  const [phoneState, setPhoneState] = useState<PhoneState>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const [status, setStatus] = useState<Status>("offline");
  const [incoming, setIncoming] = useState<PhoneCall | null>(null);
  const [active, setActive] = useState<PhoneCall | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [muted, setMuted] = useState(false);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [dial, setDial] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const statusRef = useRef<Status>("offline");

  const heartbeat = useCallback(async (patch: { status?: Status; inCall?: boolean } = {}) => {
    await fetch("/api/agent/heartbeat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
  }, []);

  const refresh = useCallback(async () => {
    const r = await fetch("/api/agent/summary", { cache: "no-store" });
    if (r.ok) setSummary(await r.json());
  }, []);

  const loadCustomer = useCallback(async (phone: string) => {
    setLookup(null);
    const r = await fetch(`/api/customers/lookup?phone=${encodeURIComponent(phone)}`, { cache: "no-store" });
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

  const notify = useCallback((msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash((m) => (m === msg ? null : m)), 3200);
  }, []);

  const wireCall = useCallback(
    (call: PhoneCall, ref: { callRef: string; phone: string; direction: "inbound" | "outbound"; connected: boolean }) => {
      setActive(call);
      setMuted(false);
      setSession({ key: `${Date.now()}`, phone: ref.phone, direction: ref.direction, callRef: ref.callRef, call, connectedAt: ref.connected ? Date.now() : null, ended: false, saved: false });
      heartbeat({ inCall: true });
      call.on("accept", () => setSession((s) => (s && s.call === call && !s.connectedAt ? { ...s, connectedAt: Date.now() } : s)));
      call.on("disconnect", () => {
        setActive((c) => (c === call ? null : c));
        setMuted(false);
        heartbeat({ inCall: false });
        // Con la nota ya guardada no hay nada más que hacer: vuelve a quedar esperando llamadas.
        setSession((s) => (s && s.call === call ? (s.saved ? null : { ...s, ended: true }) : s));
        refresh();
      });
    },
    [heartbeat, refresh],
  );

  // Inicializar el teléfono
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch("/api/token");
        if (!r.ok) throw new Error("No se pudo obtener el acceso al teléfono. ¿Tu usuario está creado como comercial?");
        const data = (await r.json()) as { token: string | null; demo?: boolean };
        let device: PhoneDevice;
        if (data.demo) {
          setDemo(true);
          device = new DemoDevice();
        } else {
          const twilioDevice = new Device(data.token!, { closeProtection: "Tienes una llamada activa", codecPreferences: ["opus", "pcmu"] as never });
          device = twilioDevice as unknown as PhoneDevice;
        }
        device.on("registered", () => !cancelled && setPhoneState("ready"));
        device.on("error", (e) => {
          setError((e as Error).message);
          setPhoneState("error");
        });
        device.on("tokenWillExpire", async () => {
          const r2 = await fetch("/api/token");
          if (r2.ok) device.updateToken((await r2.json()).token);
        });
        device.on("incoming", (c) => {
          const call = c as PhoneCall;
          setIncoming(call);
          const phone = call.customParameters.get("customerPhone") ?? "";
          loadCustomer(phone);
          const clear = () => setIncoming((x) => (x === call ? null : x));
          call.on("cancel", clear);
          call.on("reject", clear);
          call.on("disconnect", clear);
        });
        await device.register();
        deviceRef.current = device;
        await changeStatus("available");
      } catch (e) {
        setError((e as Error).message);
        setPhoneState("error");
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

  // "Llamar" desde la ficha de un cliente: /agente?llamar=+57…
  useEffect(() => {
    const target = new URLSearchParams(window.location.search).get("llamar");
    if (target) setDial(prettyPhone(target));
  }, []);

  // La pestaña avisa cuando suena, aunque esté detrás de otra.
  useEffect(() => {
    if (!incoming) return;
    const original = document.title;
    const who = prettyPhone(incoming.customParameters.get("customerPhone"));
    let on = true;
    const t = setInterval(() => {
      document.title = on ? `Llamada entrante · ${who}` : original;
      on = !on;
    }, 900);
    return () => {
      clearInterval(t);
      document.title = original;
    };
  }, [incoming]);

  function accept() {
    if (!incoming) return;
    const callRef = incoming.customParameters.get("callId") ?? "";
    const phone = incoming.customParameters.get("customerPhone") ?? "";
    incoming.accept();
    wireCall(incoming, { callRef, phone, direction: "inbound", connected: true });
    setIncoming(null);
  }

  async function holdIncoming() {
    if (!incoming) return;
    const callId = incoming.customParameters.get("callId");
    (incoming as PhoneCall & { cancelSilently?: () => void }).cancelSilently?.();
    setIncoming(null);
    await fetch(`/api/calls/${callId}/hold`, { method: "POST" });
    notify("El cliente quedó esperándote con tu mensaje.");
    refresh();
  }

  function rejectIncoming() {
    incoming?.reject();
    setIncoming(null);
  }

  async function attendQueued() {
    const next = summary?.queued[0];
    if (!next || !deviceRef.current) return;
    await loadCustomer(next.customers.phone_e164);
    const call = await deviceRef.current.connect({ params: { action: "dequeue" } });
    wireCall(call, { callRef: next.id, phone: next.customers.phone_e164, direction: "inbound", connected: false });
  }

  async function callOut(phone: string, callbackId?: string) {
    if (!deviceRef.current || active) return;
    await loadCustomer(phone);
    const params: Record<string, string> = { action: "call", To: phone };
    if (callbackId) params.callbackId = callbackId;
    const call = await deviceRef.current.connect({ params });
    wireCall(call, { callRef: "", phone, direction: "outbound", connected: false });
  }

  async function markCallback(id: string, s: "hecho" | "cancelado") {
    await api(`/api/callbacks/${id}`, { method: "PATCH", json: { status: s } });
    notify(s === "hecho" ? "Devolución marcada como hecha." : "Devolución descartada.");
    refresh();
  }

  function closeSession(saved: boolean) {
    if (saved) notify("Nota guardada en el historial del cliente.");
    // Si se guardó en plena llamada, la llamada sigue: la sesión se cierra cuando cuelgue.
    if (saved && session && !session.ended) {
      setSession({ ...session, saved: true });
      return;
    }
    setSession(null);
    setLookup(null);
    refresh();
  }

  const inCall = !!active;

  return (
    <div className="min-h-dvh">
      <TopBar name={summary?.agent.name} status={status} onStatus={changeStatus} phoneState={phoneState} inCall={inCall} disabled={phoneState !== "ready"} />

      {error && (
        <div className="mx-4 mt-4 flex items-start gap-3 rounded-md border border-stop/30 bg-stop-soft px-4 py-3 text-[13.5px] text-stop-ink lg:mx-8">
          <PhoneOff className="mt-0.5 size-4 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">El teléfono no está conectado</p>
            <p className="mt-0.5 text-stop-ink/80">{error}</p>
          </div>
          <Button size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} onClick={() => window.location.reload()}>
            Reintentar
          </Button>
        </div>
      )}

      <main className="grid gap-6 px-4 py-6 lg:px-8 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="min-w-0 space-y-6">
          {incoming && <IncomingCard call={incoming} lookup={lookup} onAccept={accept} onHold={holdIncoming} onReject={rejectIncoming} />}

          {!incoming && session && active && (
            <ActiveCard
              session={session}
              lookup={lookup}
              muted={muted}
              onMute={() => {
                active.mute(!muted);
                setMuted(!muted);
              }}
              onHangup={() => active.disconnect()}
            />
          )}

          {!incoming && session && (
            <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
              {session.ended && <EndedBanner session={session} lookup={lookup} />}
              {session.saved ? (
                <div className="flex items-center gap-3 rounded-lg border border-go/25 bg-go-soft px-5 py-4 text-[14px] text-go-ink">
                  <Check className="size-5" />
                  Nota guardada. Puedes seguir hablando; al colgar vuelves a quedar disponible.
                </div>
              ) : (
                <NoteForm
                  key={session.key}
                  target={{ phone: session.phone, resolveRef: () => session.callRef || session.call.parameters.CallSid || "" }}
                  lookup={lookup}
                  live={!session.ended}
                  onDone={closeSession}
                />
              )}
              <HistoryPanel lookup={lookup} skip={session.callRef} />
            </div>
          )}

          {incoming && <HistoryPanel lookup={lookup} skip={incoming.customParameters.get("callId")} />}

          {!incoming && !session && (
            <Standby status={status} phoneState={phoneState} summary={summary} dial={dial} setDial={setDial} onCall={() => dial && callOut(dial)} />
          )}
        </section>

        <aside className="space-y-6">
          <QueuePanel summary={summary} disabled={inCall || !!incoming || phoneState !== "ready"} onAttend={attendQueued} />
          <CallbacksPanel summary={summary} disabled={inCall || phoneState !== "ready"} onCall={(phone, id) => callOut(phone, id)} onMark={markCallback} />
          <RecentPanel summary={summary} />
        </aside>
      </main>

      {demo && phoneState === "ready" && !incoming && !active && <DemoControls device={deviceRef.current as DemoDevice | null} onQueued={refresh} busy={!!session} />}

      {flash && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-md bg-ink px-4 py-2.5 text-[13.5px] text-white shadow-float animate-enter lg:left-[calc(50%+7.5rem)]">
          <Check className="size-4 text-go-bright" />
          {flash}
        </div>
      )}
    </div>
  );
}

/* ── Barra superior ──────────────────────────────────────────────────────────── */

function TopBar({
  name,
  status,
  onStatus,
  phoneState,
  inCall,
  disabled,
}: {
  name?: string;
  status: Status;
  onStatus: (s: Status) => void;
  phoneState: PhoneState;
  inCall: boolean;
  disabled: boolean;
}) {
  return (
    <header className="sticky top-14 z-20 border-b border-line bg-surface/90 backdrop-blur lg:top-0">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3.5 lg:px-8">
        <div className="min-w-0">
          <h1 className="text-[19px] font-semibold tracking-[-0.01em] wide">Consola</h1>
          <p className="text-[12.5px] text-muted">{name ? `Hola, ${firstName(name)}` : "Cargando…"}</p>
        </div>
        <PhoneIndicator state={phoneState} />
        <div className="ml-auto flex items-center gap-3">
          {inCall && (
            <Chip tone="busy" dot>
              En llamada
            </Chip>
          )}
          <Segmented<Status>
            label="Tu estado"
            value={status === "offline" ? "available" : status}
            onChange={(s) => !disabled && onStatus(s)}
            options={[
              {
                value: "available",
                label: (
                  <>
                    <Dot tone="go" pulse={status === "available" && !inCall} />
                    Disponible
                  </>
                ),
              },
              {
                value: "paused",
                label: (
                  <>
                    <Pause className="size-3.5 text-hold" strokeWidth={2.5} />
                    En pausa
                  </>
                ),
              },
            ]}
          />
        </div>
      </div>
    </header>
  );
}

function PhoneIndicator({ state }: { state: PhoneState }) {
  if (state === "connecting")
    return (
      <span className="inline-flex items-center gap-2 text-[12.5px] text-muted">
        <Spinner className="size-3.5" />
        Conectando el teléfono…
      </span>
    );
  if (state === "error")
    return (
      <span className="inline-flex items-center gap-2 text-[12.5px] font-medium text-stop-ink">
        <span className="size-2 rounded-full bg-stop" />
        Teléfono sin conexión
      </span>
    );
  return (
    <span className="inline-flex items-center gap-2 text-[12.5px] text-muted">
      <span className="size-2 rounded-full bg-go-bright" />
      Teléfono listo
    </span>
  );
}

/* ── Llamada entrante ────────────────────────────────────────────────────────── */

function ReasonChip({ reason, owner }: { reason: string | undefined; owner: string | null }) {
  if (reason === "sticky") return <Chip className="bg-busy text-white">Cliente tuyo</Chip>;
  if (reason === "fallback") return <Chip className="bg-hold text-white">{owner ? `Cliente de ${firstName(owner)}, que no contestó` : "Cliente de otro comercial"}</Chip>;
  return <Chip className="bg-white/[0.12] text-white">Cliente nuevo</Chip>;
}

function CallerIdentity({ name, phone, vehicle, big }: { name: string | null | undefined; phone: string; vehicle?: string | null; big?: boolean }) {
  return (
    <div className="min-w-0">
      {name ? (
        <>
          <p className={cn("truncate font-semibold tracking-[-0.02em] text-white", big ? "text-[34px] leading-[1.1]" : "text-[26px] leading-tight")}>{name}</p>
          <p className="mt-1 text-[19px] font-medium text-ink-soft figure">{prettyPhone(phone)}</p>
        </>
      ) : (
        <p className={cn("font-semibold text-white figure", big ? "text-[44px] leading-none" : "text-[32px] leading-none")}>{prettyPhone(phone)}</p>
      )}
      {vehicle && (
        <p className="mt-3 inline-flex items-center gap-2 text-[14px] text-ink-soft">
          <Car className="size-4 text-ink-muted" />
          {vehicle}
        </p>
      )}
    </div>
  );
}

/** "Laura le cotizó hace 3 días" / "Laura le cotizó el 12 nov". */
function quotedBy(by: string | null, iso: string) {
  const w = when(iso);
  const rel = /^(hace|hoy|ayer|ahora)/.test(w) ? w : `el ${w}`;
  return by ? `${firstName(by)} le cotizó ${rel}` : `Cotizado ${rel}`;
}

function QuoteStrip({ lookup }: { lookup: Lookup | null }) {
  if (!lookup) return <div className="h-[74px] animate-pulse rounded-md bg-white/[0.06]" />;
  const q = lastQuote(lookup.history);
  const prev = lookup.history.filter((h) => !["ringing", "answered", "queued"].includes(h.status)).length;

  if (!q)
    return (
      <div className="rounded-md bg-white/[0.06] px-4 py-3 text-[13.5px] text-ink-soft">
        {prev > 0 ? `Ha llamado ${prev} ${prev === 1 ? "vez" : "veces"} antes, sin precio anotado.` : "No hay cotizaciones anteriores para este número."}
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-white/[0.06] px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] text-ink-muted">{quotedBy(q.by, q.created_at)}</p>
        <p className="mt-0.5 truncate text-[15px] font-medium text-white">{q.part_requested ?? "Sin pieza anotada"}</p>
      </div>
      <PriceTag value={q.quoted_price!} size="lg" />
    </div>
  );
}

function IncomingCard({
  call,
  lookup,
  onAccept,
  onHold,
  onReject,
}: {
  call: PhoneCall;
  lookup: Lookup | null;
  onAccept: () => void;
  onHold: () => void;
  onReject: () => void;
}) {
  const phone = call.customParameters.get("customerPhone") ?? "";
  const reason = call.customParameters.get("reason");
  const c = lookup?.customer;
  return (
    <section aria-live="assertive" aria-label="Llamada entrante" className="overflow-hidden rounded-xl bg-ink text-white shadow-float animate-enter">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.07] px-6 py-4">
        <span className="grid size-9 place-items-center rounded-full bg-go-bright text-ink animate-ring">
          <PhoneIncoming className="size-[18px]" strokeWidth={2.2} />
        </span>
        <p className="text-[15px] font-semibold">Llamada entrante</p>
        <ReasonChip reason={reason} owner={c?.agents?.name ?? null} />
        <span className="ml-auto hidden text-[12.5px] text-ink-muted sm:block">Suena en tu computador</span>
      </div>
      <div className="grid gap-6 px-6 pt-6 pb-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-end">
        <CallerIdentity name={c?.name} phone={phone} vehicle={c?.vehicle} big />
        <QuoteStrip lookup={lookup} />
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.07] bg-white/[0.03] px-6 py-4">
        <Button variant="go" size="xl" onClick={onAccept} icon={<Phone className="size-5" />} className="min-w-44" autoFocus>
          Contestar
        </Button>
        <Button variant="on-dark" size="xl" onClick={onHold} icon={<Hourglass className="size-[18px]" />} title="El cliente escucha tu mensaje de espera y queda en tu cola">
          Poner en espera
        </Button>
        <Button variant="ghost" size="xl" onClick={onReject} className="text-[#ff9d99] hover:bg-stop/15 hover:text-[#ffb4b1]" icon={<X className="size-[18px]" />}>
          Rechazar
        </Button>
      </div>
    </section>
  );
}

/* ── Llamada en curso ────────────────────────────────────────────────────────── */

function ActiveCard({ session, lookup, muted, onMute, onHangup }: { session: Session; lookup: Lookup | null; muted: boolean; onMute: () => void; onHangup: () => void }) {
  const now = useNow(1000);
  const c = lookup?.customer;
  const seconds = session.connectedAt ? Math.floor((now - session.connectedAt) / 1000) : 0;
  return (
    <section aria-label="Llamada en curso" className="overflow-hidden rounded-xl bg-ink text-white shadow-float animate-enter">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.07] px-6 py-4">
        <span className={cn("grid size-9 place-items-center rounded-full", session.connectedAt ? "bg-busy text-white" : "bg-white/10 text-white")}>
          {session.direction === "outbound" ? <PhoneOutgoing className="size-[18px]" /> : <PhoneCallIcon className="size-[18px]" />}
        </span>
        <p className="text-[15px] font-semibold">{session.connectedAt ? "En llamada" : session.direction === "outbound" ? "Llamando…" : "Conectando…"}</p>
        {muted && (
          <Chip className="bg-hold text-white" icon={<MicOff className="size-3" />}>
            Micrófono silenciado
          </Chip>
        )}
        <span className="ml-auto text-[30px] leading-none font-semibold figure" aria-label="Duración de la llamada">
          {session.connectedAt ? duration(Math.max(seconds, 1)) : "0:00"}
        </span>
      </div>
      <div className="grid gap-6 px-6 pt-6 pb-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-end">
        <CallerIdentity name={c?.name} phone={session.phone} vehicle={c?.vehicle} />
        <QuoteStrip lookup={lookup} />
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.07] bg-white/[0.03] px-6 py-4">
        <Button variant="on-dark" size="lg" onClick={onMute} icon={muted ? <Mic className="size-[18px]" /> : <MicOff className="size-[18px]" />} aria-pressed={muted}>
          {muted ? "Activar micrófono" : "Silenciar"}
        </Button>
        <Button variant="stop" size="lg" onClick={onHangup} icon={<PhoneOff className="size-[18px]" />} className="ml-auto min-w-36">
          Colgar
        </Button>
      </div>
    </section>
  );
}

function EndedBanner({ session, lookup }: { session: Session; lookup: Lookup | null }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface px-5 py-3.5 shadow-lift 2xl:col-span-2">
      <span className="grid size-8 place-items-center rounded-full bg-ink/[0.06] text-muted">
        <PhoneOff className="size-4" />
      </span>
      <p className="text-[14px]">
        <span className="font-medium">Terminó la llamada</span>
        <span className="text-muted"> con {lookup?.customer?.name ?? prettyPhone(session.phone)}</span>
      </p>
    </div>
  );
}

function HistoryPanel({ lookup, skip }: { lookup: Lookup | null; skip?: string | null }) {
  const c = lookup?.customer;
  const count = lookup?.history.filter((h) => h.id !== skip).length ?? 0;
  return (
    <section className="rounded-lg border border-line bg-surface shadow-lift">
      <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
        <div>
          <h2 className="text-[15px] font-semibold">Historial del cliente</h2>
          <p className="text-[12.5px] text-muted">
            {c?.agents?.name ? `Cliente de ${c.agents.name}${c.assigned_at ? ` desde ${when(c.assigned_at)}` : ""}` : lookup ? "Todavía no tiene comercial asignado" : "Buscando sus llamadas anteriores…"}
          </p>
        </div>
        {count > 0 && (
          <Chip>
            {count} {count === 1 ? "llamada" : "llamadas"}
          </Chip>
        )}
      </header>
      <div className="scroll-quiet max-h-[560px] overflow-y-auto px-5 py-5">
        <CustomerHistory lookup={lookup} skipCallId={skip} />
      </div>
    </section>
  );
}

/* ── En espera de llamadas ───────────────────────────────────────────────────── */

function Standby({
  status,
  phoneState,
  summary,
  dial,
  setDial,
  onCall,
}: {
  status: Status;
  phoneState: PhoneState;
  summary: Summary | null;
  dial: string;
  setDial: (v: string) => void;
  onCall: () => void;
}) {
  const todayKey = dayKey();
  const today = (summary?.recent ?? []).filter((c) => dayKey(c.started_at) === todayKey);
  const answered = today.filter((c) => c.direction === "inbound" && ["completed", "answered"].includes(c.status)).length;
  const outbound = today.filter((c) => c.direction === "outbound").length;
  const talk = today.reduce((s, c) => s + (["completed", "answered"].includes(c.status) ? (c.duration_seconds ?? 0) : 0), 0);
  const ready = phoneState === "ready";
  const live = ready && status === "available";

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-xl border border-line bg-surface shadow-lift">
        <div className="flex flex-col gap-8 px-6 py-8 sm:px-10 sm:py-10 md:flex-row md:items-center">
          <div className="relative grid size-28 shrink-0 place-items-center">
            <span className={cn("absolute inset-0 rounded-full", live ? "bg-go-soft" : status === "paused" ? "bg-hold-soft" : "bg-ink/[0.05]")} />
            <span className={cn("absolute inset-5 rounded-full", live ? "bg-go-bright/25 animate-breathe" : "bg-transparent")} />
            <span className={cn("relative grid size-14 place-items-center rounded-full text-white", live ? "bg-go" : status === "paused" ? "bg-hold" : "bg-faint")}>
              {!ready ? <Spinner className="size-6" /> : status === "paused" ? <Pause className="size-6" strokeWidth={2.4} /> : <Phone className="size-6" />}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[26px] leading-tight font-semibold tracking-[-0.015em] wide">
              {!ready ? "Conectando tu teléfono" : status === "paused" ? "Estás en pausa" : "Estás disponible"}
            </h2>
            <p className="mt-2 max-w-[52ch] text-[14.5px] leading-relaxed text-muted">
              {!ready
                ? "En unos segundos queda listo para recibir llamadas en este computador."
                : status === "paused"
                  ? "No te entran clientes nuevos. Si un cliente tuyo llama, se pasa a otro comercial o queda por devolver, según los ajustes."
                  : "Cuando entre una llamada suena aquí, y antes de contestar ves quién es y qué precio se le dio. Mantén esta pestaña abierta y la diadema puesta."}
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-3 border-t border-line">
          {[
            ["Atendidas hoy", String(answered)],
            ["Devueltas", String(outbound)],
            ["Tiempo hablando", talk ? minutes(talk) : "0 min"],
          ].map(([label, value], i) => (
            <div key={label} className={cn("px-4 py-4 sm:px-10", i > 0 && "border-l border-line")}>
              <dt className="text-[12.5px] text-muted">{label}</dt>
              <dd className="mt-1 text-[19px] leading-none font-semibold whitespace-nowrap sm:text-[24px] figure">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-lg border border-line bg-surface px-5 py-4 shadow-lift">
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            onCall();
          }}
        >
          <label className="flex-1">
            <span className="mb-1.5 block text-[13px] font-medium">Llamar a un número</span>
            <Input value={dial} onChange={(e) => setDial(e.target.value)} placeholder="312 123 4567" inputMode="tel" className="text-[16px] figure" />
          </label>
          <Button type="submit" variant="primary" disabled={!dial.trim() || !ready} icon={<PhoneOutgoing className="size-4" />}>
            Llamar
          </Button>
        </form>
        <p className="mt-2 text-[12.5px] text-muted">El cliente ve el número de la empresa, no el tuyo.</p>
      </section>
    </div>
  );
}

/* ── Columna lateral ─────────────────────────────────────────────────────────── */

function RailPanel({ title, count, tone, children }: { title: string; count?: number; tone?: "hold" | "stop"; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-surface shadow-lift">
      <header className="flex items-center gap-2 px-5 pt-4 pb-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {count != null && count > 0 && (
          <span className={cn("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11.5px] font-semibold tnum", tone === "hold" ? "bg-hold text-white" : tone === "stop" ? "bg-stop text-white" : "bg-ink/[0.08] text-ink")}>
            {count}
          </span>
        )}
      </header>
      {children}
    </section>
  );
}

function QueuePanel({ summary, disabled, onAttend }: { summary: Summary | null; disabled: boolean; onAttend: () => void }) {
  const now = useNow(1000);
  const queued = summary?.queued ?? [];
  return (
    <RailPanel title="Te están esperando" count={queued.length} tone="hold">
      {queued.length === 0 ? (
        <p className="px-5 pb-4 text-[13px] leading-relaxed text-muted">Nadie en espera. Si un cliente tuyo llama mientras hablas, queda aquí escuchando tu mensaje.</p>
      ) : (
        <div className="px-5 pb-5">
          <ul className="space-y-2">
            {queued.map((q, i) => {
              const wait = Math.max(0, Math.floor((now - new Date(q.started_at).getTime()) / 1000));
              return (
                <li key={q.id} className={cn("flex items-center gap-3 rounded-md px-3 py-2.5", i === 0 ? "bg-hold-soft" : "bg-sunken")}>
                  <Hourglass className={cn("size-4 shrink-0", i === 0 ? "text-hold-ink" : "text-muted")} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{q.customers.name ?? prettyPhone(q.customers.phone_e164)}</span>
                    <span className="block text-[12.5px] text-muted">Desde las {clock(q.started_at)}</span>
                  </span>
                  <span className={cn("text-[15px] font-semibold figure", wait > 90 ? "text-stop-ink" : "text-hold-ink")}>{duration(wait) || "0:00"}</span>
                </li>
              );
            })}
          </ul>
          <Button variant="go" size="lg" className="mt-3 w-full" disabled={disabled} onClick={onAttend} icon={<Phone className="size-4" />}>
            Atender al siguiente
          </Button>
        </div>
      )}
    </RailPanel>
  );
}

function CallbacksPanel({
  summary,
  disabled,
  onCall,
  onMark,
}: {
  summary: Summary | null;
  disabled: boolean;
  onCall: (phone: string, id: string) => void;
  onMark: (id: string, s: "hecho" | "cancelado") => void;
}) {
  const [showAll, setShowAll] = useState(false);
  // Primero lo que ya toca devolver; después los seguimientos programados para más adelante.
  const now = Date.now();
  const isLater = (c: Summary["callbacks"][number]) => c.reason === "follow_up" && new Date(c.due_at).getTime() > now;
  const due = (summary?.callbacks ?? []).filter((c) => !isLater(c));
  const later = (summary?.callbacks ?? []).filter(isLater).sort((a, b) => a.due_at.localeCompare(b.due_at));
  const all = [...due, ...later];
  const items = showAll ? all : all.slice(0, 5);
  return (
    <RailPanel title="Por devolver" count={due.length} tone="stop">
      {!summary ? (
        <div className="space-y-2 px-5 pb-5">
          <div className="h-16 animate-pulse rounded-md bg-ink/[0.05]" />
          <div className="h-16 animate-pulse rounded-md bg-ink/[0.05]" />
        </div>
      ) : all.length === 0 ? (
        <p className="flex items-center gap-2 px-5 pb-4 text-[13px] text-muted">
          <Check className="size-4 text-go-ink" />
          Estás al día: no tienes llamadas por devolver.
        </p>
      ) : (
        <>
        <ul className="divide-y divide-line border-t border-line">
          {items.map((c, i) => {
            const r = CALLBACK_REASON[c.reason] ?? { label: c.reason, tone: "neutral" as const };
            const firstLater = isLater(c) && (i === 0 || !isLater(items[i - 1]));
            const Icon = c.reason === "voicemail" ? Voicemail : c.reason === "follow_up" ? CalendarClock : PhoneMissed;
            const due = new Date(c.due_at).getTime();
            const future = c.reason === "follow_up" && due > Date.now();
            return (
              <li key={c.id} className="px-5 py-3.5">
                {firstLater && <p className="-mx-5 -mt-3.5 mb-3.5 border-b border-line bg-sunken px-5 py-2 text-[12.5px] font-medium text-muted">Programadas para después</p>}
                <div className="flex items-start gap-3">
                  <Avatar name={c.customers.name ?? "#"} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium">{c.customers.name ?? prettyPhone(c.customers.phone_e164)}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-muted">
                      <Icon className={cn("size-3.5", r.tone === "stop" ? "text-stop" : r.tone === "hold" ? "text-hold" : "text-busy")} />
                      {r.label}
                    </p>
                    <p className={cn("text-[12.5px]", future ? "text-busy-ink" : "text-muted")}>
                      {future
                        ? `Para el ${new Date(c.due_at).toLocaleString("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}`
                        : c.reason === "follow_up"
                          ? `Tocaba ${when(c.due_at)}`
                          : when(c.created_at)}
                    </p>
                  </div>
                </div>
                {c.calls?.voicemail_url && <VoicemailPlayer src={voicemailSrc(c.calls.voicemail_url)} />}
                <div className="mt-2.5 flex gap-2 pl-11">
                  <Button size="sm" variant="primary" disabled={disabled} onClick={() => onCall(c.customers.phone_e164, c.id)} icon={<PhoneOutgoing className="size-3.5" />}>
                    Devolver
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => onMark(c.id, "hecho")} icon={<Check className="size-3.5" />}>
                    Ya quedó
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
        {all.length > 5 && (
          <button type="button" onClick={() => setShowAll(!showAll)} className="w-full border-t border-line py-3 text-[13px] font-medium text-busy-ink hover:bg-sunken">
            {showAll ? "Mostrar menos" : `Ver las ${all.length} por devolver`}
          </button>
        )}
        </>
      )}
    </RailPanel>
  );
}

export function VoicemailPlayer({ src, className }: { src: string; className?: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [length, setLength] = useState(0);
  return (
    <div className={cn("mt-2.5 ml-11 flex items-center gap-3 rounded-md bg-hold-soft px-2.5 py-2", className)}>
      <button
        type="button"
        aria-label={playing ? "Pausar mensaje de voz" : "Escuchar mensaje de voz"}
        onClick={() => (playing ? ref.current?.pause() : ref.current?.play())}
        className="grid size-7 shrink-0 place-items-center rounded-full bg-hold text-white"
      >
        {playing ? <Pause className="size-3.5" strokeWidth={2.5} /> : <Play className="ml-0.5 size-3.5" strokeWidth={2.5} />}
      </button>
      <span className="relative h-1 flex-1 overflow-hidden rounded-full bg-hold/20">
        <span className="absolute inset-y-0 left-0 rounded-full bg-hold transition-[width] duration-200" style={{ width: `${length ? (progress / length) * 100 : 0}%` }} />
      </span>
      <span className="w-9 text-right text-[12px] font-medium text-hold-ink tnum">{length ? duration(Math.max(1, Math.round(length - progress))) : "—"}</span>
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
        onLoadedMetadata={(e) => setLength(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setProgress(e.currentTarget.currentTime)}
      />
    </div>
  );
}

function RecentPanel({ summary }: { summary: Summary | null }) {
  const items = (summary?.recent ?? []).slice(0, 12);
  return (
    <RailPanel title="Tus últimas llamadas">
      {items.length === 0 ? (
        <Empty title="Sin llamadas en las últimas 24 horas" className="py-6" />
      ) : (
        <ul className="px-2 pb-3">
          {items.map((c) => {
            const lost = ["missed", "abandoned", "voicemail"].includes(c.status);
            const Icon = c.direction === "outbound" ? PhoneOutgoing : lost ? PhoneMissed : PhoneIncoming;
            return (
              <li key={c.id} className="flex items-center gap-3 rounded-md px-3 py-2">
                <Icon className={cn("size-4 shrink-0", lost ? "text-stop" : c.direction === "outbound" ? "text-faint" : "text-go-ink")} aria-label={c.direction === "outbound" ? "Saliente" : lost ? "Perdida" : "Entrante"} />
                <span className="min-w-0 flex-1 truncate text-[13.5px]">{c.customers?.name ?? prettyPhone(c.customers?.phone_e164)}</span>
                <span className="text-[12.5px] text-muted tnum">{clock(c.started_at)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </RailPanel>
  );
}

/* ── Demostración ────────────────────────────────────────────────────────────── */

function DemoControls({ device, onQueued, busy }: { device: DemoDevice | null; onQueued: () => void; busy: boolean }) {
  // Abierto en escritorio; en pantallas chicas arranca como botón para no tapar la consola.
  const [open, setOpen] = useState(() => typeof window === "undefined" || window.innerWidth >= 1024);
  if (!device) return null;
  const options: { label: string; hint: string; run: () => void }[] = [
    { label: "Un cliente tuyo vuelve a llamar", hint: "Suena solo a ti, con su historial y su precio", run: () => device.simulateIncoming("sticky") },
    { label: "Llama un cliente nuevo", hint: "Quien conteste queda asignado", run: () => device.simulateIncoming("new") },
    { label: "Cliente de otro comercial", hint: "Su comercial no contestó y pasó a ti", run: () => device.simulateIncoming("fallback") },
    {
      label: "Un cliente tuyo queda esperándote",
      hint: "Como si llamara mientras hablas",
      run: async () => {
        await fetch("/api/demo/simulate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "queue" }) });
        onQueued();
      },
    },
  ];
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="fixed right-6 bottom-6 z-40 inline-flex h-11 items-center gap-2 rounded-full bg-ink px-4 text-[13.5px] font-medium text-white shadow-float">
        <Sparkles className="size-4 text-tag" />
        Simular llamada
      </button>
    );
  return (
    <div className="fixed right-6 bottom-6 z-40 w-[300px] overflow-hidden rounded-lg bg-ink text-white shadow-float animate-enter">
      <div className="flex items-center gap-2 px-4 pt-3.5 pb-2">
        <span className="rounded-xs bg-tag px-1.5 py-px text-[11px] font-semibold text-ink">Demo</span>
        <p className="text-[13.5px] font-semibold">Simular una llamada</p>
        <button type="button" aria-label="Ocultar" onClick={() => setOpen(false)} className="ml-auto grid size-7 place-items-center rounded-sm text-ink-muted hover:bg-ink-2 hover:text-white">
          <X className="size-4" />
        </button>
      </div>
      {busy && <p className="px-4 pb-1 text-[12px] text-ink-muted">Guarda u omite la nota antes de simular otra.</p>}
      <ul className="px-2 pb-2">
        {options.map((o) => (
          <li key={o.label}>
            <button type="button" disabled={busy} onClick={o.run} className="w-full rounded-md px-2.5 py-2 text-left transition-colors hover:bg-ink-2 disabled:opacity-40">
              <span className="block text-[13.5px] font-medium">{o.label}</span>
              <span className="block text-[12px] text-ink-muted">{o.hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
