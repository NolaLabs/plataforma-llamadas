"use client";
/**
 * El equipo en el navegador: quién es quién, de qué color y si está conectado.
 * Lo carga el marco de la aplicación y se refresca solo cada 20 s.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "@/components/ui";
import { firstName, initials } from "@/lib/format";
import { PRESENCE } from "@/lib/labels";
import { NO_OWNER, teamColor, type TeamColor, type TeamMember } from "@/lib/team";

const TeamContext = createContext<{ team: TeamMember[]; refresh: () => void }>({ team: [], refresh: () => {} });

export function TeamProvider({ initial, children }: { initial: TeamMember[]; children: ReactNode }) {
  const [team, setTeam] = useState(initial);
  const refresh = useCallback(async () => {
    const r = await fetch("/api/team", { cache: "no-store" });
    if (r.ok) setTeam(await r.json());
  }, []);
  useEffect(() => {
    const t = setInterval(refresh, 20000);
    return () => clearInterval(t);
  }, [refresh]);
  const value = useMemo(() => ({ team, refresh }), [team, refresh]);
  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function useTeam(): TeamMember[] {
  return useContext(TeamContext).team;
}

/** Para que la consola actualice la barra apenas cambia de estado (pausa, en llamada). */
export function useRefreshTeam(): () => void {
  return useContext(TeamContext).refresh;
}

/** Busca a un comercial por id o, si solo se tiene el nombre (historial), por nombre. */
export function useMember(idOrName: string | null | undefined): TeamMember | null {
  const team = useTeam();
  if (!idOrName) return null;
  return team.find((m) => m.id === idOrName) ?? team.find((m) => m.name === idOrName) ?? null;
}

export function useMemberColor(idOrName: string | null | undefined): TeamColor {
  const m = useMember(idOrName);
  return m ? teamColor(m.color) : NO_OWNER;
}

const PRESENCE_DOT = {
  available: "bg-go-bright",
  in_call: "bg-busy",
  paused: "bg-hold",
  offline: "bg-faint",
} as const;

/**
 * Avatar de un comercial con su color. Con `presence` muestra el punto de estado en la esquina.
 * `ring` es el color del borde que separa el punto del fondo (blanco sobre tarjetas, grafito en la barra).
 */
export function AgentAvatar({
  agent,
  name,
  size = 28,
  presence,
  ring = "ring-surface",
  className,
}: {
  agent?: string | null;
  name: string | null | undefined;
  size?: number;
  presence?: boolean;
  ring?: string;
  className?: string;
}) {
  const m = useMember(agent ?? name);
  const color = m ? teamColor(m.color) : NO_OWNER;
  const dot = Math.max(8, Math.round(size * 0.3));
  return (
    <span className={cn("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      <span
        aria-hidden
        className="grid size-full place-items-center rounded-full font-semibold text-white wide"
        style={{ background: color.solid, fontSize: Math.max(9, Math.round(size * 0.37)) }}
      >
        {initials(m?.name ?? name)}
      </span>
      {presence && m && (
        <span
          title={PRESENCE[m.presence].label}
          className={cn("absolute -right-px -bottom-px rounded-full ring-2", ring, PRESENCE_DOT[m.presence], m.presence === "available" && "animate-breathe")}
          style={{ width: dot, height: dot }}
        />
      )}
    </span>
  );
}

/** Etiqueta de dueño: "Laura" con su color. Sin dueño, gris. */
export function OwnerChip({ agent, name, prefix, className }: { agent?: string | null; name: string | null | undefined; prefix?: string; className?: string }) {
  const m = useMember(agent ?? name);
  const color = m ? teamColor(m.color) : NO_OWNER;
  const label = m?.name ?? name;
  return (
    <span
      className={cn("inline-flex h-6 items-center gap-1.5 rounded-full pr-2.5 pl-1 text-[12.5px] font-medium whitespace-nowrap", className)}
      style={{ background: color.soft, color: color.ink }}
    >
      <span aria-hidden className="grid size-4 place-items-center rounded-full text-[8.5px] font-bold text-white" style={{ background: color.solid }}>
        {initials(label)}
      </span>
      {prefix}
      {label ? firstName(label) : "Sin comercial"}
    </span>
  );
}

/** Avatar de un cliente: en el tono de su comercial, para ver de un vistazo de quién es. */
export function CustomerAvatar({ owner, name, size = 40, strong, className }: { owner: string | null | undefined; name: string | null | undefined; size?: number; strong?: boolean; className?: string }) {
  const color = useMemberColor(owner);
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-full font-semibold wide", className)}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.36)),
        background: strong ? color.solid : color.soft,
        color: strong ? "#fff" : color.ink,
      }}
    >
      {name ? initials(name) : "#"}
    </span>
  );
}
