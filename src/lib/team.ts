/**
 * Cada comercial tiene su color. Se ve en su avatar, en sus barras del resumen y en la etiqueta
 * de dueño de cada cliente: la plataforma gira alrededor de quién es el dueño de cada cliente.
 *
 * Paleta validada con dataviz/scripts/validate_palette.js (modo claro y oscuro, pares contiguos):
 * siempre va acompañada del nombre o las iniciales, nunca sola.
 * Evita a propósito el verde, rojo y ámbar de los estados y el amarillo del precio.
 */
import type { Presence } from "./labels";

export interface TeamColor {
  /** relleno del avatar y de las barras */
  solid: string;
  /** fondo suave para etiquetas */
  soft: string;
  /** texto sobre el fondo suave */
  ink: string;
}

export const TEAM_COLORS: TeamColor[] = [
  { solid: "#6a4ce2", soft: "#efebfd", ink: "#4a30b5" }, // violeta
  { solid: "#f2622e", soft: "#feebe3", ink: "#ad3f14" }, // mandarina
  { solid: "#0e9f84", soft: "#e0f4ef", ink: "#08705d" }, // menta
  { solid: "#2f7ff0", soft: "#e5effd", ink: "#1c5cc0" }, // azul
  { solid: "#e0479e", soft: "#fce7f2", ink: "#a92a73" }, // fucsia
  { solid: "#9a7b0a", soft: "#f5efd9", ink: "#6e5806" }, // mostaza
  { solid: "#0b8fb3", soft: "#dff2f7", ink: "#086a85" }, // cian
  { solid: "#b23a6e", soft: "#f7e5ed", ink: "#862a52" }, // vino
];

export const NO_OWNER: TeamColor = { solid: "#8a93a3", soft: "#eceef1", ink: "#5b6577" };

export function teamColor(index: number | null | undefined): TeamColor {
  if (index == null || index < 0) return NO_OWNER;
  return TEAM_COLORS[index % TEAM_COLORS.length];
}

export interface TeamMember {
  id: string;
  name: string;
  role: "agent" | "admin";
  /** posición en la paleta: por orden de creación, así no cambia de un día a otro */
  color: number;
  presence: Presence;
}
