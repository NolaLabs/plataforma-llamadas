"use client";
// Panel admin: cómo le fue a cada comercial, todas las llamadas y devoluciones pendientes.
import { useCallback, useEffect, useState } from "react";
import { prettyPhone } from "@/lib/phone";

interface Stat {
  id: string;
  name: string;
  status: string;
  in_call: boolean;
  last_seen_at: string | null;
  inbound_answered: number;
  outbound: number;
  missed: number;
  held: number;
  pending_callbacks: number;
  sales: number;
  talk_seconds: number;
}
interface Overview {
  totals: { inbound: number; answered: number; lost: number; pending_callbacks: number };
  stats: Stat[];
  calls: {
    id: string;
    direction: string;
    status: string;
    routing_reason: string | null;
    started_at: string;
    duration_seconds: number | null;
    voicemail_url: string | null;
    customers: { phone_e164: string; name: string | null } | null;
    agents: { name: string } | null;
    business_lines: { label: string } | null;
  }[];
  callbacks: { id: string; reason: string; created_at: string; customers: { phone_e164: string; name: string | null }; agents: { name: string } | null }[];
}

const STATUS: Record<string, string> = {
  answered: "Contestada",
  completed: "Contestada",
  missed: "Perdida",
  abandoned: "Colgó en espera",
  voicemail: "Buzón",
  queued: "En espera",
  ringing: "Timbrando",
};
const todayISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });

function presence(s: Stat) {
  const online = s.last_seen_at && Date.now() - new Date(s.last_seen_at).getTime() < 60000;
  if (!online || s.status === "offline") return ["Desconectado", "bg-gray-300"];
  if (s.in_call) return ["En llamada", "bg-blue-500"];
  if (s.status === "paused") return ["En pausa", "bg-amber-500"];
  return ["Disponible", "bg-green-500"];
}

export default function AdminPage() {
  const [day, setDay] = useState(todayISO());
  const [data, setData] = useState<Overview | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const from = new Date(`${day}T00:00:00-05:00`).toISOString();
    const to = new Date(`${day}T23:59:59-05:00`).toISOString();
    const r = await fetch(`/api/admin/overview?from=${from}&to=${to}`);
    if (!r.ok) return setErr("No tienes permisos de administrador.");
    setData(await r.json());
  }, [day]);

  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]);

  const card = "rounded-xl border border-gray-200 bg-white p-4";
  return (
    <div className="min-h-screen">
      <header className="bg-white border-b border-gray-200 px-6 py-3 flex items-center gap-4">
        <h1 className="font-semibold">Panel de administración</h1>
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="rounded-md border border-gray-300 px-2 py-1 text-sm" />
        <a href="/agente" className="ml-auto text-sm underline text-gray-600">Ir a mi consola</a>
      </header>
      {err && <div className="bg-red-50 text-red-700 text-sm px-6 py-2">{err}</div>}
      {data && (
        <main className="p-6 space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              ["Llamadas entrantes", data.totals.inbound],
              ["Contestadas", data.totals.answered],
              ["Perdidas / buzón", data.totals.lost],
              ["Por devolver (total)", data.totals.pending_callbacks],
            ].map(([l, v]) => (
              <div key={l as string} className={card}>
                <p className="text-sm text-gray-500">{l}</p>
                <p className="text-3xl font-semibold">{v}</p>
              </div>
            ))}
          </div>

          <div className={card + " overflow-x-auto"}>
            <h2 className="font-medium mb-3">Por comercial</h2>
            <table className="w-full text-sm">
              <thead className="text-left text-gray-500">
                <tr>
                  <th className="py-1">Comercial</th><th>Estado</th><th className="text-right">Contestadas</th><th className="text-right">No contestó</th>
                  <th className="text-right">Puestas en espera</th><th className="text-right">Salientes</th><th className="text-right">Sin devolver</th>
                  <th className="text-right">Ventas</th><th className="text-right">Min. hablados</th>
                </tr>
              </thead>
              <tbody>
                {data.stats.map((s) => {
                  const [label, dot] = presence(s);
                  return (
                    <tr key={s.id} className="border-t border-gray-100">
                      <td className="py-2 font-medium">{s.name}</td>
                      <td><span className={`inline-block h-2 w-2 rounded-full mr-1 ${dot}`} />{label}</td>
                      <td className="text-right">{s.inbound_answered}</td>
                      <td className={`text-right ${s.missed ? "text-red-600 font-medium" : ""}`}>{s.missed}</td>
                      <td className="text-right">{s.held}</td>
                      <td className="text-right">{s.outbound}</td>
                      <td className={`text-right ${s.pending_callbacks ? "text-red-600 font-medium" : ""}`}>{s.pending_callbacks}</td>
                      <td className="text-right">{s.sales}</td>
                      <td className="text-right">{Math.round(s.talk_seconds / 60)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid lg:grid-cols-3 gap-6">
            <div className={card + " lg:col-span-2 overflow-x-auto"}>
              <h2 className="font-medium mb-3">Llamadas del día</h2>
              <table className="w-full text-sm">
                <thead className="text-left text-gray-500">
                  <tr><th className="py-1">Hora</th><th>Cliente</th><th>Línea</th><th>Comercial</th><th>Estado</th><th className="text-right">Dur.</th></tr>
                </thead>
                <tbody>
                  {data.calls.map((c) => (
                    <tr key={c.id} className="border-t border-gray-100">
                      <td className="py-1.5">{new Date(c.started_at).toLocaleTimeString("es-CO", { timeStyle: "short" })} {c.direction === "outbound" ? "↗" : "↙"}</td>
                      <td>{c.customers?.name ?? prettyPhone(c.customers?.phone_e164)}</td>
                      <td className="text-gray-500">{c.business_lines?.label ?? "—"}</td>
                      <td>{c.agents?.name ?? "—"}</td>
                      <td>
                        {STATUS[c.status] ?? c.status}
                        {c.voicemail_url && <a className="ml-1 underline text-blue-700" href={`${c.voicemail_url}.mp3`} target="_blank">▶</a>}
                      </td>
                      <td className="text-right">{c.duration_seconds ? `${Math.floor(c.duration_seconds / 60)}:${String(c.duration_seconds % 60).padStart(2, "0")}` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={card}>
              <h2 className="font-medium mb-3">Pendientes por devolver</h2>
              <ul className="space-y-2 text-sm">
                {data.callbacks.map((c) => (
                  <li key={c.id} className="border-t border-gray-100 pt-2">
                    <p className="font-medium">{c.customers.name ?? prettyPhone(c.customers.phone_e164)}</p>
                    <p className="text-gray-500">{c.agents?.name ?? "Sin asignar"} · {new Date(c.created_at).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
