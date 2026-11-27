import type { ReactNode } from "react";
import { cn } from "@/components/ui";

/** Encabezado fijo de cada pantalla: título, una línea que dice para qué sirve y sus controles. */
export function PageHeader({ title, description, children, className }: { title: string; description?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <header className={cn("sticky top-14 z-20 border-b border-line bg-surface/90 backdrop-blur lg:top-0", className)}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3.5 lg:px-8">
        <div className="min-w-0">
          <h1 className="text-[19px] font-semibold tracking-[-0.01em] wide">{title}</h1>
          {description && <p className="text-[12.5px] text-muted">{description}</p>}
        </div>
        {children && <div className="ml-auto flex flex-wrap items-center gap-2.5">{children}</div>}
      </div>
    </header>
  );
}
