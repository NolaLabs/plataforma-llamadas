"use client";
// Historial de llamadas: quién atendió cada llamada, cómo entró, cómo terminó y qué precio se dio.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, PhoneIncoming, PhoneMissed, PhoneOutgoing, Search, Voicemail } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { Drawer } from "@/components/Drawer";
import { CustomerHistory } from "@/components/call/CustomerHistory";
import { Button, Chip, Empty, Input, PriceTag, Segmented, Select, Skeleton, cn } from "@/components/ui";
import { AgentAvatar } from "@/components/team";
import { clock, dayKey, dayRange, duration, firstName, shiftDay, TZ } from "@/lib/format";
import { ROUTING_REASON, callStatus, outcomeOf } from "@/lib/labels";
import { prettyPhone } from "@/lib/phone";
import { api, voicemailSrc, type CallRow, type Lookup } from "@/lib/types";

type Range = "hoy" | "ayer" | "7" | "30" | "custom";

interface CallsResponse {
  calls: CallRow[];
  agents: { id: string; name: string }[];
  lines: { id: string; label: string }[];
}

const PAGE = 60;

function rangeOf(r: Range, custom: { from: string; to: string }) {
  const today = dayKey();
  if (r === "hoy") return { from: dayRange(today).from, to: dayRange(today).to };
  if (r === "ayer") return dayRange(shiftDay(today, -1));
  if (r === "7") return { from: dayRange(shiftDay(today, -6)).from, to: dayRange(today).to };
  if (r === "30") return { from: dayRange(shiftDay(today, -29)).from, to: dayRange(today).to };
  return { from: dayRange(custom.from).from, to: dayRange(custom.to).to };
}

function dayHeading(day: string) {
  const today = dayKey();
  if (day === today) return "Hoy";
  if (day === shiftDay(today, -1)) return "Ayer";
  const s = new Date(`${day}T12:00:00-05:00`).toLocaleDateString("es-CO", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default function CallsPage() {
  const [range, setRange] = useState<Range>("hoy");
  const [custom, setCustom] = useState({ from: shiftDay(dayKey(), -6), to: dayKey() });
  const [agent, setAgent] = useState("");
  const [status, setStatus] = useState("");
  const [line, setLine] = useState("");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<CallsResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<CallRow | null>(null);

  // La búsqueda espera a que se deje de escribir.
  useEffect(() => {
    const t = setTimeout(() => setQuery(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    const { from, to } = rangeOf(range, custom);
    const sp = new URLSearchParams({ from, to });
    if (agent) sp.set("agent", agent);
    if (status) sp.set("status", status);
    if (line) sp.set("line", line);
    if (query.trim()) sp.set("q", query.trim());
    try {
      setData(await api<CallsResponse>(`/api/admin/calls?${sp}`));
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [range, custom, agent, status, line, query]);

  useEffect(() => {
    setData(null);
    setLimit(PAGE);
    load();
  }, [load]);

  const totals = useMemo(() => {
    const calls = data?.calls ?? [];
    const inbound = calls.filter((c) => c.direction === "inbound");
    return {
      all: calls.length,
      answered: inbound.filter((c) => ["answered", "completed"].includes(c.status)).length,
      lost: calls.filter((c) => ["missed", "abandoned", "voicemail"].includes(c.status)).length,
      outbound: calls.filter((c) => c.direction === "outbound").length,
    };
  }, [data]);

  const groups = useMemo(() => {
    const out: { day: string; calls: CallRow[] }[] = [];
    for (const c of (data?.calls ?? []).slice(0, limit)) {
      const d = dayKey(c.started_at);
      const last = out[out.length - 1];
      if (last?.day === d) last.calls.push(c);
      else out.push({ day: d, calls: [c] });
    }
    return out;
  }, [data, limit]);

  function downloadCsv() {
    if (!data) return;
    const head = ["Fecha", "Hora", "Dirección", "Cliente", "Teléfono", "Línea", "Comercial", "Cómo entró", "Estado", "Duración (s)", "Resultado", "Pieza", "Precio cotizado"];
    const rows = data.calls.map((c) => {
      const n = c.call_notes?.[0];
      return [
        dayKey(c.started_at),
        clock(c.started_at),
        c.direction === "outbound" ? "Saliente" : "Entrante",
        c.customers?.name ?? "",
        c.customers?.phone_e164 ?? "",
        c.business_lines?.label ?? "",
        c.agents?.name ?? "",
        c.direction === "outbound" ? "Devolución" : (ROUTING_REASON[c.routing_reason ?? ""] ?? ""),
        callStatus(c.status).label,
        String(c.duration_seconds ?? ""),
        n ? outcomeOf(n.outcome).label : "",
        n?.part_requested ?? "",
        n?.quoted_price != null ? String(n.quoted_price) : "",
      ];
    });
    const csv = [head, ...rows].map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `llamadas-${rangeOf(range, custom).from.slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-dvh">
      <PageHeader title="Llamadas" description="Todas las llamadas, quién las atendió y cómo terminaron">
        <Button variant="secondary" onClick={downloadCsv} disabled={!data?.calls.length} icon={<Download className="size-4" />}>
          Descargar CSV
        </Button>
      </PageHeader>

      <main className="space-y-5 px-4 py-6 lg:px-8">
        <div className="flex flex-wrap items-end gap-3">
          <Segmented<Range>
            label="Período"
            value={range}
            onChange={setRange}
            options={[
              { value: "hoy", label: "Hoy" },
              { value: "ayer", label: "Ayer" },
              { value: "7", label: "7 días" },
              { value: "30", label: "30 días" },
              { value: "custom", label: "Fechas" },
            ]}
          />
          {range === "custom" && (
            <span className="flex items-center gap-2">
              <Input type="date" value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} className="h-10 w-40" aria-label="Desde" />
              <span className="text-muted">a</span>
              <Input type="date" value={custom.to} min={custom.from} max={dayKey()} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} className="h-10 w-40" aria-label="Hasta" />
            </span>
          )}
          <Select value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Comercial" className="w-44">
            <option value="">Todo el equipo</option>
            {data?.agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
            <option value="none">Sin comercial</option>
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Estado" className="w-48">
            <option value="">Todos los estados</option>
            <option value="contestadas">Contestadas</option>
            <option value="perdidas">Perdidas o con mensaje</option>
            <option value="voicemail">Solo con mensaje</option>
            <option value="salientes">Devoluciones (salientes)</option>
          </Select>
          {(data?.lines.length ?? 0) > 1 && (
            <Select value={line} onChange={(e) => setLine(e.target.value)} aria-label="Línea" className="w-52">
              <option value="">Las dos líneas</option>
              {data?.lines.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </Select>
          )}
          <label className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nombre o número" className="pl-9" aria-label="Buscar" />
          </label>
        </div>

        {err && <p className="rounded-md bg-stop-soft px-4 py-3 text-[13.5px] text-stop-ink">{err}</p>}

        <section className="overflow-hidden rounded-lg border border-line bg-surface shadow-lift">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line px-5 py-3 text-[13px]">
            {data ? (
              <>
                <span>
                  <span className="font-semibold tnum">{totals.all}</span> <span className="text-muted">{totals.all === 1 ? "llamada" : "llamadas"}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <span className="size-2 rounded-full bg-go-bright" />
                  {totals.answered} contestadas
                </span>
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <span className="size-2 rounded-full bg-stop" />
                  {totals.lost} perdidas o con mensaje
                </span>
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <span className="size-2 rounded-full bg-faint" />
                  {totals.outbound} {totals.outbound === 1 ? "devolución" : "devoluciones"}
                </span>
                {data.calls.length >= 1000 && <span className="text-hold-ink">Se muestran las 1.000 más recientes; acota el período para ver el resto.</span>}
              </>
            ) : (
              <Skeleton className="h-4 w-72" />
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-[13.5px]">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-muted">
                  <th className="w-24 py-2.5 pr-3 pl-5 font-medium">Hora</th>
                  <th className="px-3 py-2.5 font-medium">Cliente</th>
                  <th className="px-3 py-2.5 font-medium">Comercial</th>
                  <th className="px-3 py-2.5 font-medium">Cómo entró</th>
                  <th className="px-3 py-2.5 font-medium">Estado</th>
                  <th className="px-3 py-2.5 font-medium">Resultado</th>
                  <th className="py-2.5 pr-5 pl-3 text-right font-medium">Duración</th>
                </tr>
              </thead>
              {!data ? (
                <tbody>
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <tr key={i} className="border-b border-line">
                      <td colSpan={7} className="px-5 py-3">
                        <Skeleton className="h-5" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              ) : data.calls.length === 0 ? (
                <tbody>
                  <tr>
                    <td colSpan={7}>
                      <Empty icon={<Search className="size-5" />} title="No hay llamadas con estos filtros">
                        Prueba con otro período o quita algún filtro.
                      </Empty>
                    </td>
                  </tr>
                </tbody>
              ) : (
                groups.map((g) => (
                  <tbody key={g.day}>
                    {range !== "hoy" && range !== "ayer" && (
                      <tr className="bg-sunken">
                        <th colSpan={7} className="border-b border-line px-5 py-2 text-left text-[12.5px] font-semibold text-ink">
                          {dayHeading(g.day)} <span className="font-normal text-muted">({g.calls.length})</span>
                        </th>
                      </tr>
                    )}
                    {g.calls.map((c) => (
                      <CallTableRow key={c.id} c={c} onOpen={() => setOpen(c)} />
                    ))}
                  </tbody>
                ))
              )}
            </table>
          </div>
          {data && data.calls.length > limit && (
            <button type="button" onClick={() => setLimit(limit + PAGE * 2)} className="w-full border-t border-line py-3 text-[13px] font-medium text-busy-ink hover:bg-sunken">
              Mostrar más ({data.calls.length - limit} restantes)
            </button>
          )}
        </section>
      </main>

      <CallDrawer call={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function CallTableRow({ c, onOpen }: { c: CallRow; onOpen: () => void }) {
  const st = callStatus(c.status);
  const lost = ["missed", "abandoned", "voicemail"].includes(c.status);
  const Icon = c.direction === "outbound" ? PhoneOutgoing : c.status === "voicemail" ? Voicemail : lost ? PhoneMissed : PhoneIncoming;
  const note = c.call_notes?.[0];
  return (
    <tr onClick={onOpen} className="group cursor-pointer border-b border-line last:border-0 hover:bg-sunken">
      <td className="py-2.5 pr-3 pl-5 whitespace-nowrap">
        <span className="inline-flex items-center gap-2 text-muted tnum">
          <Icon className={cn("size-3.5", lost ? "text-stop" : c.direction === "outbound" ? "text-faint" : "text-go-ink")} aria-label={c.direction === "outbound" ? "Saliente" : "Entrante"} />
          {clock(c.started_at)}
        </span>
      </td>
      <td className="px-3 py-2.5">
        <button type="button" onClick={onOpen} className="text-left focus-visible:outline-offset-4">
          <span className="block font-medium group-hover:underline">{c.customers?.name ?? prettyPhone(c.customers?.phone_e164)}</span>
          {c.customers?.name && <span className="block text-[12px] text-muted figure">{prettyPhone(c.customers.phone_e164)}</span>}
        </button>
      </td>
      <td className="px-3 py-2.5">
        {c.agents ? (
          <span className="inline-flex items-center gap-2">
            <AgentAvatar agent={c.agent_id} name={c.agents.name} size={24} />
            {firstName(c.agents.name)}
          </span>
        ) : (
          <span className="text-faint">—</span>
        )}
      </td>
      <td className="px-3 py-2.5 text-muted">
        {c.direction === "outbound" ? "Devolución" : (ROUTING_REASON[c.routing_reason ?? ""] ?? "—")}
        {c.business_lines && <span className="block text-[12px] text-faint">{c.business_lines.label.split(" · ")[0]}</span>}
      </td>
      <td className="px-3 py-2.5">
        <Chip tone={st.tone}>{st.label}</Chip>
      </td>
      <td className="px-3 py-2.5">
        {note ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[13px]">{outcomeOf(note.outcome).label}</span>
            {note.quoted_price != null && <PriceTag value={note.quoted_price} size="sm" />}
          </span>
        ) : (
          <span className="text-faint">—</span>
        )}
      </td>
      <td className="py-2.5 pr-5 pl-3 text-right text-muted tnum">{["completed", "answered"].includes(c.status) ? duration(c.duration_seconds) : ""}</td>
    </tr>
  );
}

function CallDrawer({ call, onClose }: { call: CallRow | null; onClose: () => void }) {
  const [lookup, setLookup] = useState<Lookup | null>(null);
  useEffect(() => {
    setLookup(null);
    if (!call?.customers?.phone_e164) return;
    api<Lookup>(`/api/customers/lookup?phone=${encodeURIComponent(call.customers.phone_e164)}`).then(setLookup).catch(() => setLookup({ customer: null, history: [] }));
  }, [call]);
  const c = lookup?.customer;
  return (
    <Drawer
      open={!!call}
      onClose={onClose}
      title={call?.customers?.name ?? prettyPhone(call?.customers?.phone_e164)}
      subtitle={
        call && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="figure">{prettyPhone(call.customers?.phone_e164)}</span>
            {c?.vehicle && <span>{c.vehicle}</span>}
            {c && <span>{c.agents ? `Cliente de ${c.agents.name}` : "Sin comercial asignado"}</span>}
          </span>
        )
      }
      footer={
        call?.customers?.phone_e164 && (
          <div className="flex items-center gap-2">
            <Link href={`/agente?llamar=${encodeURIComponent(call.customers.phone_e164)}`} className="inline-flex h-10 items-center gap-2 rounded-md bg-ink px-4 text-[14px] font-medium text-white hover:bg-ink-2">
              <PhoneOutgoing className="size-4" />
              Llamar desde mi consola
            </Link>
            <Link href={`/clientes?c=${encodeURIComponent(call.customers.phone_e164)}`} className="inline-flex h-10 items-center rounded-md px-4 text-[14px] font-medium text-muted hover:bg-ink/[0.05] hover:text-ink">
              Abrir ficha
            </Link>
          </div>
        )
      }
    >
      {call?.voicemail_url && (
        <div className="mb-5">
          <p className="mb-2 text-[13px] font-medium">Mensaje de voz</p>
          <audio controls preload="none" src={voicemailSrc(call.voicemail_url)} className="h-9 w-full" />
        </div>
      )}
      <CustomerHistory lookup={lookup} />
    </Drawer>
  );
}
