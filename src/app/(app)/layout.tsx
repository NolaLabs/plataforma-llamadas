import { redirect } from "next/navigation";
import { Shell } from "@/components/shell/Shell";
import { currentAgent } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { teamRoster } from "@/lib/team-server";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await currentAgent();
  if (!me) redirect("/login?sin-perfil=1");
  const team = await teamRoster();
  return (
    <Shell me={{ id: me.id, name: me.name, role: me.role }} demo={isDemo()} team={team}>
      {children}
    </Shell>
  );
}
