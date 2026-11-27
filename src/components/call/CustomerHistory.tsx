"use client";
import { CalendarClock, PhoneIncoming, PhoneMissed, PhoneOutgoing, Voicemail } from "lucide-react";
import { Chip, Empty, PriceTag, Skeleton, cn } from "@/components/ui";
import { AgentAvatar } from "@/components/team";
import { duration, firstName, fullDate, when } from "@/lib/format";
import { callStatus, outcomeOf } from "@/lib/labels";
import type { HistoryItem, Lookup, NoteRow } from "@/lib/types";

/** La cotización más reciente con precio: lo que hay que sostenerle al cliente. */
export function lastQuote(history: HistoryItem[]): (NoteRow & { by: string | null }) | null {
  for (const h of history) {
    const n = [...h.call_notes].sort((a, b) => b.created_at.localeCompare(a.created_at)).find((x) => x.quoted_price != null);
    if (n) return { ...n, by: h.agents?.name ?? null };
  }
  return null;
}

function CallIcon({ item }: { item: HistoryItem }) {
  const lost = ["missed", "abandoned"].includes(item.status);
  const vm = item.status === "voicemail";
  const Icon = item.direction === "outbound" ? PhoneOutgoing : lost ? PhoneMissed : vm ? Voicemail : PhoneIncoming;
  return (
    <span
      className={cn(
        "relative z-10 grid size-7 shrink-0 place-items-center rounded-full ring-4 ring-surface",
        lost ? "bg-stop-soft text-stop-ink" : vm ? "bg-hold-soft text-hold-ink" : item.direction === "outbound" ? "bg-ink/[0.06] text-muted" : "bg-go-soft text-go-ink",
      )}
    >
      <Icon className="size-3.5" strokeWidth={2} />
    </span>
  );
}

export function CustomerHistory({
  lookup,
  skipCallId,
  compact,
  className,
}: {
  lookup: Lookup | null;
  /** La llamada en curso, que no hace falta repetir en el historial. */
  skipCallId?: string | null;
  compact?: boolean;
  className?: string;
}) {
  if (!lookup) {
    return (
      <div className={cn("space-y-4", className)}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-3">
            <Skeleton className="size-7 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-40" />
              <Skeleton className="h-3.5 w-64" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const items = lookup.history.filter((h) => h.id !== skipCallId);
  if (!lookup.customer || items.length === 0) {
    return (
      <Empty icon={<PhoneIncoming className="size-5" />} title="Primera vez que llama" className={className}>
        No hay llamadas anteriores de este número. Lo que anotes al colgar queda para la próxima.
      </Empty>
    );
  }

  return (
    <ol className={cn("relative", className)}>
      <span className="absolute top-3 bottom-3 left-[13px] w-px bg-line" aria-hidden />
      {items.map((h) => {
        const st = callStatus(h.status);
        const notes = [...h.call_notes].sort((a, b) => b.created_at.localeCompare(a.created_at));
        return (
          <li key={h.id} className={cn("relative flex gap-3", compact ? "pb-4" : "pb-5", "last:pb-0")}>
            <CallIcon item={h} />
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                <span className="font-medium text-ink" title={fullDate(h.started_at)}>
                  {when(h.started_at)}
                </span>
                <span className="text-muted">{h.direction === "outbound" ? "Saliente" : "Entrante"}</span>
                {h.duration_seconds && ["completed", "answered"].includes(h.status) ? <span className="text-muted tnum">{duration(h.duration_seconds)}</span> : null}
                {!["completed", "answered"].includes(h.status) && <Chip tone={st.tone}>{st.label}</Chip>}
                {h.agents && (
                  <span className="ml-auto inline-flex items-center gap-1.5 text-[12.5px] text-muted">
                    <AgentAvatar name={h.agents.name} size={20} />
                    {firstName(h.agents.name)}
                  </span>
                )}
              </p>
              {notes.map((n, i) => {
                const o = outcomeOf(n.outcome);
                return (
                  <div key={i} className="mt-2 rounded-md bg-sunken px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Chip tone={o.tone}>{o.label}</Chip>
                      {n.part_requested && <span className="text-[13.5px] font-medium text-ink">{n.part_requested}</span>}
                      {n.quoted_price != null && <PriceTag value={n.quoted_price} size="sm" className="ml-auto" />}
                    </div>
                    {(n.vehicle || n.notes || n.follow_up_at) && (
                      <div className="mt-1.5 space-y-1 text-[13px] text-muted">
                        {n.vehicle && <p>{n.vehicle}</p>}
                        {n.notes && <p className="text-ink/80">{n.notes}</p>}
                        {n.follow_up_at && (
                          <p className="inline-flex items-center gap-1.5">
                            <CalendarClock className="size-3.5" />
                            Volver a llamar el {fullDate(n.follow_up_at)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
