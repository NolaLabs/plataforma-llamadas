"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PhoneIncoming } from "lucide-react";
import { supabaseBrowser } from "@/lib/client/supabase-browser";
import { Button, Field, Input, PriceTag, Spinner } from "@/components/ui";
import { Logo } from "@/components/shell/Shell";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // El usuario existe en Supabase pero no tiene ficha de comercial (ver supabase/seed-ejemplo.sql).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("sin-perfil")) {
      setError("Tu usuario no está registrado como comercial. Pídele al administrador que te agregue.");
    }
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) return setError("El correo o la contraseña no coinciden. Si no la recuerdas, pídele al administrador que la cambie.");
    router.replace("/agente");
    router.refresh();
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-ink px-14 py-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <Logo className="size-9" />
          <span className="text-[16px] font-semibold">Central de llamadas</span>
        </div>

        <div className="max-w-[520px]">
          <h1 className="text-[44px] leading-[1.05] font-semibold tracking-[-0.025em] text-balance wide">Cada cliente vuelve con quien lo atendió.</h1>
          <p className="mt-5 max-w-[46ch] text-[15.5px] leading-relaxed text-ink-soft">
            Las llamadas de Google Ads suenan en los computadores del equipo, se reparten parejo y queda el registro de quién atendió y qué precio se dio.
          </p>

          {/* Así se ve una llamada entrante */}
          <div className="mt-12 rounded-xl bg-ink-2 shadow-float ring-1 ring-white/[0.06]" aria-hidden>
            <div className="flex items-center gap-3 border-b border-white/[0.06] px-5 py-3.5">
              <span className="grid size-8 place-items-center rounded-full bg-go-bright text-ink animate-ring">
                <PhoneIncoming className="size-4" />
              </span>
              <span className="text-[14px] font-semibold">Llamada entrante</span>
              <span className="rounded-full bg-busy px-2.5 py-0.5 text-[12px] font-medium">Cliente tuyo</span>
            </div>
            <div className="flex flex-wrap items-end justify-between gap-4 px-5 py-5">
              <div>
                <p className="text-[24px] leading-tight font-semibold">Juan Carlos Restrepo</p>
                <p className="mt-1 text-[16px] text-ink-soft figure">312 456 7890</p>
              </div>
              <div className="text-right">
                <p className="text-[12px] text-ink-muted">Laura le cotizó hace 3 días</p>
                <p className="mb-1.5 text-[13.5px]">Kit de embrague, Mazda 3 2018</p>
                <PriceTag value={640000} size="lg" />
              </div>
            </div>
          </div>
        </div>

        <p className="text-[12.5px] text-ink-muted">Si tienes problemas para entrar, escríbele al administrador de la central.</p>
      </section>

      <section className="flex items-center justify-center px-6 py-12">
        <form onSubmit={onSubmit} className="w-full max-w-[380px]">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <Logo className="size-9" />
            <span className="text-[16px] font-semibold">Central de llamadas</span>
          </div>
          <h2 className="text-[28px] font-semibold tracking-[-0.02em] wide">Entrar</h2>
          <p className="mt-1.5 text-[14px] text-muted">Con el correo y la contraseña que te dio el administrador.</p>

          <div className="mt-8 space-y-5">
            <Field label="Correo">
              <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" autoFocus />
            </Field>
            <Field label="Contraseña">
              <Input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" />
            </Field>
          </div>

          {error && <p className="mt-5 rounded-md bg-stop-soft px-3.5 py-2.5 text-[13.5px] text-stop-ink">{error}</p>}

          <Button type="submit" variant="primary" size="lg" disabled={loading} className="mt-7 w-full" icon={loading ? <Spinner /> : undefined}>
            {loading ? "Entrando…" : "Entrar"}
          </Button>
          <p className="mt-6 text-center text-[12.5px] text-muted">Usa Chrome y deja la diadema conectada antes de entrar.</p>
        </form>
      </section>
    </main>
  );
}
