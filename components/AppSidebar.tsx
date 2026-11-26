"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import LogoutButton from "@/components/LogoutButton";
import {
  IconBrands,
  IconCalendar,
  IconChevron,
  IconClose,
  IconHelp,
  IconHome,
  IconInsight,
  IconMenu,
  IconPlug,
  IconSpark,
  IconTeam,
} from "@/components/ui/icons";

// Menú lateral del panel: con etiquetas, sobre el lienzo gris, y la sección
// activa como una píldora blanca. Las marcas cuelgan de "Clientes" como un
// árbol, para saltar a cualquiera sin abrir paneles flotantes. En móvil,
// barra superior y menú a pantalla completa.

type NavUser = { id: string; name: string };
type NavClient = { id: string; name: string };

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

function NavItem({
  href,
  active,
  icon,
  label,
  trailing,
  onClick,
}: {
  href?: string;
  active: boolean;
  icon: React.ReactNode;
  label: string;
  trailing?: React.ReactNode;
  onClick?: () => void;
}) {
  const cls = `tap group flex w-full items-center gap-3 rounded-full px-3.5 py-2.5 text-[14px] font-medium transition-[background-color,color,box-shadow] duration-150 ${
    active ? "bg-white text-ink shadow-pill" : "text-ink-2 hover:bg-white/60 hover:text-ink"
  }`;
  const inner = (
    <>
      <span className={active ? "text-brand-600" : "text-ink-3 group-hover:text-ink-2"}>{icon}</span>
      <span className="flex-1 text-left truncate">{label}</span>
      {trailing}
    </>
  );
  return href ? (
    <Link href={href} className={cls} aria-current={active ? "page" : undefined} onClick={onClick}>
      {inner}
    </Link>
  ) : (
    <button type="button" className={cls} onClick={onClick}>
      {inner}
    </button>
  );
}

function SidebarBody({
  userName,
  workspaceName,
  users,
  clients,
  pathname,
}: {
  userName: string;
  workspaceName: string;
  users: NavUser[];
  clients: NavClient[];
  pathname: string;
}) {
  const [brandsOpen, setBrandsOpen] = useState(pathname.startsWith("/clients/"));
  const activeClient = clients.find((c) => pathname.startsWith(`/clients/${c.id}`))?.id;

  return (
    <div className="flex h-full flex-col">
      <Link href="/dashboard" className="flex items-center gap-2.5 px-3.5 pt-6 pb-7">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/nexalya-logo.png" alt="Nexalya" className="h-7 w-auto" />
      </Link>

      <nav className="flex-1 space-y-1 overflow-y-auto px-1" aria-label="Principal">
        <p className="px-3.5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-3">Menú principal</p>
        <NavItem href="/dashboard" active={pathname === "/dashboard"} icon={<IconHome />} label="Dashboard" />
        <div className="relative">
          <NavItem href="/clients" active={pathname === "/clients"} icon={<IconBrands />} label="Clientes" />
          {clients.length > 0 && (
            <button
              type="button"
              onClick={() => setBrandsOpen((v) => !v)}
              aria-label={brandsOpen ? "Ocultar marcas" : "Mostrar marcas"}
              aria-expanded={brandsOpen}
              className="tap tap-w absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-ink-3 hover:bg-canvas hover:text-ink"
            >
              <IconChevron open={brandsOpen} size={15} />
            </button>
          )}
        </div>
        {brandsOpen && clients.length > 0 && (
          <div className="relative ml-[1.6rem] space-y-0.5 border-l border-canvas-line pb-1 pl-3 pt-0.5">
            {clients.map((c) => (
              <Link
                key={c.id}
                href={`/clients/${c.id}`}
                className={`tap flex items-center truncate rounded-full px-3 py-1.5 text-[13px] transition-colors ${
                  activeClient === c.id ? "bg-white text-ink shadow-pill" : "text-ink-2 hover:text-ink"
                }`}
              >
                {c.name}
              </Link>
            ))}
          </div>
        )}
        <NavItem href="/calendario" active={pathname.startsWith("/calendario")} icon={<IconCalendar />} label="Calendario" />
        <NavItem href="/plan" active={pathname.startsWith("/plan")} icon={<IconSpark />} label="Plan de contenido IA" />

        <p className="px-3.5 pb-1.5 pt-6 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-3">Soporte</p>
        <NavItem href="/insights" active={pathname.startsWith("/insights")} icon={<IconInsight />} label="Insights de marca" />
        <NavItem href="/integraciones" active={pathname.startsWith("/integraciones")} icon={<IconPlug />} label="Integración" />
        <NavItem href="/ayuda" active={pathname.startsWith("/ayuda")} icon={<IconHelp />} label="Help Center" />
      </nav>

      <div className="m-1 mb-4 flex items-center gap-3 rounded-2xl bg-white/70 p-3">
        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">
          {initials(userName)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-ink">{userName}</span>
          <span className="block truncate text-[11px] text-ink-3">{workspaceName}</span>
        </span>
        <Link
          href="/users"
          title="Equipo"
          aria-label={`Equipo${users.length > 1 ? ` (${users.length})` : ""}`}
          className={`tap tap-w rounded-full p-2 transition-colors hover:bg-canvas hover:text-ink ${
            pathname.startsWith("/users") ? "text-brand-600" : "text-ink-3"
          }`}
        >
          <IconTeam size={17} />
        </Link>
        <LogoutButton />
      </div>
    </div>
  );
}

export default function AppSidebar(props: {
  userName: string;
  workspaceName: string;
  currentUserId: string;
  users: NavUser[];
  clients: NavClient[];
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => setMobileOpen(false), [pathname]);

  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between bg-canvas/90 px-4 py-3 backdrop-blur lg:hidden print:hidden">
        <Link href="/dashboard" className="tap inline-flex items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/nexalya-logo.png" alt="Nexalya" className="h-6 w-auto" />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label={mobileOpen ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={mobileOpen}
          className="-mr-1 rounded-full p-3 text-ink-2 hover:bg-white"
        >
          {mobileOpen ? <IconClose size={22} /> : <IconMenu size={22} />}
        </button>
      </div>
      {mobileOpen && (
        <div className="fixed inset-0 top-[52px] z-30 bg-canvas px-3 pb-4 lg:hidden">
          <SidebarBody {...props} pathname={pathname} />
        </div>
      )}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 px-3 lg:block print:hidden">
        <SidebarBody {...props} pathname={pathname} />
      </aside>
    </>
  );
}
