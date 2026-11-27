"use client";
// Resumen del día para el administrador: cómo se repartieron las llamadas, quién está conectado,
// a qué horas entran y qué quedó pendiente.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, PhoneIncoming, PhoneMissed, PhoneOutgoing, Voicemail } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { DistributionBars, Gauge, HourColumns, type HourBucket } from "@/components/charts";
import { Button, Chip, Dot, Empty, IconButton, Panel, Segmented, Skeleton, cn } from "@/components/ui";
import { AgentAvatar, OwnerChip } from "@/components/team";
import { clock, dayKey, dayLabel, dayRange, duration, firstName, fullDate, minutes, shiftDay, TZ, when } from "@/lib/format";
import { CALLBACK_REASON, PRESENCE, ROUTING_REASON, callStatus, presenceOf } from "@/lib/labels";
import { prettyPhone } from "@/lib/phone";
import { api, type Overview } from "@/lib/types";

const ANSWERED = ["answered", "completed"];
const LOST = ["missed", "abandoned", "voicemail"];

function bogotaHour(iso: string) {
  return Number(new Date(iso).toLocaleString("en-US", { timeZone: TZ, hour: "numeric", hour12: false }));
}

export default function AdminPage() {
  const [day, setDay] = useState(dayKey());
  const [data, setData] = useState<Overview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [updated, setUpdated] = useState<number | null>(null);
  const [metric, setMetric] = useState<"answered" | "new">("answered");
  const today = dayKey();
  const isToday = day === today;

  const load = useCallback(async () => {
    const { from, to } = dayRange(day);
    try {
      setData(await api<Overview>(`/api/admin/overview?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`));
      setErr(null);
      setUpdated(Date.now());
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [day]);

  useEffect(() => {
    setData(null);
    load();
    if (!isToday) return;
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load, isToday]);

  const view = useMemo(() => {
    if (!data) return null;
    const inbound = data.calls.filter((c) => c.direction === "inbound");
    const answered = inbound.filter((c) => ANSWERED.includes(c.status));
    const lost = inbound.filter((c) => LOST.includes(c.status));
    const stats = [...data.stats];
    const rows = stats.map((s) => ({
      id: s.id,
      name: s.name,
      presence: presenceOf(s),
      value:
        metric === "answered"
          ? s.inbound_answered
          : answered.filter((c) => c.agent_id === s.id && c.routing_reason === "new").length,
    }));
    rows.sort((a, b) => b.value - a.value);

    const hours: HourBucket[] = [];
    const lastHour = Math.max(17, ...inbound.map((c) => bogotaHour(c.started_at)));
    for (let h = 7; h <= Math.min(lastHour, 21); h++) hours.push({ hour: h, answered: 0, lost: 0 });
    for (const c of inbound) {
      const b = hours.find((x) => x.hour === bogotaHour(c.started_at));
      if (!b) continue;
      if (ANSWERED.includes(c.status)) b.answered++;
      else if (LOST.includes(c.status)) b.lost++;
    }

    // Volvieron a llamar: clientes que ya tenían comercial. ¿Les contestó ese mismo comercial?
    const returning = inbound.filter((c) => ["sticky", "fallback", "sticky_busy"].includes(c.routing_reason ?? ""));
    const sameAgent = returning.filter((c) => c.routing_reason !== "fallback" && ANSWERED.includes(c.status)).length;
    const returningAnswered = returning.filter((c) => ANSWERED.includes(c.status)).length;
    const now = Date.now();
    const due = data.callbacks.filter((c) => new Date(c.due_at).getTime() <= now);
    const scheduled = data.callbacks.length - due.length;
    const dueByAgent = new Map<string, number>();
    for (const c of due) if (c.agent_id) dueByAgent.set(c.agent_id, (dueByAgent.get(c.agent_id) ?? 0) + 1);

    return { inbound, answered, lost, rows, hours, returning: returning.length, sameAgent, returningAnswered, due, scheduled, dueByAgent };
  }, [data, metric]);

  return (
    <div className="min-h-dvh">
      <PageHeader title="Resumen" description={isToday ? <LiveNote updated={updated} /> : "Así se repartieron las llamadas ese día"}>
        <div className="flex items-center gap-1 rounded-md border border-line-strong bg-surface p-1">
          <IconButton label="Día anterior" onClick={() => setDay(shiftDay(day, -1))}>
            <ChevronLeft className="size-4" />
          </IconButton>
          <label className="relative">
            <span className="block min-w-28 px-2 text-center text-[13.5px] font-medium">{dayLabel(day)}</span>
            <input type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Elegir día" />
          </label>
          <IconButton label="Día siguiente" onClick={() => setDay(shiftDay(day, 1))} disabled={isToday} className="disabled:opacity-30">
            <ChevronRight className="size-4" />
          </IconButton>
        </div>
        {!isToday && (
          <Button size="md" variant="secondary" onClick={() => setDay(today)}>
            Volver a hoy
          </Button>
        )}
      </PageHeader>

      {err && <p className="mx-4 mt-4 rounded-md bg-stop-soft px-4 py-3 text-[13.5px] text-stop-ink lg:mx-8">{err}</p>}

      <main className="space-y-6 px-4 py-6 lg:px-8">
        {/* El día en una mirada: cómo va el reparto y si se cumple lo de "mismo comercial" */}
        <section className="relative isolate overflow-hidden rounded-2xl bg-ink text-white shadow-float">
          <div className="grid gap-8 px-6 pt-8 pb-7 sm:px-10 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-center">
            <Headline view={view} metric={metric} isToday={isToday} />
            <SameAgent view={view} />
          </div>
          <div className="grid grid-cols-2 border-t border-white/10 xl:grid-cols-4">
            <Figure label="Entraron" value={view?.inbound.length} note={isToday ? "llamadas hoy" : "llamadas"} />
            <Figure label="Contestadas" value={view?.answered.length} note={view && view.inbound.length ? `${Math.round((view.answered.length / view.inbound.length) * 100)} % de las que entraron` : undefined} />
            <Figure label="Perdidas o con mensaje" value={view?.lost.length} note="quedan como llamada por devolver" tone={view && view.lost.length > 0 ? "stop" : undefined} />
            <Figure
              label="Por devolver"
              value={view?.due.length}
              note={view ? (view.scheduled ? `y ${view.scheduled} ${view.scheduled === 1 ? "seguimiento programado" : "seguimientos programados"}` : "de cualquier día") : undefined}
              tone={view && view.due.length > 0 ? "hold" : undefined}
            />
          </div>
        </section>

        {/* Reparto: el problema que resuelve la plataforma */}
        <section className="rounded-2xl border border-line bg-surface px-5 pt-6 pb-5 shadow-lift sm:px-8">
          <div className="mb-9 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[20px] font-bold display">{metric === "answered" ? "Llamadas atendidas por comercial" : "Clientes nuevos que quedaron con cada comercial"}</h2>
              <p className="mt-1 text-[13px] text-muted">La línea marca lo que le tocaría a cada uno si se repartiera igual entre quienes trabajaron.</p>
            </div>
            <Segmented
              size="sm"
              label="Qué contar"
              value={metric}
              onChange={setMetric}
              options={[
                { value: "answered", label: "Atendidas" },
                { value: "new", label: "Clientes nuevos" },
              ]}
            />
          </div>
          {view ? (
            <DistributionBars
              key={`${day}-${metric}`}
              rows={view.rows}
              unit={metric === "answered" ? ["llamada atendida", "llamadas atendidas"] : ["cliente nuevo", "clientes nuevos"]}
              emptyText={isToday ? "Todavía no se ha atendido ninguna llamada hoy." : "Ese día no se atendieron llamadas."}
            />
          ) : (
            <div className="space-y-4">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-9" />
              ))}
            </div>
          )}
        </section>

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <TeamTable data={data} dueByAgent={view?.dueByAgent} />
          <Panel title="A qué hora entran" description="Llamadas entrantes por hora del día">
            {view ? <HourColumns buckets={view.hours} /> : <Skeleton className="h-48" />}
          </Panel>
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Panel
            title="Últimas llamadas"
            action={
              <Link href="/admin/llamadas" className="text-[13px] font-medium text-busy-ink hover:underline">
                Ver todas
              </Link>
            }
            bodyClassName="px-0 pb-2"
          >
            {!data ? (
              <div className="space-y-2 px-5 pb-4">
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
            ) : data.calls.length === 0 ? (
              <Empty icon={<PhoneIncoming className="size-5" />} title="Sin llamadas este día" />
            ) : (
              <ul className="divide-y divide-line">
                {data.calls.slice(0, 9).map((c) => {
                  const st = callStatus(c.status);
                  const Icon = c.direction === "outbound" ? PhoneOutgoing : c.status === "voicemail" ? Voicemail : LOST.includes(c.status) ? PhoneMissed : PhoneIncoming;
                  return (
                    <li key={c.id} className="flex items-center gap-3 px-5 py-2.5">
                      <span className="w-[66px] shrink-0 text-[12.5px] text-muted tnum">{clock(c.started_at)}</span>
                      <Icon className={cn("size-4 shrink-0", LOST.includes(c.status) ? "text-stop" : c.direction === "outbound" ? "text-faint" : "text-go-ink")} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium">{c.customers?.name ?? prettyPhone(c.customers?.phone_e164)}</span>
                        <span className="block truncate text-[12px] text-muted">{c.direction === "outbound" ? "Devolución" : (ROUTING_REASON[c.routing_reason ?? ""] ?? "Entrante")}</span>
                      </span>
                      <span className="hidden w-28 items-center gap-2 truncate text-[13px] sm:flex">
                        {c.agents?.name ? (
                          <>
                            <AgentAvatar agent={c.agent_id} name={c.agents.name} size={20} />
                            {firstName(c.agents.name)}
                          </>
                        ) : (
                          <span className="text-faint">Nadie</span>
                        )}
                      </span>
                      {ANSWERED.includes(c.status) ? (
                        <span className="w-14 text-right text-[12.5px] text-muted tnum">{duration(c.duration_seconds)}</span>
                      ) : (
                        <Chip tone={st.tone}>{st.label}</Chip>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel title="Pendientes por devolver" description="Primero las que ya tocaba devolver, después los seguimientos programados" bodyClassName="px-0 pb-2">
            {!data ? (
              <Skeleton className="mx-5 mb-4 h-24" />
            ) : data.callbacks.length === 0 ? (
              <Empty title="No hay llamadas por devolver" className="py-8">
                Todas las llamadas perdidas ya se devolvieron.
              </Empty>
            ) : (
              <ul className="scroll-quiet max-h-[420px] divide-y divide-line overflow-y-auto">
                {[...data.callbacks].sort((a, b) => a.due_at.localeCompare(b.due_at)).map((c) => {
                  const r = CALLBACK_REASON[c.reason] ?? { label: c.reason, tone: "neutral" as const };
                  return (
                    <li key={c.id} className="flex items-center gap-3 px-5 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium">{c.customers.name ?? prettyPhone(c.customers.phone_e164)}</span>
                        <span className="block text-[12px] text-muted">
                          {c.reason === "follow_up"
                            ? new Date(c.due_at).getTime() > Date.now()
                              ? `Seguimiento para el ${fullDate(c.due_at)}`
                              : `Seguimiento que tocaba ${when(c.due_at)}`
                            : `${r.label}, ${when(c.created_at)}`}
                        </span>
                      </span>
                      {c.agents ? <OwnerChip agent={c.agent_id} name={c.agents.name} /> : <Chip tone="stop">Sin comercial</Chip>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </main>
    </div>
  );
}

function LiveNote({ updated }: { updated: number | null }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, []);
  const secs = updated ? Math.round((Date.now() - updated) / 1000) : null;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Dot tone="go" pulse className="scale-75" />
      En vivo{secs != null ? `, actualizado ${secs < 10 ? "ahora" : `hace ${secs} s`}` : ""}
    </span>
  );
}

function Figure({ label, value, note, tone }: { label: string; value: number | undefined; note?: string; tone?: "stop" | "hold" }) {
  return (
    <div className="border-white/10 px-5 py-5 sm:px-10 [&:nth-child(even)]:border-l xl:[&:not(:first-child)]:border-l [&:nth-child(n+3)]:border-t xl:[&:nth-child(n+3)]:border-t-0">
      <p className="flex items-center gap-2 text-[13px] text-white/60">
        {tone && <span className={cn("size-2 rounded-full", tone === "stop" ? "bg-[#ff6b66]" : "bg-[#f5b13d]")} aria-hidden />}
        {label}
      </p>
      {value == null ? <Skeleton className="mt-2 h-10 w-16 bg-white/10" /> : <p className="mt-2 text-[34px] leading-none font-bold sm:text-[46px] figure">{value}</p>}
      {note && <p className="mt-2 text-[12.5px] text-white/55">{note}</p>}
    </div>
  );
}

/** El tacómetro: de los clientes que volvieron a llamar, cuántos los atendió su mismo comercial. */
function SameAgent({ view }: { view: { returning: number; sameAgent: number; returningAnswered: number } | null }) {
  if (!view) return <Skeleton className="h-40 bg-white/10" />;
  if (view.returning === 0)
    return (
      <div className="rounded-xl bg-white/[0.05] px-5 py-5 text-[13.5px] leading-relaxed text-white/65">
        Cuando un cliente vuelva a llamar, aquí verás si lo atendió su mismo comercial.
      </div>
    );
  const pct = view.returningAnswered ? Math.round((view.sameAgent / view.returningAnswered) * 100) : 0;
  const other = view.returningAnswered - view.sameAgent;
  return (
    <div className="flex flex-col items-center text-center">
      <Gauge value={pct} label="los atendió su mismo comercial" />
      <p className="-mt-1 text-[40px] leading-none font-bold figure">{pct}&nbsp;%</p>
      <p className="mt-2 text-[13.5px] text-white/80">
        de los {view.returning} clientes que volvieron
        <br />
        los atendió su mismo comercial
      </p>
      <p className="mt-1.5 text-[12.5px] text-white/50">{other > 0 ? `${other} pasaron a otra persona` : "Ninguno pasó a otra persona"}</p>
    </div>
  );
}

function Headline({
  view,
  metric,
  isToday,
}: {
  view: { rows: { id: string; name: string; value: number; presence: string }[]; inbound: unknown[] } | null;
  metric: "answered" | "new";
  isToday: boolean;
}) {
  if (!view) return <Skeleton className="h-40 bg-white/10" />;
  const worked = view.rows.filter((r) => r.value > 0);
  const total = view.rows.reduce((s, r) => s + r.value, 0);
  const top = worked[0];
  const bottom = worked[worked.length - 1];
  const share = top && total ? Math.round((top.value / total) * 100) : 0;
  const what = metric === "answered" ? "de las llamadas atendidas" : "de los clientes nuevos";
  const unbalanced = worked.length >= 1 && view.rows.length > 2 && share >= 45 && total >= 6;

  let title: string;
  let body: string;
  if (total === 0) {
    title = isToday ? "Todavía no hay llamadas atendidas hoy" : "Ese día no hubo llamadas atendidas";
    body = isToday ? "Cuando entren, aquí verás cómo se reparten entre el equipo." : "Elige otro día para ver cómo se repartieron.";
  } else if (unbalanced) {
    title = `${firstName(top.name)} se lleva el ${share} % ${what}`;
    body = "Revisa en la tabla del equipo si los demás están conectados y disponibles para recibir.";
  } else {
    title = "El reparto va parejo";
    body =
      worked.length > 1
        ? `${worked.length} comerciales recibieron ${metric === "answered" ? "llamadas" : "clientes nuevos"}: desde ${bottom.value} hasta ${top.value} por persona.`
        : `Solo ${firstName(top.name)} ${metric === "answered" ? "atendió llamadas" : "recibió clientes nuevos"} ${isToday ? "hasta ahora" : "ese día"}.`;
  }

  return (
    <div>
      <div className="flex items-start gap-4">
        {unbalanced && <AgentAvatar agent={top.id} name={top.name} size={56} className="mt-1 hidden sm:inline-flex" />}
        <h2 className="max-w-[18ch] text-[34px] leading-[1.02] font-bold text-balance sm:text-[48px] display">{title}</h2>
      </div>
      <p className="mt-4 max-w-[52ch] text-[15px] leading-relaxed text-white/70">{body}</p>
    </div>
  );
}

function TeamTable({ data, dueByAgent }: { data: Overview | null; dueByAgent?: Map<string, number> }) {
  return (
    <Panel title="Equipo" description="Quién está conectado ahora y cómo le ha ido en el día" bodyClassName="px-0 pb-1">
      {!data ? (
        <div className="space-y-2 px-5 pb-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-11" />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13.5px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-muted">
                <th className="py-2 pr-3 pl-5 font-medium">Comercial</th>
                <th className="px-3 py-2 text-right font-medium">Atendidas</th>
                <th className="px-3 py-2 text-right font-medium" title="Le sonó solo a esa persona y no contestó">
                  No contestó
                </th>
                <th className="px-3 py-2 text-right font-medium">Devueltas</th>
                <th className="px-3 py-2 text-right font-medium">Ventas</th>
                <th className="px-3 py-2 text-right font-medium">Por devolver</th>
                <th className="py-2 pr-5 pl-3 text-right font-medium">Hablando</th>
              </tr>
            </thead>
            <tbody>
              {data.stats.map((s) => {
                const p = PRESENCE[presenceOf(s)];
                return (
                  <tr key={s.id} className="border-b border-line last:border-0">
                    <td className="py-2.5 pr-3 pl-5">
                      <span className="flex items-center gap-2.5">
                        <AgentAvatar agent={s.id} name={s.name} size={32} presence />
                        <span className="leading-tight">
                          <span className="block font-medium">{s.name}</span>
                          <span className="block text-[12px] text-muted">{p.label}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-3 text-right font-semibold tnum">{s.inbound_answered}</td>
                    <td className={cn("px-3 text-right tnum", s.missed > 0 ? "font-medium text-stop-ink" : "text-muted")}>{s.missed}</td>
                    <td className="px-3 text-right tnum">{s.outbound}</td>
                    <td className="px-3 text-right tnum">{s.sales}</td>
                    <td className={cn("px-3 text-right tnum", (dueByAgent?.get(s.id) ?? 0) > 0 ? "font-medium text-hold-ink" : "text-muted")}>{dueByAgent?.get(s.id) ?? 0}</td>
                    <td className="py-2.5 pr-5 pl-3 text-right text-muted tnum">{s.talk_seconds ? minutes(s.talk_seconds) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
