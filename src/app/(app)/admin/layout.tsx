import { redirect } from "next/navigation";
import { currentAgent } from "@/lib/supabase";

// Las pantallas de administración son solo para el rol admin; un comercial vuelve a su consola.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await currentAgent();
  if (!me || me.role !== "admin") redirect("/agente");
  return children;
}
