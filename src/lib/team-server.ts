import { db } from "./supabase";
import { isDemo } from "./demo/mode";
import { demoAgents } from "./demo/store";
import { presenceOf } from "./labels";
import type { TeamMember } from "./team";

/**
 * El equipo con su color y su estado en este momento.
 * El color sale del orden de creación contando también a los inactivos, para que desactivar a
 * alguien no le cambie el color a los demás.
 */
export async function teamRoster(): Promise<TeamMember[]> {
  const now = Date.now();
  if (isDemo()) {
    return demoAgents().map((a, i) => ({ id: a.id, name: a.name, role: a.role, color: i, presence: presenceOf(a, now) }));
  }
  const { data } = await db().from("agents").select("id,name,role,status,in_call,last_seen_at,active").order("created_at");
  const { data: settings } = await db().from("settings").select("presence_ttl_s").eq("id", 1).maybeSingle();
  const ttl = ((settings?.presence_ttl_s as number | undefined) ?? 60) * 1000;
  return (data ?? [])
    .map((a, i) => ({ ...a, color: i }))
    .filter((a) => a.active)
    .map((a) => ({ id: a.id, name: a.name, role: a.role, color: a.color, presence: presenceOf(a, now, ttl) }));
}
