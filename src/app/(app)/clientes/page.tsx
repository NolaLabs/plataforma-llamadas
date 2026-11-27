"use client";
// Directorio de clientes: cada número que ha llamado, con quién quedó y qué se le cotizó.
// El admin ve todos y puede cambiar el comercial asignado; cada comercial ve los suyos.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Car, Check, PhoneMissed, PhoneOutgoing, Search, UserRoundX, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { useMe } from "@/components/shell/Shell";
import { CustomerHistory, lastQuote } from "@/components/call/CustomerHistory";
import { Button, Chip, Empty, Input, PriceTag, Segmented, Select, Skeleton, Spinner, cn } from "@/components/ui";
import { AgentAvatar, CustomerAvatar, OwnerChip, useMemberColor } from "@/components/team";
import { when } from "@/lib/format";
import { prettyPhone } from "@/lib/phone";
import { api, type CustomerListItem, type Lookup } from "@/lib/types";

type Scope = "all" | "unassigned" | "mine";

interface ListResponse {
  customers: CustomerListItem[];
  agents: { id: string; name: string }[];
  scope: Scope;
}

export default function CustomersPage() {
  const [scope, setScope] = useState<Scope>("all");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<ListResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [preselect, setPreselect] = useState<string | null>(null);
  const isAdmin = useMe().role === "admin";

  useEffect(() => {
    const t = setTimeout(() => setQuery(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  // /clientes?c=+57… abre directamente esa ficha
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("c");
    if (c) {
      setPreselect(c);
      setQ(prettyPhone(c).replace(/\s/g, ""));
    }
  }, []);

  const load = useCallback(async () => {
    const sp = new URLSearchParams({ scope });
    if (query.trim()) sp.set("q", query.trim());
    const r = await api<ListResponse>(`/api/customers?${sp}`);
    setData(r);
    return r;
  }, [scope, query]);

  useEffect(() => {
    load().then((r) => {
      if (preselect) {
        const hit = r.customers.find((c) => c.phone_e164 === preselect);
        if (hit) setSelected(hit.id);
        setPreselect(null);
      } else if (window.innerWidth >= 1024) {
        // En escritorio la ficha nunca queda vacía: se abre el cliente más reciente.
        setSelected((cur) => (cur && r.customers.some((c) => c.id === cur) ? cur : (r.customers[0]?.id ?? null)));
      }
    });
  }, [load, preselect]);

  const current = useMemo(() => data?.customers.find((c) => c.id === selected) ?? null, [data, selected]);

  return (
    <div className="flex h-dvh flex-col max-lg:h-[calc(100dvh-3.5rem)]">
      <PageHeader title="Clientes" description={!isAdmin ? "Los clientes que quedaron contigo" : "Cada número que ha llamado y con quién quedó"} />
      <div className="grid min-h-0 flex-1 lg:grid-cols-[400px_minmax(0,1fr)]">
        {/* Lista */}
        <section className={cn("flex min-h-0 flex-col border-r border-line bg-surface", selected && "max-lg:hidden")}>
          <div className="space-y-3 border-b border-line px-4 py-4">
            <label className="relative block">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, número o vehículo" className="pl-9" aria-label="Buscar cliente" />
            </label>
            {isAdmin && (
              <Segmented<Scope>
                size="sm"
                label="Qué clientes"
                value={scope}
                onChange={(s) => {
                  setScope(s);
                  setSelected(null);
                }}
                options={[
                  { value: "all", label: "Todos" },
                  { value: "unassigned", label: "Sin comercial" },
                  { value: "mine", label: "Los míos" },
                ]}
                className="w-full [&>button]:flex-1 [&>button]:justify-center"
              />
            )}
          </div>
          <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">
            {!data ? (
              <div className="space-y-1 p-2">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="flex gap-3 px-3 py-3">
                    <Skeleton className="size-10 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-3.5 w-36" />
                      <Skeleton className="h-3 w-52" />
                    </div>
                  </div>
                ))}
              </div>
            ) : data.customers.length === 0 ? (
              <Empty icon={query ? <Search className="size-5" /> : <UsersRound className="size-5" />} title={query ? "Ningún cliente coincide" : "Todavía no hay clientes aquí"}>
                {query ? "Revisa el número o busca por el nombre." : "Cada persona que llame queda guardada aquí con su historial."}
              </Empty>
            ) : (
              <ul className="p-2">
                {data.customers.map((c) => (
                  <li key={c.id}>
                    <CustomerRow c={c} active={c.id === selected} onSelect={() => setSelected(c.id)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          {data && data.customers.length > 0 && (
            <p className="border-t border-line px-4 py-2.5 text-[12px] text-muted">
              {data.customers.length >= 300 ? "Se muestran los 300 más recientes; busca para encontrar otros." : `${data.customers.length} ${data.customers.length === 1 ? "cliente" : "clientes"}`}
            </p>
          )}
        </section>

        {/* Ficha */}
        <section className={cn("scroll-quiet min-h-0 overflow-y-auto", !selected && "max-lg:hidden")}>
          {current ? (
            <CustomerDetail
              key={current.id}
              item={current}
              agents={data?.agents ?? []}
              canReassign={isAdmin}
              onBack={() => setSelected(null)}
              onChanged={load}
            />
          ) : (
            <div className="grid h-full place-items-center p-8">
              <Empty icon={<UsersRound className="size-5" />} title="Elige un cliente">
                Verás todas sus llamadas, qué pidió, qué precio se le dio y con qué comercial quedó.
              </Empty>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function CustomerRow({ c, active, onSelect }: { c: CustomerListItem; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "true" : undefined}
      className={cn("flex w-full gap-3 rounded-lg px-3 py-3 text-left transition-colors", active ? "bg-surface shadow-lift ring-1 ring-line-strong" : "hover:bg-ink/[0.035]")}
    >
      <CustomerAvatar owner={c.assigned_agent_id} name={c.name} size={40} strong={active} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-[14px] font-medium">{c.name ?? <span className="figure">{prettyPhone(c.phone_e164)}</span>}</span>
          <span className="ml-auto shrink-0 text-[12px] text-muted tnum">{when(c.last_call_at ?? c.created_at)}</span>
        </span>
        <span className="mt-0.5 block truncate text-[13px] text-muted">{c.vehicle ?? (c.name ? prettyPhone(c.phone_e164) : "Sin datos todavía")}</span>
        <span className="mt-2 flex items-center gap-2">
          {c.agent_name ? (
            <OwnerChip agent={c.assigned_agent_id} name={c.agent_name} />
          ) : (
            <Chip tone="stop">Sin comercial</Chip>
          )}
          {c.pending_callback && (
            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-stop-ink" title="Tiene una llamada por devolver">
              <PhoneMissed className="size-3.5" />
              Por devolver
            </span>
          )}
          {c.last_price != null && <PriceTag value={c.last_price} size="sm" className="ml-auto" />}
        </span>
      </span>
    </button>
  );
}

function CustomerDetail({
  item,
  agents,
  canReassign,
  onBack,
  onChanged,
}: {
  item: CustomerListItem;
  agents: { id: string; name: string }[];
  canReassign: boolean;
  onBack: () => void;
  onChanged: () => Promise<unknown>;
}) {
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [agentId, setAgentId] = useState(item.assigned_agent_id ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const loadLookup = useCallback(() => {
    api<Lookup>(`/api/customers/lookup?phone=${encodeURIComponent(item.phone_e164)}`)
      .then(setLookup)
      .catch(() => setLookup({ customer: null, history: [] }));
  }, [item.phone_e164]);

  useEffect(loadLookup, [loadLookup]);
  const owner = useMemberColor(item.assigned_agent_id);

  const quote = lookup ? lastQuote(lookup.history) : null;
  const changed = agentId !== (item.assigned_agent_id ?? "");
  const answered = lookup?.history.filter((h) => ["completed", "answered"].includes(h.status)).length ?? 0;

  async function reassign() {
    setSaving(true);
    await api(`/api/admin/customers/${item.id}`, { method: "PATCH", json: { agentId: agentId || null } });
    await onChanged();
    loadLookup();
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="mx-auto max-w-[880px] space-y-6 px-4 py-6 lg:px-8">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink lg:hidden">
        <ArrowLeft className="size-4" />
        Clientes
      </button>

      <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-lift animate-enter">
        <div className="flex flex-wrap items-start gap-5 px-6 pt-7 pb-6" style={{ background: `linear-gradient(180deg, ${owner.soft} 0%, transparent 100%)` }}>
          <CustomerAvatar owner={item.assigned_agent_id} name={item.name} size={64} strong />
          <div className="min-w-0 flex-1">
            <h2 className="text-[30px] leading-[1.05] font-bold text-balance display">{item.name ?? <span className="figure">{prettyPhone(item.phone_e164)}</span>}</h2>
            {item.name && <p className="mt-1.5 text-[17px] text-muted figure">{prettyPhone(item.phone_e164)}</p>}
            {(lookup?.customer?.vehicle ?? item.vehicle) && (
              <p className="mt-2 inline-flex items-center gap-2 text-[13.5px] text-ink/80">
                <Car className="size-4 text-faint" />
                {lookup?.customer?.vehicle ?? item.vehicle}
              </p>
            )}
          </div>
          <Link
            href={`/agente?llamar=${encodeURIComponent(item.phone_e164)}`}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-ink px-4 text-[14px] font-medium text-white transition-colors hover:bg-ink-2"
          >
            <PhoneOutgoing className="size-4" />
            Llamar
          </Link>
        </div>

        <dl className="grid gap-px border-t border-line bg-line sm:grid-cols-3">
          <div className="bg-surface px-6 py-4">
            <dt className="text-[12.5px] text-muted">Llamadas</dt>
            <dd className="mt-1 text-[22px] leading-none font-semibold figure">{lookup ? lookup.history.length : "—"}</dd>
            <dd className="mt-1.5 text-[12.5px] text-muted">{lookup ? `${answered} atendidas` : " "}</dd>
          </div>
          <div className="bg-surface px-6 py-4">
            <dt className="text-[12.5px] text-muted">Llamó por primera vez</dt>
            <dd className="mt-1 text-[15px] font-medium">{when(item.created_at)}</dd>
            <dd className="mt-1.5 text-[12.5px] text-muted">Última: {when(item.last_call_at)}</dd>
          </div>
          <div className="bg-surface px-6 py-4">
            <dt className="text-[12.5px] text-muted">Último precio</dt>
            <dd className="mt-1.5">{quote ? <PriceTag value={quote.quoted_price!} /> : <span className="text-[15px] text-faint">Sin cotización</span>}</dd>
            {quote?.part_requested && <dd className="mt-1.5 truncate text-[12.5px] text-muted">{quote.part_requested}</dd>}
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-line bg-surface px-6 py-5 shadow-lift">
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-[17px] font-bold display">Comercial asignado</h3>
            <p className="mt-0.5 max-w-[60ch] text-[13px] text-muted">
              Cuando este cliente vuelva a llamar, le suena primero a esta persona. Así recibe siempre la misma atención y el mismo precio.
            </p>
          </div>
          {canReassign ? (
            <div className="flex items-center gap-2">
              <Select value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Comercial asignado" className="w-52">
                <option value="">Sin comercial</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
              {changed && (
                <Button variant="primary" onClick={reassign} disabled={saving} icon={saving ? <Spinner /> : undefined}>
                  {agentId ? "Reasignar" : "Quitar comercial"}
                </Button>
              )}
              {saved && !changed && (
                <span className="inline-flex items-center gap-1 text-[13px] font-medium text-go-ink">
                  <Check className="size-4" />
                  Guardado
                </span>
              )}
            </div>
          ) : item.agent_name ? (
            <span className="inline-flex items-center gap-2 text-[14px] font-medium">
              <AgentAvatar agent={item.assigned_agent_id} name={item.agent_name} size={28} />
              {item.agent_name}
            </span>
          ) : (
            <Chip tone="stop" icon={<UserRoundX className="size-3.5" />}>
              Sin comercial
            </Chip>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface shadow-lift">
        <header className="border-b border-line px-6 py-4">
          <h3 className="text-[17px] font-bold display">Historial</h3>
          <p className="text-[12.5px] text-muted">Las últimas 15 llamadas, de la más reciente a la más antigua</p>
        </header>
        <div className="px-6 py-5">
          <CustomerHistory lookup={lookup} />
        </div>
      </section>
    </div>
  );
}
