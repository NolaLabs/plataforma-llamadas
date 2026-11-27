"use client";
// Ajustes de la central: cómo se reparten las llamadas, horario, tiempos y mensajes que escucha el cliente.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowRight, CalendarClock, Check, Megaphone, MessageSquareText, Phone, PhoneForwarded, Shuffle, Timer, Voicemail } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button, Chip, Field, Input, Skeleton, Spinner, Textarea, cn } from "@/components/ui";
import { AgentAvatar } from "@/components/team";
import { firstName } from "@/lib/format";
import { prettyPhone } from "@/lib/phone";
import { WEEKDAYS } from "@/lib/labels";
import { api, type SettingsData } from "@/lib/types";

type S = SettingsData["settings"];

export default function SettingsPage() {
  const [data, setData] = useState<SettingsData | null>(null);
  const [draft, setDraft] = useState<S | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    const d = await api<SettingsData>("/api/admin/settings");
    setData(d);
    setDraft(d.settings);
  }, []);

  useEffect(() => {
    load().catch((e) => setErr((e as Error).message));
  }, [load]);

  const dirty = useMemo(() => !!data && !!draft && JSON.stringify(data.settings) !== JSON.stringify(draft), [data, draft]);
  const set = <K extends keyof S>(k: K, v: S[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  async function save() {
    if (!draft) return;
    setSaving(true);
    setErr(null);
    try {
      const { distribution_mode, sticky_fallback, ring_timeout_s, max_hold_s, presence_ttl_s, business_hours, welcome_message, after_hours_message, no_agents_message } = draft;
      await api("/api/admin/settings", {
        method: "PATCH",
        json: { distribution_mode, sticky_fallback, ring_timeout_s, max_hold_s, presence_ttl_s, business_hours, welcome_message, after_hours_message, no_agents_message },
      });
      await load();
      setSaved(true);
      setTimeout(() => setSaved(false), 2600);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-dvh pb-28">
      <PageHeader title="Ajustes" description="Cómo se reparten las llamadas y qué escucha el cliente. Los cambios aplican desde la siguiente llamada." />

      <main className="mx-auto max-w-[980px] space-y-10 px-4 py-8 lg:px-8">
        {!draft || !data ? (
          <div className="space-y-6">
            <Skeleton className="h-48" />
            <Skeleton className="h-48" />
          </div>
        ) : (
          <>
            <Section icon={<Shuffle className="size-4" />} title="Clientes nuevos" description="A quién le suena la llamada de alguien que llama por primera vez. Quien conteste queda como su comercial.">
              <div role="radiogroup" aria-label="Clientes nuevos" className="grid gap-3 md:grid-cols-2">
                <Choice
                  selected={draft.distribution_mode === "round_robin"}
                  onSelect={() => set("distribution_mode", "round_robin")}
                  title="Por turnos"
                  badge="Recomendado"
                  diagram={<TurnsDiagram />}
                >
                  Suena al comercial que lleva más tiempo sin recibir un cliente. Si no contesta, pasa al siguiente. Reparte parejo aunque alguien conteste más rápido.
                </Choice>
                <Choice
                  selected={draft.distribution_mode === "simultaneous"}
                  onSelect={() => set("distribution_mode", "simultaneous")}
                  title="A todos a la vez"
                  diagram={<AllDiagram />}
                >
                  Suena en todos los computadores disponibles y se lo queda el primero que conteste. Es lo más rápido para el cliente, pero quien conteste más rápido se queda con la mayoría.
                </Choice>
              </div>
            </Section>

            <Section icon={<PhoneForwarded className="size-4" />} title="Clientes que vuelven" description="Un cliente que ya tiene comercial siempre le suena primero a esa persona. Si está hablando, el cliente espera escuchando su mensaje. Si no contesta o no está conectada:">
              <div role="radiogroup" aria-label="Clientes que vuelven" className="grid gap-3 md:grid-cols-2">
                <Choice selected={draft.sticky_fallback === "next_agent"} onSelect={() => set("sticky_fallback", "next_agent")} title="Pasa a otro comercial" icon={<ArrowRight className="size-4" />}>
                  Lo atiende alguien más para no perder la venta. El cliente sigue asignado a su comercial, y la próxima vez le vuelve a sonar primero a esa persona.
                </Choice>
                <Choice selected={draft.sticky_fallback === "voicemail"} onSelect={() => set("sticky_fallback", "voicemail")} title="Deja un mensaje para su comercial" icon={<Voicemail className="size-4" />}>
                  El cliente deja un mensaje de voz y la llamada queda en la lista de su comercial para devolverla.
                </Choice>
              </div>
            </Section>

            <Section icon={<CalendarClock className="size-4" />} title="Horario de atención" description="Fuera de este horario el cliente escucha el mensaje de fuera de horario y puede dejar un mensaje de voz.">
              <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-lift">
                {WEEKDAYS.map((d, i) => {
                  const range = draft.business_hours[d.key];
                  const open = !!range;
                  return (
                    <div key={d.key} className={cn("flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3", i > 0 && "border-t border-line")}>
                      <label className="flex w-36 cursor-pointer items-center gap-3">
                        <Toggle checked={open} onChange={(v) => set("business_hours", { ...draft.business_hours, [d.key]: v ? ["08:00", "18:00"] : null })} label={`Abrir el ${d.label.toLowerCase()}`} />
                        <span className={cn("text-[14px] font-medium", !open && "text-muted")}>{d.label}</span>
                      </label>
                      {open ? (
                        <span className="flex items-center gap-2">
                          <Input type="time" value={range[0]} onChange={(e) => set("business_hours", { ...draft.business_hours, [d.key]: [e.target.value, range[1]] })} className="h-9 w-32 tnum" aria-label={`${d.label}: abre`} />
                          <span className="text-[13px] text-muted">a</span>
                          <Input type="time" value={range[1]} onChange={(e) => set("business_hours", { ...draft.business_hours, [d.key]: [range[0], e.target.value] })} className="h-9 w-32 tnum" aria-label={`${d.label}: cierra`} />
                          {range[0] >= range[1] && <span className="text-[12.5px] font-medium text-stop-ink">La hora de cierre debe ser después de la de apertura</span>}
                        </span>
                      ) : (
                        <span className="text-[13.5px] text-muted">Cerrado</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </Section>

            <Section icon={<Timer className="size-4" />} title="Tiempos" description="Cuánto se espera en cada paso antes de seguir con el siguiente.">
              <div className="grid gap-4 rounded-lg border border-line bg-surface p-5 shadow-lift md:grid-cols-3">
                <Seconds label="Timbre a cada comercial" hint="Si no contesta en este tiempo, pasa al siguiente." value={draft.ring_timeout_s} min={8} max={60} onChange={(v) => set("ring_timeout_s", v)} />
                <Seconds label="Espera máxima en cola" hint="Después de esto, el cliente deja un mensaje." value={draft.max_hold_s} min={15} max={600} onChange={(v) => set("max_hold_s", v)} />
                <Seconds label="Desconectar sin señal" hint="Si alguien cierra la consola, deja de recibir llamadas pasado este tiempo." value={draft.presence_ttl_s} min={30} max={300} onChange={(v) => set("presence_ttl_s", v)} />
              </div>
            </Section>

            <Section icon={<Megaphone className="size-4" />} title="Lo que escucha el cliente" description="Una voz automática lee estos mensajes.">
              <div className="space-y-5 rounded-lg border border-line bg-surface p-5 shadow-lift">
                <Field label="Saludo antes de timbrar" hint="Opcional. Déjalo vacío para que timbre de una vez.">
                  <Textarea rows={2} value={draft.welcome_message ?? ""} onChange={(e) => set("welcome_message", e.target.value || null)} placeholder="Ej. Gracias por llamar a repuestos. En un momento te atendemos." />
                </Field>
                <Field label="Fuera de horario">
                  <Textarea rows={2} value={draft.after_hours_message} onChange={(e) => set("after_hours_message", e.target.value)} />
                </Field>
                <Field label="Cuando nadie puede contestar">
                  <Textarea rows={2} value={draft.no_agents_message} onChange={(e) => set("no_agents_message", e.target.value)} />
                </Field>
              </div>
            </Section>

            <Section icon={<MessageSquareText className="size-4" />} title="Mensaje de espera de cada comercial" description="Lo escucha un cliente cuando llama y su comercial está en otra llamada. Se guarda por persona.">
              <div className="space-y-3">
                {data.agents
                  .filter((a) => a.active)
                  .map((a) => (
                    <HoldMessage key={a.id} agent={a} onSaved={load} />
                  ))}
              </div>
            </Section>

            <Section icon={<Phone className="size-4" />} title="Líneas" description="Los números del anuncio y el número virtual al que se desvían. Para cambiarlos hay que tocar la configuración de Twilio y del operador.">
              <div className="grid gap-3 md:grid-cols-2">
                {data.lines.map((l) => (
                  <div key={l.id} className="rounded-lg border border-line bg-surface px-5 py-4 shadow-lift">
                    <p className="text-[14px] font-semibold">{l.label}</p>
                    {l.campaign && <p className="text-[12.5px] text-muted">{l.campaign}</p>}
                    <div className="mt-3 flex items-center gap-3 text-[14px]">
                      <span>
                        <span className="block text-[11.5px] text-muted">En el anuncio</span>
                        <span className="font-semibold figure">{l.public_number ? prettyPhone(l.public_number) : "—"}</span>
                      </span>
                      <ArrowRight className="size-4 text-faint" />
                      <span>
                        <span className="block text-[11.5px] text-muted">Se desvía a</span>
                        <span className="font-semibold figure">{prettyPhone(l.virtual_number)}</span>
                      </span>
                    </div>
                  </div>
                ))}
                {data.lines.length === 0 && <p className="text-[13.5px] text-muted">No hay líneas registradas. Se agregan en la tabla business_lines (ver el README).</p>}
              </div>
            </Section>
          </>
        )}
      </main>

      {(dirty || saved || err) && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur lg:left-60 animate-enter">
          <div className="mx-auto flex max-w-[980px] items-center gap-3 px-4 py-3.5 lg:px-8">
            {err ? (
              <p className="text-[13.5px] font-medium text-stop-ink">{err}</p>
            ) : saved && !dirty ? (
              <p className="inline-flex items-center gap-2 text-[13.5px] font-medium text-go-ink">
                <Check className="size-4" />
                Ajustes guardados. Aplican desde la siguiente llamada.
              </p>
            ) : (
              <p className="text-[13.5px] text-muted">Tienes cambios sin guardar.</p>
            )}
            {dirty && (
              <span className="ml-auto flex gap-2">
                <Button variant="ghost" onClick={() => data && setDraft(data.settings)} disabled={saving}>
                  Descartar
                </Button>
                <Button variant="primary" onClick={save} disabled={saving} icon={saving ? <Spinner /> : <Check className="size-4" />}>
                  {saving ? "Guardando…" : "Guardar cambios"}
                </Button>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ icon, title, description, children }: { icon: ReactNode; title: string; description: string; children: ReactNode }) {
  return (
    <section className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      <div>
        <h2 className="flex items-center gap-2 text-[16px] font-semibold">
          <span className="grid size-7 place-items-center rounded-sm bg-ink/[0.06] text-ink">{icon}</span>
          {title}
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">{description}</p>
      </div>
      <div>{children}</div>
    </section>
  );
}

function Choice({
  selected,
  onSelect,
  title,
  badge,
  icon,
  diagram,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  badge?: string;
  icon?: ReactNode;
  diagram?: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "relative flex flex-col rounded-lg border bg-surface p-5 text-left shadow-lift transition-all",
        selected ? "border-ink ring-1 ring-ink" : "border-line hover:border-line-strong",
      )}
    >
      <span className="flex items-center gap-2.5">
        <span className={cn("grid size-[18px] place-items-center rounded-full border-2", selected ? "border-ink" : "border-line-strong")}>
          {selected && <span className="size-2 rounded-full bg-ink" />}
        </span>
        {icon && <span className="text-muted">{icon}</span>}
        <span className="text-[15px] font-semibold">{title}</span>
        {badge && <Chip tone="go">{badge}</Chip>}
      </span>
      {diagram && <span className="mt-4 block">{diagram}</span>}
      <span className="mt-3 block text-[13.5px] leading-relaxed text-muted">{children}</span>
    </button>
  );
}

/** Dibujo: la llamada va a una persona a la vez, en orden. */
function TurnsDiagram() {
  return (
    <span className="flex items-center gap-2 rounded-md bg-sunken px-3 py-3" aria-hidden>
      <span className="grid size-7 place-items-center rounded-full bg-go-bright text-[11px] font-bold text-ink">1</span>
      <span className="h-px flex-1 bg-line-strong" />
      <span className="grid size-7 place-items-center rounded-full border border-dashed border-line-strong text-[11px] font-semibold text-muted">2</span>
      <span className="h-px flex-1 bg-line-strong" />
      <span className="grid size-7 place-items-center rounded-full border border-dashed border-line-strong text-[11px] font-semibold text-muted">3</span>
      <span className="h-px flex-1 bg-line-strong" />
      <span className="grid size-7 place-items-center rounded-full border border-dashed border-line-strong text-[11px] font-semibold text-muted">4</span>
    </span>
  );
}

/** Dibujo: suena en todos a la vez. */
function AllDiagram() {
  return (
    <span className="flex items-center justify-between gap-2 rounded-md bg-sunken px-3 py-3" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="grid size-7 place-items-center rounded-full bg-go-bright/80">
          <span className="size-2 rounded-full bg-ink" />
        </span>
      ))}
    </span>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("relative inline-flex h-[22px] w-[38px] shrink-0 rounded-full transition-colors", checked ? "bg-go" : "bg-line-strong")}
    >
      <span className={cn("absolute top-[3px] size-4 rounded-full bg-white shadow-lift transition-all", checked ? "left-[19px]" : "left-[3px]")} />
    </button>
  );
}

function Seconds({ label, hint, value, min, max, onChange }: { label: string; hint: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const out = value < min || value > max;
  return (
    <Field label={label} hint={out ? `Entre ${min} y ${max} segundos.` : hint}>
      <span className="relative block">
        <Input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className={cn("pr-20 tnum", out && "border-stop")} />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[13px] text-muted">segundos</span>
      </span>
    </Field>
  );
}

function HoldMessage({ agent, onSaved }: { agent: SettingsData["agents"][number]; onSaved: () => Promise<void> }) {
  const [text, setText] = useState(agent.hold_message ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const fallback = `Hola, un gusto atenderte. Soy ${firstName(agent.name)}. En este momento estoy en otra llamada, en un momento estaré contigo. Por favor no cuelgues.`;
  const changed = text.trim() !== (agent.hold_message ?? "");

  async function save() {
    setState("saving");
    await api(`/api/admin/agents/${agent.id}`, { method: "PATCH", json: { hold_message: text.trim() || null } });
    await onSaved();
    setState("saved");
    setTimeout(() => setState("idle"), 2200);
  }

  return (
    <div className="rounded-lg border border-line bg-surface p-4 shadow-lift">
      <div className="mb-2.5 flex items-center gap-2.5">
        <AgentAvatar agent={agent.id} name={agent.name} size={32} />
        <span className="text-[14px] font-medium">{agent.name}</span>
        {!agent.hold_message && <span className="text-[12.5px] text-muted">usa el mensaje de siempre</span>}
        <span className="ml-auto">
          {state === "saved" ? (
            <span className="inline-flex items-center gap-1 text-[13px] font-medium text-go-ink">
              <Check className="size-4" />
              Guardado
            </span>
          ) : (
            changed && (
              <Button size="sm" variant="primary" onClick={save} disabled={state === "saving"} icon={state === "saving" ? <Spinner className="size-3.5" /> : undefined}>
                Guardar mensaje
              </Button>
            )
          )}
        </span>
      </div>
      <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={fallback} className="text-[13.5px]" />
    </div>
  );
}
