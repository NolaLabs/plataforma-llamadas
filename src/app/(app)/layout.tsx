import { redirect } from "next/navigation";
import { Shell } from "@/components/shell/Shell";
import { currentAgent } from "@/lib/supabase";
import { isDemo } from "@/lib/demo/mode";
import { demoAgents } from "@/lib/demo/store";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await currentAgent();
  if (!me) redirect("/login?sin-perfil=1");
  const demo = isDemo();
  return (
    <Shell
      me={{ id: me.id, name: me.name, role: me.role }}
      demo={demo}
      demoAgents={demo ? demoAgents().map((a) => ({ id: a.id, name: a.name, role: a.role })) : []}
    >
      {children}
    </Shell>
  );
}
