/** Normaliza un número a E.164 asumiendo Colombia (+57) cuando no trae indicativo. */
export function toE164(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith("client:")) return null; // llamada desde el navegador
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (trimmed.startsWith("+")) return `+${digits}`;
  if (digits.length === 10 && digits.startsWith("3")) return `+57${digits}`; // celular CO
  if (digits.length === 12 && digits.startsWith("57")) return `+${digits}`;
  if (digits.length === 10 && digits.startsWith("60")) return `+57${digits}`; // fijo CO (60X)
  return `+${digits}`;
}

/** +573121234567 → 312 123 4567 */
export function prettyPhone(e164: string | null | undefined): string {
  if (!e164) return "—";
  const m = e164.match(/^\+57(\d{3})(\d{3})(\d{4})$/);
  return m ? `${m[1]} ${m[2]} ${m[3]}` : e164;
}
