/** Formatos de la interfaz, siempre en hora de Bogotá y pesos colombianos. */

export const TZ = "America/Bogota";

export function money(n: number | null | undefined): string {
  if (n == null) return "";
  return n.toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
}

/** "185.000" para mostrar dentro de la etiqueta de precio (el $ va aparte). */
export function moneyBare(n: number): string {
  return n.toLocaleString("es-CO", { maximumFractionDigits: 0 });
}

export function clock(iso: string | Date): string {
  return new Date(iso).toLocaleTimeString("es-CO", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
}

/** Día local (YYYY-MM-DD) en Bogotá. */
export function dayKey(d: Date | string = new Date()): string {
  return new Date(d).toLocaleDateString("en-CA", { timeZone: TZ });
}

/** Límites UTC de un día local de Bogotá (UTC-5, sin horario de verano). */
export function dayRange(day: string): { from: string; to: string } {
  return {
    from: new Date(`${day}T00:00:00-05:00`).toISOString(),
    to: new Date(`${day}T23:59:59.999-05:00`).toISOString(),
  };
}

export function shiftDay(day: string, delta: number): string {
  const d = new Date(`${day}T12:00:00-05:00`);
  d.setUTCDate(d.getUTCDate() + delta);
  return dayKey(d);
}

export function dayLabel(day: string): string {
  const today = dayKey();
  if (day === today) return "Hoy";
  if (day === shiftDay(today, -1)) return "Ayer";
  const d = new Date(`${day}T12:00:00-05:00`);
  const s = d.toLocaleDateString("es-CO", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "hace 3 min", "hoy 10:42 a. m.", "ayer", "12 nov". */
export function when(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  const diff = Math.round((now - t) / 1000);
  if (diff < 45) return "ahora";
  if (diff < 3600) return `hace ${Math.round(diff / 60)} min`;
  const day = dayKey(iso);
  const today = dayKey(new Date(now));
  if (day === today) return `hoy, ${clock(iso)}`;
  if (day === shiftDay(today, -1)) return `ayer, ${clock(iso)}`;
  const days = Math.round((now - t) / 86_400_000);
  if (days < 7) return `hace ${days} días`;
  return new Date(iso).toLocaleDateString("es-CO", { timeZone: TZ, day: "numeric", month: "short" }).replace(" de ", " ");
}

export function fullDate(iso: string): string {
  return new Date(iso).toLocaleString("es-CO", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** 125 → "2:05" */
export function duration(seconds: number | null | undefined): string {
  if (!seconds) return "";
  const m = Math.floor(seconds / 60);
  const s = String(seconds % 60).padStart(2, "0");
  if (m >= 60) return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${s}`;
  return `${m}:${s}`;
}

/** Minutos redondeados para totales ("1 h 12 min"). */
export function minutes(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function initials(name: string | null | undefined, fallback = "?"): string {
  if (!name) return fallback;
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || fallback;
}

export function firstName(name: string | null | undefined): string {
  return name?.trim().split(/\s+/)[0] ?? "";
}

export function percent(part: number, total: number): string {
  if (!total) return "0 %";
  return `${Math.round((part / total) * 100)} %`;
}
