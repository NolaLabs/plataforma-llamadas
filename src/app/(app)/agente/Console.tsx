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
import { Button, Chip, Dot, Empty, PriceTag, Segmented, Spinner, cn } from "@/components/ui";
import { AgentAvatar, useMember, useMemberColor, useRefreshTeam } from "@/components/team";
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
  const refreshTeam = useRefreshTeam();
  // Llamada que el servidor está creando hacia este navegador (atender la cola / devolver llamada):
  // cuando llega, se contesta sola.
  const pendingOutRef = useRef<{ callRef: string; phone: string; direction: "inbound" | "outbound"; at: number } | null>(null);
  const wireCallRef = useRef<typeof wireCall | null>(null);

  const heartbeat = useCallback(
    async (patch: { status?: Status; inCall?: boolean } = {}) => {
      await fetch("/api/agent/heartbeat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      // Si cambió algo, la barra del equipo lo muestra de una vez.
      if (patch.status || patch.inCall !== undefined) refreshTeam();
    },
    [refreshTeam],
  );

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
          // Pierna que pidió el propio comercial → se contesta sola
          const pending = pendingOutRef.current;
          if (pending && Date.now() - pending.at < 30000) {
            pendingOutRef.current = null;
            call.accept();
            wireCallRef.current?.(call, { callRef: pending.callRef, phone: pending.phone, direction: pending.direction, connected: true });
            return;
          }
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

  useEffect(() => {
    wireCallRef.current = wireCall;
  }, [wireCall]);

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
    if (!next || active) return;
    await loadCustomer(next.customers.phone_e164);
    if (demo && deviceRef.current) {
      const call = await deviceRef.current.connect({ params: { action: "dequeue" } });
      wireCall(call, { callRef: next.id, phone: next.customers.phone_e164, direction: "inbound", connected: false });
      return;
    }
    // El servidor llama a este navegador y lo conecta con el cliente que espera (se contesta solo).
    pendingOutRef.current = { callRef: next.id, phone: next.customers.phone_e164, direction: "inbound", at: Date.now() };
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
    if (demo && deviceRef.current) {
      const params: Record<string, string> = { action: "call", To: phone };
      if (callbackId) params.callbackId = callbackId;
      const call = await deviceRef.current.connect({ params });
      wireCall(call, { callRef: "", phone, direction: "outbound", connected: false });
      return;
    }
    // El servidor llama primero a este navegador (se contesta solo) y luego marca al cliente.
    // El id real llega en la respuesta; se marca pendiente antes para no perder la llamada entrante.
    pendingOutRef.current = { callRef: "", phone, direction: "outbound", at: Date.now() };
    const r = await fetch("/api/agent/call-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, callbackId }),
    });
    if (!r.ok) {
      pendingOutRef.current = null;
      setError("No se pudo iniciar la llamada. Revisa el número.");
      return;
    }
    const { callId, phone: e164 } = (await r.json()) as { callId: string; phone: string };
    if (pendingOutRef.current) pendingOutRef.current = { ...pendingOutRef.current, callRef: callId, phone: e164 };
    // Si la llamada ya entró y se contestó sola, se le pone el id para que la nota quede en esa llamada.
    else setSession((s) => (s && s.direction === "outbound" && !s.callRef ? { ...s, callRef: callId, phone: e164 } : s));
    if (callbackId) refresh();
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
            <p className="font-medium">{phoneState === "error" ? "El teléfono no está conectado" : "No se pudo completar la llamada"}</p>
            <p className="mt-0.5 text-stop-ink/80">{error}</p>
          </div>
          {phoneState === "error" ? (
            <Button size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} onClick={() => window.location.reload()}>
              Reintentar
            </Button>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => setError(null)}>
              Cerrar
            </Button>
          )}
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
            <>
              <Standby status={status} phoneState={phoneState} summary={summary} dial={dial} setDial={setDial} onCall={() => dial && callOut(dial)} />
              {/* Mientras no suena nada, lo que hay que hacer: devolver llamadas */}
              <CallbacksBoard summary={summary} disabled={phoneState !== "ready"} onCall={(phone, id) => callOut(phone, id)} onMark={markCallback} />
            </>
          )}
        </section>

        <aside className="space-y-6">
          <QueuePanel summary={summary} disabled={inCall || !!incoming || phoneState !== "ready"} onAttend={attendQueued} />
          {(incoming || session) && <CallbacksPanel summary={summary} disabled={inCall || phoneState !== "ready"} onCall={(phone, id) => callOut(phone, id)} onMark={markCallback} />}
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
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-4 lg:px-8">
        <div className="min-w-0">
          <h1 className="text-[24px] leading-tight font-bold display">Consola</h1>
          <p className="mt-0.5 text-[13px] text-muted">{name ? `Hola, ${firstName(name)}` : "Cargando…"}</p>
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

/** Ondas que salen del teléfono. Lentas mientras esperas, rápidas cuando suena. */
function Radar({ fast, color, className }: { fast?: boolean; color: string; className?: string }) {
  const step = fast ? 0.5 : 1.2;
  return (
    <div aria-hidden className={cn("pointer-events-none absolute", className)}>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={cn("absolute inset-0 rounded-full border-[1.5px]", fast ? "animate-radar-fast" : "animate-radar")}
          style={{ borderColor: color, animationDelay: `${i * step}s` }}
        />
      ))}
    </div>
  );
}

/** Por qué te suena: cliente tuyo, de otra persona o nuevo. Con el color de su dueño. */
function ReasonChip({ reason, ownerId, ownerName, meName }: { reason: string | undefined; ownerId: string | null; ownerName: string | null; meName?: string }) {
  const owner = useMemberColor(ownerId ?? ownerName);
  const mine = useMember(ownerId ?? ownerName);
  if (reason === "sticky" || reason === "sticky_busy")
    return (
      <span className="inline-flex h-7 items-center gap-2 rounded-full bg-white pr-3 pl-1 text-[13px] font-semibold text-ink">
        <AgentAvatar agent={ownerId} name={ownerName ?? meName} size={20} />
        Cliente tuyo
      </span>
    );
  if (reason === "fallback")
    return (
      <span className="inline-flex h-7 items-center gap-2 rounded-full bg-white pr-3 pl-1 text-[13px] font-semibold text-ink">
        {mine ? <AgentAvatar agent={mine.id} name={mine.name} size={20} /> : <span className="size-5 rounded-full" style={{ background: owner.solid }} />}
        {ownerName ? `Cliente de ${firstName(ownerName)}, que no contestó` : "Cliente de otro comercial"}
      </span>
    );
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-semibold text-ink">
      <Sparkles className="size-3.5 text-hold" />
      Cliente nuevo
    </span>
  );
}

function CallerIdentity({ name, phone, vehicle, big }: { name: string | null | undefined; phone: string; vehicle?: string | null; big?: boolean }) {
  return (
    <div className="min-w-0">
      {name ? (
        <>
          <p className={cn("font-bold text-balance text-white display", big ? "text-[40px] leading-[1.02] sm:text-[52px]" : "text-[32px] leading-[1.05] sm:text-[40px]")}>{name}</p>
          <p className="mt-2 text-[20px] font-medium text-white/75 figure">{prettyPhone(phone)}</p>
        </>
      ) : (
        <p className={cn("font-bold text-white figure", big ? "text-[44px] leading-none sm:text-[56px]" : "text-[36px] leading-none sm:text-[44px]")}>{prettyPhone(phone)}</p>
      )}
      {vehicle && (
        <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-black/15 px-3 py-1 text-[14px] font-medium text-white">
          <Car className="size-4 text-white/70" />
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

/** Lo último que se le cotizó: lo que hay que sostener en esta llamada. */
function QuoteStrip({ lookup }: { lookup: Lookup | null }) {
  if (!lookup) return <div className="h-[92px] animate-pulse rounded-lg bg-black/15" />;
  const q = lastQuote(lookup.history);
  const prev = lookup.history.filter((h) => !["ringing", "answered", "queued"].includes(h.status)).length;

  if (!q)
    return (
      <div className="rounded-lg bg-black/15 px-5 py-4 text-[14px] leading-relaxed text-white/80">
        {prev > 0 ? `Ha llamado ${prev} ${prev === 1 ? "vez" : "veces"} antes, sin precio anotado.` : "Primera vez que llama: no hay precios anteriores."}
      </div>
    );
  return (
    <div className="rounded-lg bg-black/20 px-5 py-4">
      <p className="text-[12.5px] font-medium text-white/70">{quotedBy(q.by, q.created_at)}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 text-[17px] font-semibold text-white">{q.part_requested ?? "Sin pieza anotada"}</p>
        <PriceTag value={q.quoted_price!} size="lg" />
      </div>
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
    <section
      aria-live="assertive"
      aria-label="Llamada entrante"
      className="relative isolate overflow-hidden rounded-2xl text-white shadow-float animate-enter"
      style={{ background: "radial-gradient(120% 140% at 100% 0%, #16b46a 0%, #0a8a4c 45%, #076b3a 100%)" }}
    >
      <Radar fast color="rgb(255 255 255 / 0.35)" className="-top-40 -right-40 size-[560px]" />
      <div className="relative flex flex-wrap items-center gap-3 px-6 pt-5 sm:px-8">
        <span className="grid size-10 place-items-center rounded-full bg-white text-go">
          <PhoneIncoming className="size-5 animate-shake" strokeWidth={2.4} />
        </span>
        <p className="text-[16px] font-semibold">Te está llamando</p>
        <ReasonChip reason={reason} ownerId={c?.assigned_agent_id ?? null} ownerName={c?.agents?.name ?? null} />
      </div>
      <div className="relative grid gap-6 px-6 pt-6 pb-7 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
        <CallerIdentity name={c?.name} phone={phone} vehicle={c?.vehicle} big />
        <QuoteStrip lookup={lookup} />
      </div>
      <div className="relative flex flex-wrap items-center gap-3 bg-black/15 px-6 py-4 sm:px-8">
        <Button size="xl" onClick={onAccept} icon={<Phone className="size-5" />} className="min-w-48 bg-white font-semibold text-go hover:bg-go-soft" autoFocus>
          Contestar
        </Button>
        <Button variant="on-dark" size="xl" onClick={onHold} icon={<Hourglass className="size-[18px]" />} title="El cliente escucha tu mensaje de espera y queda en tu cola">
          Poner en espera
        </Button>
        <Button variant="ghost" size="xl" onClick={onReject} className="text-white/75 hover:bg-black/15 hover:text-white" icon={<X className="size-[18px]" />}>
          Rechazar
        </Button>
        <span className="ml-auto hidden text-[13px] text-white/70 xl:block">Suena en tu computador</span>
      </div>
    </section>
  );
}

/* ── Llamada en curso ────────────────────────────────────────────────────────── */

function ActiveCard({ session, lookup, muted, onMute, onHangup }: { session: Session; lookup: Lookup | null; muted: boolean; onMute: () => void; onHangup: () => void }) {
  const now = useNow(1000);
  const c = lookup?.customer;
  const seconds = session.connectedAt ? Math.floor((now - session.connectedAt) / 1000) : 0;
  const connected = !!session.connectedAt;
  return (
    <section
      aria-label="Llamada en curso"
      className="relative isolate overflow-hidden rounded-2xl text-white shadow-float animate-enter"
      style={{ background: "radial-gradient(120% 140% at 100% 0%, #3d74ff 0%, #2353d6 45%, #1a3ea6 100%)" }}
    >
      {!connected && <Radar fast color="rgb(255 255 255 / 0.3)" className="-top-40 -right-40 size-[560px]" />}
      <div className="relative flex flex-wrap items-center gap-3 px-6 pt-5 sm:px-8">
        <span className="grid size-10 place-items-center rounded-full bg-white text-busy">
          {session.direction === "outbound" ? <PhoneOutgoing className="size-5" strokeWidth={2.4} /> : <PhoneCallIcon className="size-5" strokeWidth={2.4} />}
        </span>
        <p className="text-[16px] font-semibold">{connected ? "En llamada" : session.direction === "outbound" ? "Llamando…" : "Conectando…"}</p>
        {muted && (
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-hold px-3 text-[13px] font-semibold text-white">
            <MicOff className="size-3.5" />
            Te silenciaste
          </span>
        )}
        <span className="ml-auto text-[40px] leading-none font-bold sm:text-[52px] figure" aria-label="Duración de la llamada">
          {connected ? duration(Math.max(seconds, 1)) : "0:00"}
        </span>
      </div>
      <div className="relative grid gap-6 px-6 pt-4 pb-7 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
        <CallerIdentity name={c?.name} phone={session.phone} vehicle={c?.vehicle} />
        <QuoteStrip lookup={lookup} />
      </div>
      <div className="relative flex flex-wrap items-center gap-3 bg-black/15 px-6 py-4 sm:px-8">
        <Button variant="on-dark" size="lg" onClick={onMute} icon={muted ? <Mic className="size-[18px]" /> : <MicOff className="size-[18px]" />} aria-pressed={muted}>
          {muted ? "Activar micrófono" : "Silenciar"}
        </Button>
        <Button variant="stop" size="lg" onClick={onHangup} icon={<PhoneOff className="size-[18px]" />} className="ml-auto min-w-40 font-semibold">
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
  const paused = ready && status === "paused";

  return (
    <section className="relative isolate overflow-hidden rounded-2xl bg-ink text-white shadow-float">
      {paused && <div className="hazard h-2.5" aria-hidden />}

      <div className="relative flex items-start gap-6 px-6 pt-8 pb-8 sm:px-10 sm:pt-10">
        <div className="min-w-0 flex-1">
          <p className={cn("inline-flex items-center gap-2 text-[13px] font-medium", live ? "text-go-bright" : paused ? "text-[#f5b13d]" : "text-ink-muted")}>
            {!ready ? <Spinner className="size-3.5" /> : <span className={cn("size-2 rounded-full", live ? "bg-go-bright animate-breathe" : "bg-[#f5b13d]")} />}
            {!ready ? "Conectando el teléfono" : live ? "Recibiendo llamadas" : "Sin recibir llamadas nuevas"}
          </p>
          <h2 className="mt-3 text-[44px] leading-[0.95] font-bold sm:text-[64px] display">{!ready ? "Un momento…" : paused ? "En pausa" : "Disponible"}</h2>
          <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-white/70">
            {!ready
              ? "En unos segundos queda listo para recibir llamadas en este computador."
              : paused
                ? "No te entran clientes nuevos. Si un cliente tuyo llama, pasa a otra persona o queda por devolver, según los ajustes."
                : "Cuando entre una llamada suena aquí, y antes de contestar ves quién es y qué precio se le dio. Deja esta pestaña abierta y la diadema puesta."}
          </p>
        </div>
        <span
          className={cn(
            "relative mt-2 hidden size-24 shrink-0 place-items-center rounded-full sm:grid",
            live ? "bg-go-bright text-ink" : paused ? "bg-[#f5b13d] text-ink" : "bg-ink-3 text-ink-soft",
          )}
          aria-hidden
        >
          {live && <Radar color="rgb(18 183 106 / 0.6)" className="top-1/2 left-1/2 -z-10 size-[440px] -translate-x-1/2 -translate-y-1/2" />}
          {!ready ? <Spinner className="size-8" /> : paused ? <Pause className="size-10" strokeWidth={2.4} /> : <Phone className="size-10" strokeWidth={2} />}
        </span>
      </div>

      <dl className="relative grid grid-cols-3 border-t border-white/10">
        {[
          ["Atendidas hoy", String(answered)],
          ["Devueltas", String(outbound)],
          ["Hablando", talk ? minutes(talk) : "0 min"],
        ].map(([label, value], i) => (
          <div key={label} className={cn("px-4 py-5 sm:px-10", i > 0 && "border-l border-white/10")}>
            <dt className="text-[12.5px] text-white/60">{label}</dt>
            <dd className="mt-1.5 text-[19px] leading-none font-bold whitespace-nowrap sm:text-[34px] figure">{value}</dd>
          </div>
        ))}
      </dl>

      <form
        className="relative flex flex-col gap-3 border-t border-white/10 bg-black/20 px-6 py-4 sm:flex-row sm:items-center sm:px-10"
        onSubmit={(e) => {
          e.preventDefault();
          onCall();
        }}
      >
        <label className="flex min-w-0 flex-1 items-center gap-3">
          <PhoneOutgoing className="size-[18px] shrink-0 text-white/50" />
          <span className="sr-only">Llamar a un número</span>
          <input
            value={dial}
            onChange={(e) => setDial(e.target.value)}
            placeholder="Llamar a un número"
            inputMode="tel"
            className="h-11 w-full min-w-0 rounded-md border border-white/10 bg-white/[0.06] px-3.5 text-[17px] text-white placeholder:text-[15px] placeholder:text-white/45 focus:border-white/40 focus:outline-none figure"
          />
        </label>
        <Button type="submit" size="lg" disabled={!dial.trim() || !ready} className="bg-white text-ink hover:bg-white/90 disabled:bg-white/20 disabled:text-white/50">
          Llamar
        </Button>
        <p className="text-[12.5px] text-white/50 sm:hidden">El cliente ve el número de la empresa, no el tuyo.</p>
      </form>
    </section>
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

type Callback = Summary["callbacks"][number];
type CallbackActions = { disabled: boolean; onCall: (phone: string, id: string) => void; onMark: (id: string, s: "hecho" | "cancelado") => void };

/** Primero lo que ya toca devolver; después los seguimientos programados para más adelante. */
function splitCallbacks(summary: Summary | null) {
  const now = Date.now();
  const isLater = (c: Callback) => c.reason === "follow_up" && new Date(c.due_at).getTime() > now;
  const all = summary?.callbacks ?? [];
  return {
    due: all.filter((c) => !isLater(c)),
    later: all.filter(isLater).sort((a, b) => a.due_at.localeCompare(b.due_at)),
  };
}

function laterDate(iso: string) {
  return new Date(iso).toLocaleString("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function ReasonTile({ c, size = 8 }: { c: Callback; size?: 8 | 10 }) {
  const r = CALLBACK_REASON[c.reason] ?? { label: c.reason, tone: "neutral" as const };
  const Icon = c.reason === "voicemail" ? Voicemail : c.reason === "follow_up" ? CalendarClock : PhoneMissed;
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center",
        size === 10 ? "size-10 rounded-lg" : "size-8 rounded-md",
        r.tone === "stop" ? "bg-stop-soft text-stop" : r.tone === "hold" ? "bg-hold-soft text-hold-ink" : "bg-busy-soft text-busy",
      )}
      aria-hidden
    >
      <Icon className={size === 10 ? "size-[18px]" : "size-4"} />
    </span>
  );
}

/**
 * Por devolver, en grande: ocupa la consola mientras no suena nada, porque es lo que hay que hacer
 * entre llamada y llamada.
 */
function CallbacksBoard({ summary, disabled, onCall, onMark }: { summary: Summary | null } & CallbackActions) {
  const [showAllLater, setShowAllLater] = useState(false);
  const { due, later } = splitCallbacks(summary);
  const laterShown = showAllLater ? later : later.slice(0, 4);

  return (
    <section aria-label="Por devolver">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 className="flex items-center gap-2.5 text-[22px] font-bold display">
            Por devolver
            {due.length > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-stop px-2 text-[13px] font-semibold text-white tnum">{due.length}</span>}
          </h2>
          <p className="mt-1 text-[13.5px] text-muted">Clientes tuyos que llamaron y no alcanzaste a atender, y los seguimientos que ya tocan.</p>
        </div>
      </header>

      {!summary ? (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="h-36 animate-pulse rounded-xl bg-ink/[0.05]" />
          <div className="h-36 animate-pulse rounded-xl bg-ink/[0.05]" />
        </div>
      ) : due.length === 0 ? (
        <div className="flex items-center gap-4 rounded-xl border border-dashed border-line-strong px-6 py-6">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-go-soft text-go-ink">
            <Check className="size-5" strokeWidth={2.4} />
          </span>
          <div>
            <p className="text-[15px] font-semibold">Estás al día</p>
            <p className="text-[13.5px] text-muted">No tienes llamadas por devolver. Las que se pierdan aparecen aquí.</p>
          </div>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {due.map((c) => {
            const r = CALLBACK_REASON[c.reason] ?? { label: c.reason, tone: "neutral" as const };
            return (
              <li key={c.id} className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-lift">
                <div className="flex items-start gap-3">
                  <ReasonTile c={c} size={10} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15.5px] font-semibold">{c.customers.name ?? <span className="figure">{prettyPhone(c.customers.phone_e164)}</span>}</p>
                    <p className="mt-0.5 text-[13px] text-muted">
                      {r.label}, {c.reason === "follow_up" ? `tocaba ${when(c.due_at)}` : when(c.created_at)}
                    </p>
                    {c.customers.vehicle && (
                      <p className="mt-1.5 inline-flex items-center gap-1.5 text-[12.5px] text-ink/75">
                        <Car className="size-3.5 text-faint" />
                        {c.customers.vehicle}
                      </p>
                    )}
                  </div>
                </div>
                {c.calls?.voicemail_url && <VoicemailPlayer src={voicemailSrc(c.calls.voicemail_url)} inset={false} />}
                <div className="mt-auto flex items-center gap-2 pt-4">
                  <Button size="md" variant="primary" disabled={disabled} onClick={() => onCall(c.customers.phone_e164, c.id)} icon={<PhoneOutgoing className="size-4" />}>
                    Devolver
                  </Button>
                  <Button size="md" variant="ghost" onClick={() => onMark(c.id, "hecho")} icon={<Check className="size-4" />}>
                    Ya quedó
                  </Button>
                  {c.customers.name && <span className="ml-auto text-[12.5px] text-muted figure">{prettyPhone(c.customers.phone_e164)}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {later.length > 0 && (
        <div className="mt-8">
          <h3 className="text-[15px] font-semibold">Programadas para después</h3>
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {laterShown.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <ReasonTile c={c} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{c.customers.name ?? prettyPhone(c.customers.phone_e164)}</span>
                  <span className="block text-[12.5px] text-busy-ink first-letter:uppercase">{laterDate(c.due_at)}</span>
                </span>
                <Button size="sm" variant="secondary" disabled={disabled} onClick={() => onCall(c.customers.phone_e164, c.id)} icon={<PhoneOutgoing className="size-3.5" />}>
                  Llamar ya
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onMark(c.id, "hecho")} icon={<Check className="size-3.5" />}>
                  Ya quedó
                </Button>
              </li>
            ))}
          </ul>
          {later.length > 4 && (
            <button type="button" onClick={() => setShowAllLater(!showAllLater)} className="mt-2 text-[13px] font-medium text-busy-ink hover:underline">
              {showAllLater ? "Mostrar menos" : `Ver los ${later.length} programados`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Versión compacta para la columna lateral, mientras hablas o te suena alguien. */
function CallbacksPanel({ summary, disabled, onCall, onMark }: { summary: Summary | null } & CallbackActions) {
  const [showAll, setShowAll] = useState(false);
  const { due, later } = splitCallbacks(summary);
  const all = [...due, ...later];
  const items = showAll ? all : all.slice(0, 5);
  const isLater = (c: Callback) => later.includes(c);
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
              const future = isLater(c);
              const firstLater = future && (i === 0 || !isLater(items[i - 1]));
              return (
                <li key={c.id} className="px-5 py-3.5">
                  {firstLater && <p className="-mx-5 -mt-3.5 mb-3.5 border-b border-line bg-sunken px-5 py-2 text-[12.5px] font-medium text-muted">Programadas para después</p>}
                  <div className="flex items-start gap-3">
                    <ReasonTile c={c} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium">{c.customers.name ?? prettyPhone(c.customers.phone_e164)}</p>
                      <p className="mt-0.5 text-[12.5px] text-muted">{r.label}</p>
                      <p className={cn("text-[12.5px]", future ? "text-busy-ink" : "text-muted")}>
                        {future ? `Para el ${laterDate(c.due_at)}` : c.reason === "follow_up" ? `Tocaba ${when(c.due_at)}` : when(c.created_at)}
                      </p>
                    </div>
                  </div>
                  {c.calls?.voicemail_url && <VoicemailPlayer src={voicemailSrc(c.calls.voicemail_url)} />}
                  <div className="mt-2.5 flex gap-2 pl-11">
                    <Button size="sm" variant={future ? "secondary" : "primary"} disabled={disabled} onClick={() => onCall(c.customers.phone_e164, c.id)} icon={<PhoneOutgoing className="size-3.5" />}>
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

export function VoicemailPlayer({ src, inset = true, className }: { src: string; inset?: boolean; className?: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [length, setLength] = useState(0);
  return (
    <div className={cn("flex items-center gap-3 rounded-md bg-hold-soft px-2.5 py-2", inset ? "mt-2.5 ml-11" : "mt-3", className)}>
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
