"use client";
import { useEffect, useRef, useState } from "react";
import { Check, NotebookPen } from "lucide-react";
import { Button, Field, Input, Spinner, Textarea, cn } from "@/components/ui";
import { OUTCOMES, type Tone } from "@/lib/labels";
import { moneyBare } from "@/lib/format";
import { prettyPhone } from "@/lib/phone";
import { api, type Lookup } from "@/lib/types";

const ACTIVE_TONE: Record<Tone, string> = {
  go: "bg-go text-white border-go",
  busy: "bg-busy text-white border-busy",
  hold: "bg-hold text-white border-hold",
  stop: "bg-stop text-white border-stop",
  neutral: "bg-ink text-white border-ink",
  tag: "bg-tag text-ink border-tag",
};

/** "YYYY-MM-DDTHH:mm" en la hora del navegador, para el campo datetime-local. */
function localInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function at(daysAhead: number, hour: number) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, 0, 0, 0);
  return localInput(d);
}

export function NoteForm({
  target,
  lookup,
  live,
  onDone,
}: {
  /** Llamada a la que va la nota. resolveRef da el id cuando se guarda (en salientes llega al conectar). */
  target: { phone: string; resolveRef: () => string };
  lookup: Lookup | null;
  /** La llamada sigue en curso: se puede ir llenando mientras se habla. */
  live?: boolean;
  onDone: (saved: boolean) => void;
}) {
  const [outcome, setOutcome] = useState<string>("cotizado");
  const [name, setName] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [part, setPart] = useState("");
  const [price, setPrice] = useState("");
  const [follow, setFollow] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const touched = useRef({ name: false, vehicle: false });

  // La ficha del cliente puede llegar después de abrir el formulario: se usa si nadie ha escrito aún.
  useEffect(() => {
    if (!touched.current.name && lookup?.customer?.name) setName(lookup.customer.name);
    if (!touched.current.vehicle && lookup?.customer?.vehicle) setVehicle(lookup.customer.vehicle);
  }, [lookup]);

  const priceDigits = price.replace(/\D/g, "");
  const ref = target.resolveRef();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const callRef = target.resolveRef();
    if (!callRef) return setErr("La llamada todavía no conecta. Guarda la nota cuando conteste.");
    setSaving(true);
    setErr(null);
    const body: Record<string, unknown> = { outcome };
    if (name.trim()) body.customerName = name.trim();
    if (part.trim()) body.part_requested = part.trim();
    if (vehicle.trim()) body.vehicle = vehicle.trim();
    if (priceDigits) body.quoted_price = Number(priceDigits);
    if (follow) body.follow_up_at = new Date(follow).toISOString();
    if (notes.trim()) body.notes = notes.trim();
    try {
      await api(`/api/calls/${encodeURIComponent(callRef)}/note`, { method: "POST", json: body });
      onDone(true);
    } catch {
      setErr("No se guardó la nota. Revisa tu conexión e intenta otra vez.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="rounded-lg border border-line bg-surface shadow-lift animate-enter">
      <header className="flex items-center gap-3 border-b border-line px-5 py-3.5">
        <span className="grid size-8 place-items-center rounded-full bg-ink/[0.06] text-ink">
          <NotebookPen className="size-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">{live ? "Notas de la llamada" : "¿Cómo terminó la llamada?"}</h2>
          <p className="text-[12.5px] text-muted">
            {live ? "Llénala mientras hablas; se guarda cuando le des guardar." : `Con ${lookup?.customer?.name ?? prettyPhone(target.phone)}. Queda en su historial para la próxima vez.`}
          </p>
        </div>
      </header>

      <div className="space-y-5 px-5 py-5">
        <fieldset>
          <legend className="mb-2 text-[13px] font-medium">Resultado</legend>
          <div className="flex flex-wrap gap-2">
            {OUTCOMES.map((o) => {
              const active = outcome === o.value;
              return (
                <button
                  type="button"
                  key={o.value}
                  onClick={() => setOutcome(o.value)}
                  aria-pressed={active}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-medium transition-colors",
                    active ? ACTIVE_TONE[o.tone] : "border-line-strong bg-surface text-ink hover:border-ink/40",
                  )}
                >
                  {active && <Check className="size-3.5" strokeWidth={2.5} />}
                  {o.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre del cliente">
            <Input
              value={name}
              onChange={(e) => {
                touched.current.name = true;
                setName(e.target.value);
              }}
              placeholder="Cómo se llama"
              autoComplete="off"
            />
          </Field>
          <Field label="Vehículo">
            <Input
              value={vehicle}
              onChange={(e) => {
                touched.current.vehicle = true;
                setVehicle(e.target.value);
              }}
              placeholder="Marca, modelo y año"
              autoComplete="off"
            />
          </Field>
          <Field label="Pieza o referencia">
            <Input value={part} onChange={(e) => setPart(e.target.value)} placeholder="Ej. pastillas de freno delanteras" autoComplete="off" />
          </Field>
          <Field label="Precio que le diste" hint="Se le muestra a quien lo atienda la próxima vez.">
            <span className="relative block">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[14px] font-semibold text-ink/60">$</span>
              <Input
                inputMode="numeric"
                value={priceDigits ? moneyBare(Number(priceDigits)) : ""}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0"
                className={cn("pl-7 font-semibold figure", priceDigits && "border-[#e6b800] bg-tag-soft")}
                autoComplete="off"
              />
            </span>
          </Field>
        </div>

        <div>
          <Field label="Volver a llamar">
            <Input type="datetime-local" value={follow} onChange={(e) => setFollow(e.target.value)} className="sm:max-w-64" />
          </Field>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[
              ["Mañana 9 a. m.", at(1, 9)],
              ["Mañana 3 p. m.", at(1, 15)],
              ["En 3 días", at(3, 10)],
              ["En una semana", at(7, 10)],
            ].map(([label, value]) => (
              <button
                key={label}
                type="button"
                onClick={() => setFollow(follow === value ? "" : value)}
                className={cn(
                  "h-7 rounded-full border px-2.5 text-[12.5px] font-medium transition-colors",
                  follow === value ? "border-busy bg-busy-soft text-busy-ink" : "border-line text-muted hover:border-line-strong hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <Field label="Notas">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Lo que conviene saber la próxima vez que llame" />
        </Field>

        {err && <p className="rounded-md bg-stop-soft px-3 py-2 text-[13px] text-stop-ink">{err}</p>}
      </div>

      <footer className="flex items-center gap-2 border-t border-line bg-sunken px-5 py-3.5">
        <Button type="submit" variant="primary" disabled={saving || (!ref && !live)} icon={saving ? <Spinner /> : <Check className="size-4" />}>
          {saving ? "Guardando…" : "Guardar nota"}
        </Button>
        {!live && (
          <Button variant="ghost" onClick={() => onDone(false)}>
            Omitir
          </Button>
        )}
        {live && !ref && <span className="text-[12.5px] text-muted">Podrás guardarla cuando conteste.</span>}
      </footer>
    </form>
  );
}
