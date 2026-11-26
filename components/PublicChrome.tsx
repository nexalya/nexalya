"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Cabecera y pie de las páginas públicas (login, registro, privacidad,
// conectar, informe). La landing ("/") lleva su propia navegación oscura,
// así que aquí se omiten.
export default function PublicChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/") return <>{children}</>;
  return (
    <div className="min-h-screen flex flex-col">
      <header className="print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Link href="/" className="tap flex flex-shrink-0 items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/nexalya-logo.png" alt="Nexalya" className="h-6 w-auto sm:h-7" />
          </Link>
          <nav className="flex items-center gap-2 text-sm font-medium">
            <a href="mailto:infosemdesign@gmail.com" className="tap inline-flex items-center rounded-full px-3 py-2 text-ink-2 hover:text-ink">
              Contacto
            </a>
            <Link href="/login" className="btn-primary">
              Iniciar sesión
            </Link>
          </nav>
        </div>
      </header>
      <main className="flex-1">
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">{children}</div>
      </main>
      <footer className="py-6 text-center text-xs text-ink-3 print:hidden">
        © {new Date().getFullYear()} Nexalya · Powered by Fiero ·{" "}
        <Link href="/privacidad" className="tap inline-flex items-center px-2 hover:text-ink-2">
          Privacidad
        </Link>
      </footer>
    </div>
  );
}
