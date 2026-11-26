"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";

export default function ClientTabs({
  clientId,
  active,
}: {
  clientId: string;
  active: "calendar" | "planner" | "plan" | "production" | "stories" | "metrics";
}) {
  const tabs = [
    { key: "calendar", label: "Calendario", href: `/clients/${clientId}` },
    { key: "planner", label: "Planificador", href: `/clients/${clientId}/planner` },
    { key: "plan", label: "Plan de contenido IA", href: `/clients/${clientId}/plan` },
    { key: "production", label: "Guion y rodaje", href: `/clients/${clientId}/production` },
    { key: "stories", label: "Historias", href: `/clients/${clientId}/stories` },
    { key: "metrics", label: "Métricas", href: `/clients/${clientId}/metrics` },
  ] as const;

  // Cápsula: pista gris con la pestaña activa en blanco. En pantallas
  // estrechas se desplaza en horizontal en vez de partirse en dos filas.
  // En móvil la pestaña activa puede quedar fuera de la vista (p. ej.
  // Métricas, la última): se desplaza la pista para que se vea.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !el || nav.scrollWidth <= nav.clientWidth) return;
    const a = el.getBoundingClientRect(), b = nav.getBoundingClientRect();
    nav.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
  }, [active]);

  return (
    <nav ref={navRef} aria-label="Secciones del cliente" className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      <div className="seg bg-canvas-deep/70">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            aria-current={active === t.key ? "page" : undefined}
            className={`seg-item ${active === t.key ? "seg-item-active" : ""}`}
          >
            {t.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
