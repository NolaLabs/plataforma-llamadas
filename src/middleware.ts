import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Refresca la sesión de Supabase y protege las pantallas de la plataforma.
export async function middleware(req: NextRequest) {
  // Modo demostración (solo local, nunca en producción de Vercel): no hay login.
  if (process.env.DEMO_MODE === "true" && process.env.VERCEL_ENV !== "production") {
    if (req.nextUrl.pathname === "/login") return NextResponse.redirect(new URL("/agente", req.url));
    return NextResponse.next();
  }
  if (req.nextUrl.pathname === "/login") return NextResponse.next();

  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await sb.auth.getUser();
  if (!data.user) {
    const login = req.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    return NextResponse.redirect(login);
  }
  return res;
}

export const config = { matcher: ["/agente/:path*", "/admin/:path*", "/clientes/:path*", "/login"] };
