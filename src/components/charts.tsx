"use client";
/**
 * Gráficos del panel, hechos a mano (HTML/SVG) para que pesen poco y sigan las reglas de la guía:
 * barras de máximo 24 px con punta redondeada de 4 px, separación de 2 px, cuadrícula tenue,
 * etiquetas selectivas y un tooltip por barra.
 * Colores validados con dataviz/scripts/validate_palette.js: atendidas #3a6df0, perdidas #e0524c.
 */
import { useState } from "react";
import { Dot, cn } from "@/components/ui";
import { PRESENCE, type Presence } from "@/lib/labels";
import { firstName } from "@/lib/format";

export const SERIES = { answered: "#3a6df0", lost: "#e0524c", over: "#d98200" } as const;

export interface DistributionRow {
  id: string;
  name: string;
  value: number;
  presence: Presence;
}

/**
 * Reparto por comercial: una barra por persona contra la línea de "parejo" (el total dividido entre
 * quienes trabajaron). Quien recibe mucho más que lo parejo se marca en ámbar con su etiqueta.
 */
export function DistributionBars({ rows, unit, emptyText }: { rows: DistributionRow[]; unit: [string, string]; emptyText: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const total = rows.reduce((s, r) => s + r.value, 0);
  const working = rows.filter((r) => r.value > 0 || r.presence !== "offline").length || 1;
  const fair = total / working;
  const max = Math.max(...rows.map((r) => r.value), fair * 1.15, 1);
  const pct = (v: number) => `${(v / max) * 100}%`;
  const isOver = (v: number) => total >= 10 && v > fair * 1.5;

  if (total === 0) return <p className="py-10 text-center text-[13.5px] text-muted">{emptyText}</p>;

  return (
    <div className="relative">
      <div className="space-y-2">
        {rows.map((r) => {
          const over = isOver(r.value);
          const share = total ? Math.round((r.value / total) * 100) : 0;
          const p = PRESENCE[r.presence];
          return (
            <div
              key={r.id}
              className="grid grid-cols-[148px_minmax(0,1fr)] items-center gap-4 rounded-md px-2 py-1.5 sm:grid-cols-[190px_minmax(0,1fr)]"
              onMouseEnter={() => setHover(r.id)}
              onMouseLeave={() => setHover(null)}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Dot tone={p.tone} />
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-medium">{r.name}</span>
                  <span className="block text-[12px] text-muted">{p.label}</span>
                </span>
              </div>
              <div className="relative flex h-7 items-center" role="img" aria-label={`${r.name}: ${r.value} ${r.value === 1 ? unit[0] : unit[1]}, ${share} % del total`}>
                <span
                  className={cn("h-3.5 rounded-r-[4px] transition-[width,opacity] duration-500 ease-out", hover && hover !== r.id && "opacity-50")}
                  style={{ width: pct(r.value), minWidth: r.value ? 4 : 0, background: over ? SERIES.over : SERIES.answered }}
                />
                <span className="relative z-[1] ml-1.5 flex items-baseline gap-1.5 rounded-xs bg-surface px-1 whitespace-nowrap">
                  <span className="text-[15px] font-semibold figure">{r.value}</span>
                  {over && <span className="text-[12px] font-medium text-hold-ink">recibe de más</span>}
                </span>
                {hover === r.id && (
                  <span className="pointer-events-none absolute -top-9 left-0 z-10 rounded-sm bg-ink px-2.5 py-1.5 text-[12px] whitespace-nowrap text-white shadow-float" style={{ left: `min(${pct(r.value)}, calc(100% - 180px))` }}>
                    {firstName(r.name)}: {r.value} {r.value === 1 ? unit[0] : unit[1]} · {share} % del total
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {/* Línea de reparto parejo: atraviesa la zona de barras */}
      <div className="pointer-events-none absolute inset-y-0 right-0 left-[calc(148px+1rem+0.5rem)] sm:left-[calc(190px+1rem+0.5rem)]" aria-hidden>
        <div className="relative h-full">
          <span className="absolute top-0 bottom-0 w-[1.5px] bg-ink/45" style={{ left: pct(fair) }} />
          <span className="absolute -top-6 -translate-x-1/2 rounded-xs bg-surface px-1 text-[11.5px] font-medium whitespace-nowrap text-muted" style={{ left: pct(fair) }}>
            Parejo: {fair.toFixed(fair < 10 ? 1 : 0).replace(".", ",")}
          </span>
        </div>
      </div>
    </div>
  );
}

export interface HourBucket {
  hour: number;
  answered: number;
  lost: number;
}

function hourLabel(h: number) {
  if (h === 12) return "12 m.";
  return h < 12 ? `${h} a. m.` : `${h - 12} p. m.`;
}

/** Llamadas por hora del día: contestadas y perdidas apiladas, con separación de 2 px. */
export function HourColumns({ buckets }: { buckets: HourBucket[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...buckets.map((b) => b.answered + b.lost), 1);
  const nice = max <= 5 ? 5 : max <= 10 ? 10 : Math.ceil(max / 10) * 10;
  const ticks = [0, nice / 2, nice];
  const H = 200;
  const peak = buckets.reduce((best, b) => (b.answered + b.lost > best.answered + best.lost ? b : best), buckets[0]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-[12.5px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: SERIES.answered }} />
          Contestadas
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: SERIES.lost }} />
          Perdidas o con mensaje
        </span>
      </div>
      <div className="relative flex gap-3">
        <div className="relative w-6 shrink-0 text-right text-[11.5px] text-faint tnum" style={{ height: H }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: H - (t / nice) * H }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative flex-1">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 left-0 h-px bg-line" style={{ top: H - (t / nice) * H }} aria-hidden />
          ))}
          <div className="relative flex items-end justify-between gap-1" style={{ height: H }}>
            {buckets.map((b) => {
              const total = b.answered + b.lost;
              const hA = (b.answered / nice) * H;
              const hL = (b.lost / nice) * H;
              return (
                <div
                  key={b.hour}
                  className="relative flex h-full flex-1 cursor-default flex-col items-center justify-end"
                  onMouseEnter={() => setHover(b.hour)}
                  onMouseLeave={() => setHover(null)}
                  role="img"
                  aria-label={`${hourLabel(b.hour)}: ${b.answered} contestadas, ${b.lost} perdidas`}
                >
                  {hover === b.hour && <span className="absolute inset-x-0 top-0 bottom-0 rounded-sm bg-ink/[0.04]" aria-hidden />}
                  {b === peak && total > 0 && hover == null && (
                    <span className="mb-1 text-[11.5px] font-semibold text-ink figure">{total}</span>
                  )}
                  <div className="relative flex w-full max-w-6 flex-col items-stretch">
                    {b.lost > 0 && <span className="rounded-t-[4px]" style={{ height: Math.max(hL, 2), background: SERIES.lost, marginBottom: b.answered > 0 ? 2 : 0 }} />}
                    {b.answered > 0 && <span className={cn(b.lost > 0 ? "" : "rounded-t-[4px]")} style={{ height: Math.max(hA - (b.lost > 0 ? 2 : 0), 2), background: SERIES.answered }} />}
                  </div>
                  {hover === b.hour && (
                    <span className="pointer-events-none absolute bottom-full z-10 mb-1 rounded-sm bg-ink px-2.5 py-1.5 text-[12px] whitespace-nowrap text-white shadow-float">
                      <span className="block font-medium">{hourLabel(b.hour)}</span>
                      {b.answered} contestadas · {b.lost} perdidas
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between gap-1">
            {buckets.map((b) => (
              <span key={b.hour} className="flex-1 text-center text-[11px] whitespace-nowrap text-faint">
                {b.hour % 2 === 0 ? hourLabel(b.hour) : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
