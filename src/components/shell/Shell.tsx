"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { BarChart3, Headset, History, LogOut, Menu, SlidersHorizontal, UsersRound, X, type LucideIcon } from "lucide-react";
import { Avatar, cn } from "@/components/ui";
import { firstName } from "@/lib/format";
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
      <rect width="32" height="32" rx="9" fill="#2f3848" />
      <rect x="8" y="17" width="3.5" height="7" rx="1.75" fill="#8d97aa" />
      <rect x="14.25" y="12.5" width="3.5" height="11.5" rx="1.75" fill="#c9cfda" />
      <rect x="20.5" y="8" width="3.5" height="16" rx="1.75" fill="#12b76a" />
    </svg>
  );
}

export function Shell({
  me,
  demo,
  demoAgents,
  children,
}: {
  me: Me;
  demo: boolean;
  demoAgents: { id: string; name: string; role: string }[];
  children: ReactNode;
}) {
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
              {active && <span className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-r-full bg-go-bright" aria-hidden />}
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
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-ink px-3 pt-5 pb-4 lg:flex">
        <Link href="/agente" className="mb-7 flex items-center gap-2.5 px-2">
          <Logo />
          <span className="leading-tight">
            <span className="block text-[14.5px] font-semibold whitespace-nowrap text-white">Central de llamadas</span>
            <span className="block text-[12px] text-ink-muted">Llamadas de Google Ads</span>
          </span>
        </Link>
        {nav}
        <div className="mt-auto">
          {demo && <DemoSwitcher me={me} agents={demoAgents} />}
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
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-ink px-3 pt-4 pb-4 animate-slide-in">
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
            <div className="mt-auto">
              {demo && <DemoSwitcher me={me} agents={demoAgents} />}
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
      <Avatar name={me.name} size={34} tone="dark" />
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

/** Solo en demostración: entrar como otro comercial para ver su consola. */
function DemoSwitcher({ me, agents }: { me: Me; agents: { id: string; name: string; role: string }[] }) {
  const [busy, setBusy] = useState(false);
  async function switchTo(agentId: string) {
    setBusy(true);
    await fetch("/api/demo/as", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agentId }) });
    window.location.reload();
  }
  return (
    <div className="mb-3 rounded-md border border-dashed border-ink-3 p-3">
      <p className="flex items-center gap-2 text-[12.5px] font-medium text-white">
        <span className="rounded-xs bg-tag px-1.5 py-px text-[11px] font-semibold text-ink">Demo</span>
        Datos de ejemplo
      </p>
      <label className="mt-2.5 block text-[12px] text-ink-muted">
        Ver la plataforma como
        <select
          value={me.id}
          disabled={busy}
          onChange={(e) => switchTo(e.target.value)}
          className="mt-1 h-9 w-full appearance-none rounded-sm border border-ink-3 bg-ink-2 px-2.5 text-[13px] text-white focus:border-busy focus:outline-none"
        >
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {firstName(a.name)} {a.role === "admin" ? "(admin)" : ""}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
