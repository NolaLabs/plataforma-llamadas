"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { BarChart3, Headset, History, LogOut, Menu, SlidersHorizontal, UsersRound, X, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui";
import { AgentAvatar, TeamProvider, useMemberColor, useTeam } from "@/components/team";
import { firstName } from "@/lib/format";
import { PRESENCE } from "@/lib/labels";
import { TEAM_COLORS, type TeamMember } from "@/lib/team";
import type { Me } from "@/lib/types";
import { supabaseBrowser } from "@/lib/client/supabase-browser";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  admin?: boolean;
}

const NAV: NavItem[] = [
  { href: "/agente", label: "Consola", icon: Headset },
  { href: "/clientes", label: "Clientes", icon: UsersRound },
  { href: "/admin", label: "Resumen", icon: BarChart3, admin: true },
  { href: "/admin/llamadas", label: "Llamadas", icon: History, admin: true },
  { href: "/admin/ajustes", label: "Ajustes", icon: SlidersHorizontal, admin: true },
];

const MeContext = createContext<Me | null>(null);

/** Quién está usando la plataforma (lo pone el marco de la aplicación). */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe() fuera de <Shell>");
  return me;
}

function isActive(pathname: string, href: string) {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="#222a38" />
      <rect x="7.5" y="16" width="4" height="8" rx="2" fill={TEAM_COLORS[1].solid} />
      <rect x="14" y="11.5" width="4" height="12.5" rx="2" fill={TEAM_COLORS[0].solid} />
      <rect x="20.5" y="7" width="4" height="17" rx="2" fill={TEAM_COLORS[2].solid} />
    </svg>
  );
}

export function Shell({ me, demo, team, children }: { me: Me; demo: boolean; team: TeamMember[]; children: ReactNode }) {
  return (
    <TeamProvider initial={team}>
      <Frame me={me} demo={demo}>
        {children}
      </Frame>
    </TeamProvider>
  );
}

function Frame({ me, demo, children }: { me: Me; demo: boolean; children: ReactNode }) {
  const mine = useMemberColor(me.id);
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((n) => !n.admin || me.role === "admin");

  useEffect(() => setOpen(false), [pathname]);

  const nav = (
    <nav className="flex flex-col gap-0.5" aria-label="Secciones">
      {items.map((item, i) => {
        const active = isActive(pathname, item.href);
        const Icon = item.icon;
        const firstAdmin = item.admin && !items[i - 1]?.admin;
        return (
          <div key={item.href}>
            {firstAdmin && <p className="mt-5 mb-1.5 px-3 text-[12px] font-medium text-ink-muted">Administración</p>}
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-10 items-center gap-3 rounded-md px-3 text-[14px] font-medium transition-colors",
                active ? "bg-ink-2 text-white" : "text-ink-soft hover:bg-ink-2/60 hover:text-white",
              )}
            >
              {active && <span className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-r-full" style={{ background: mine.solid }} aria-hidden />}
              <Icon className={cn("size-[18px]", active ? "text-white" : "text-ink-muted group-hover:text-ink-soft")} strokeWidth={1.8} />
              {item.label}
            </Link>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh">
      {/* Barra lateral (escritorio) */}
      <aside className="scroll-quiet fixed inset-y-0 left-0 z-30 hidden w-60 flex-col overflow-y-auto bg-ink px-3 pt-5 pb-4 lg:flex">
        <Link href="/agente" className="mb-7 flex items-center gap-2.5 px-2">
          <Logo />
          <span className="leading-tight">
            <span className="block text-[14.5px] font-semibold whitespace-nowrap text-white">Central de llamadas</span>
            <span className="block text-[12px] text-ink-muted">Llamadas de Google Ads</span>
          </span>
        </Link>
        {nav}
        <TeamRoster me={me} demo={demo} />
        <div className="mt-auto pt-4">
          <UserCard me={me} demo={demo} />
        </div>
      </aside>

      {/* Barra superior (celular y tableta) */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 bg-ink px-4 lg:hidden">
        <button type="button" onClick={() => setOpen(true)} aria-label="Abrir menú" className="grid size-9 place-items-center rounded-md text-ink-soft hover:bg-ink-2">
          <Menu className="size-5" />
        </button>
        <Logo className="size-7" />
        <span className="text-[14px] font-semibold text-white wide">Central de llamadas</span>
        {demo && <span className="ml-auto rounded-full bg-tag px-2 py-0.5 text-[11px] font-semibold text-ink">Demostración</span>}
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menú">
          <button type="button" aria-label="Cerrar menú" className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col overflow-y-auto bg-ink px-3 pt-4 pb-4 animate-slide-in">
            <div className="mb-6 flex items-center justify-between px-2">
              <span className="flex items-center gap-2.5">
                <Logo />
                <span className="text-[14.5px] font-semibold text-white wide">Central de llamadas</span>
              </span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar menú" className="grid size-9 place-items-center rounded-md text-ink-soft hover:bg-ink-2">
                <X className="size-5" />
              </button>
            </div>
            {nav}
            <TeamRoster me={me} demo={demo} />
            <div className="mt-auto pt-4">
              <UserCard me={me} demo={demo} />
            </div>
          </div>
        </div>
      )}

      <div className="lg:pl-60">
        <MeContext.Provider value={me}>{children}</MeContext.Provider>
      </div>
    </div>
  );
}

function UserCard({ me, demo }: { me: Me; demo: boolean }) {
  const router = useRouter();
  async function signOut() {
    await supabaseBrowser().auth.signOut();
    router.replace("/login");
    router.refresh();
  }
  return (
    <div className="flex items-center gap-2.5 rounded-md px-2 py-2">
      <AgentAvatar agent={me.id} name={me.name} size={34} />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[13.5px] font-medium text-white">{me.name}</span>
        <span className="block text-[12px] text-ink-muted">{me.role === "admin" ? "Administrador" : "Comercial"}</span>
      </span>
      {!demo && (
        <button type="button" onClick={signOut} aria-label="Cerrar sesión" title="Cerrar sesión" className="grid size-8 place-items-center rounded-sm text-ink-muted hover:bg-ink-2 hover:text-white">
          <LogOut className="size-4" />
        </button>
      )}
    </div>
  );
}

/**
 * El equipo en la barra lateral: quién está conectado ahora, cada uno con su color.
 * En la demostración, tocar a alguien deja ver la plataforma como esa persona.
 */
function TeamRoster({ me, demo }: { me: Me; demo: boolean }) {
  const team = useTeam();
  const [switching, setSwitching] = useState<string | null>(null);
  const online = team.filter((m) => m.presence !== "offline").length;

  async function viewAs(agentId: string) {
    if (agentId === me.id) return;
    setSwitching(agentId);
    await fetch("/api/demo/as", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agentId }) });
    window.location.reload();
  }

  if (team.length === 0) return null;
  return (
    <section className="mt-6" aria-label="Equipo">
      <p className="mb-1.5 flex items-baseline justify-between px-3 text-[12px] font-medium text-ink-muted">
        Equipo
        <span className="font-normal tnum">
          {online} de {team.length} conectados
        </span>
      </p>
      <ul className="space-y-px">
        {team.map((m) => {
          const p = PRESENCE[m.presence];
          const isMe = m.id === me.id;
          const row = (
            <>
              <AgentAvatar agent={m.id} name={m.name} size={26} presence ring="ring-ink" />
              <span className={cn("min-w-0 flex-1 truncate text-[13.5px]", m.presence === "offline" ? "text-ink-muted" : "text-ink-soft")}>
                {firstName(m.name)}
              </span>
              <span className={cn("text-[11.5px] whitespace-nowrap", m.presence === "offline" ? "text-ink-muted/70" : "text-ink-muted")}>{switching === m.id ? "Entrando…" : p.label}</span>
            </>
          );
          return (
            <li key={m.id}>
              {demo && !isMe ? (
                <button
                  type="button"
                  onClick={() => viewAs(m.id)}
                  disabled={!!switching}
                  title={`Ver la plataforma como ${firstName(m.name)}`}
                  className="flex h-9 w-full items-center gap-2.5 rounded-md px-3 text-left transition-colors hover:bg-ink-2"
                >
                  {row}
                </button>
              ) : (
                <div className={cn("flex h-9 items-center gap-2.5 rounded-md px-3", isMe && "bg-ink-2/70")} title="Tú">
                  {row}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {demo && (
        <p className="mt-2.5 flex items-start gap-2 px-3 text-[11.5px] leading-snug text-ink-muted">
          <span className="mt-px shrink-0 rounded-xs bg-tag px-1 py-px text-[10px] font-semibold text-ink">Demo</span>
          Toca a alguien del equipo para ver la plataforma como esa persona.
        </p>
      )}
    </section>
  );
}
