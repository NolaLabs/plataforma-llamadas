/**
 * Piezas básicas de la interfaz. Sin librería de componentes: Tailwind y los tokens de globals.css.
 */
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { initials, moneyBare } from "@/lib/format";
import type { Tone } from "@/lib/labels";

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/* ── Botones ─────────────────────────────────────────────────────────────── */

type ButtonVariant = "primary" | "go" | "stop" | "hold" | "secondary" | "ghost" | "danger-ghost" | "on-dark";
type ButtonSize = "sm" | "md" | "lg" | "xl";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-ink text-white hover:bg-ink-2 disabled:bg-ink/40",
  go: "bg-go text-white hover:bg-[#086d3c] disabled:bg-go/40",
  stop: "bg-stop text-white hover:bg-[#c02522] disabled:bg-stop/40",
  hold: "bg-hold-soft text-hold-ink hover:bg-[#fbe6c0] disabled:opacity-50",
  secondary: "bg-surface text-ink border border-line-strong hover:border-ink/40 hover:bg-sunken disabled:opacity-50",
  ghost: "text-muted hover:text-ink hover:bg-ink/[0.05] disabled:opacity-40",
  "danger-ghost": "text-stop-ink hover:bg-stop-soft disabled:opacity-40",
  "on-dark": "bg-white/10 text-white hover:bg-white/[0.16] disabled:opacity-40",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-sm",
  md: "h-10 px-4 text-[14px] gap-2 rounded-md",
  lg: "h-12 px-5 text-[15px] gap-2 rounded-md",
  xl: "h-14 px-7 text-[16px] gap-2.5 rounded-lg",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon, className, children, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
});

export function IconButton({
  label,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn("grid size-8 shrink-0 place-items-center rounded-sm text-muted transition-colors hover:bg-ink/[0.06] hover:text-ink", className)}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ── Estados ─────────────────────────────────────────────────────────────── */

const TONE_CHIP: Record<Tone, string> = {
  go: "bg-go-soft text-go-ink",
  busy: "bg-busy-soft text-busy-ink",
  hold: "bg-hold-soft text-hold-ink",
  stop: "bg-stop-soft text-stop-ink",
  neutral: "bg-ink/[0.06] text-muted",
  tag: "bg-tag text-ink",
};

const TONE_DOT: Record<Tone, string> = {
  go: "bg-go-bright",
  busy: "bg-busy",
  hold: "bg-hold",
  stop: "bg-stop",
  neutral: "bg-faint",
  tag: "bg-tag",
};

/** Versión sólida, para usar sobre fondo oscuro (la tarjeta de llamada). */
const TONE_SOLID: Record<Tone, string> = {
  go: "bg-go text-white",
  busy: "bg-busy text-white",
  hold: "bg-hold text-white",
  stop: "bg-stop text-white",
  neutral: "bg-white/[0.12] text-white",
  tag: "bg-tag text-ink",
};

export function Chip({ tone = "neutral", solid, dot, icon, children, className }: { tone?: Tone; solid?: boolean; dot?: boolean; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium whitespace-nowrap", (solid ? TONE_SOLID : TONE_CHIP)[tone], className)}>
      {dot && <span className={cn("size-1.5 rounded-full", TONE_DOT[tone])} aria-hidden />}
      {icon}
      {children}
    </span>
  );
}

export function Dot({ tone, pulse, className }: { tone: Tone; pulse?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-2.5 shrink-0", className)} aria-hidden>
      {pulse && <span className={cn("absolute inset-0 rounded-full opacity-60 animate-breathe", TONE_DOT[tone])} />}
      <span className={cn("relative size-2.5 rounded-full ring-2 ring-surface", TONE_DOT[tone])} />
    </span>
  );
}

/**
 * La etiqueta amarilla de mostrador: el precio que se le dio al cliente.
 * Es lo único amarillo de la plataforma, para que el precio salte a la vista.
 */
export function PriceTag({ value, size = "md", className }: { value: number; size?: "sm" | "md" | "lg"; className?: string }) {
  const sizes = {
    sm: "h-6 pl-2 pr-2 text-[12.5px] gap-0.5",
    md: "h-7 pl-2.5 pr-2.5 text-[14px] gap-0.5",
    lg: "h-10 pl-3.5 pr-4 text-[20px] gap-1",
  } as const;
  return (
    <span
      className={cn(
        "relative inline-flex items-center rounded-[5px] bg-tag font-semibold text-ink figure",
        "before:mr-1.5 before:size-1.5 before:rounded-full before:bg-ink/70 before:content-['']",
        sizes[size],
        className,
      )}
    >
      <span className="text-ink/70">$</span>
      {moneyBare(value)}
    </span>
  );
}

/* ── Personas ────────────────────────────────────────────────────────────── */

export function Avatar({
  name,
  size = 32,
  tone = "neutral",
  className,
}: {
  name: string | null | undefined;
  size?: number;
  tone?: "neutral" | "dark" | "busy" | "go";
  className?: string;
}) {
  const tones = {
    neutral: "bg-ink/[0.07] text-ink",
    dark: "bg-ink-3 text-white",
    busy: "bg-busy-soft text-busy-ink",
    go: "bg-go-soft text-go-ink",
  };
  return (
    <span
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.36)) }}
      className={cn("grid shrink-0 place-items-center rounded-full font-semibold wide", tones[tone], className)}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

/* ── Contenedores ────────────────────────────────────────────────────────── */

export function Panel({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
  as: As = "section",
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  as?: "section" | "div" | "aside";
}) {
  return (
    <As className={cn("rounded-lg border border-line bg-surface shadow-lift", className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-3 px-5 pt-4">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold tracking-[-0.005em]">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={cn("px-5 pb-5", title || action ? "pt-3" : "pt-5", bodyClassName)}>{children}</div>
    </As>
  );
}

export function Empty({ icon, title, children, className }: { icon?: ReactNode; title: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-10 text-center", className)}>
      {icon && <div className="mb-3 grid size-11 place-items-center rounded-full bg-ink/[0.05] text-faint">{icon}</div>}
      <p className="text-[14px] font-medium">{title}</p>
      {children && <div className="mt-1 max-w-[42ch] text-[13px] text-muted">{children}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-sm bg-ink/[0.06]", className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-4 animate-spin", className)} aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/* ── Formularios ─────────────────────────────────────────────────────────── */

const FIELD = "w-full rounded-md border border-line-strong bg-surface px-3 text-[14px] text-ink placeholder:text-faint transition-colors hover:border-ink/30 focus:border-busy focus:outline-none focus:ring-3 focus:ring-busy/15 disabled:bg-sunken disabled:text-muted";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(FIELD, "h-10", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(FIELD, "min-h-20 py-2.5 leading-relaxed", className)} {...rest} />;
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={cn("relative inline-flex", className)}>
      <select className={cn(FIELD, "h-10 appearance-none pr-9")} {...rest}>
        {children}
      </select>
      <svg viewBox="0 0 16 16" className="pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2 text-muted" aria-hidden>
        <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-[13px] font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12.5px] text-muted">{hint}</span>}
    </label>
  );
}

/** Selector de opciones excluyentes en una sola fila (Disponible / En pausa, Hoy / 7 días…). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; activeClass?: string }[];
  size?: "sm" | "md";
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex rounded-md bg-ink/[0.06] p-1", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex items-center gap-2 rounded-sm font-medium whitespace-nowrap transition-all",
              size === "sm" ? "h-7 px-2.5 text-[12.5px]" : "h-8 px-3.5 text-[13.5px]",
              active ? cn("bg-surface text-ink shadow-lift", o.activeClass) : "text-muted hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-xs border border-line-strong bg-surface px-1.5 py-px text-[11px] font-medium text-muted">{children}</kbd>;
}
