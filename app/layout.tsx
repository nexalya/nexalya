import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { Geist, Urbanist } from "next/font/google";
import { listUsers, listClients, getWorkspace } from "@/lib/db-turso";
import AppSidebar from "@/components/AppSidebar";
import PublicChrome from "@/components/PublicChrome";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const urbanist = Urbanist({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-urbanist", display: "swap" });

export const metadata: Metadata = {
  title: "Nexalya",
  description: "Tu plan de contenido para Instagram, hecho con lo que de verdad funciona en tu cuenta.",
  openGraph: {
    title: "Nexalya",
    description: "Tu plan de contenido para Instagram, hecho con lo que de verdad funciona en tu cuenta.",
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  const fonts = `${geist.variable} ${urbanist.variable}`;

  if (user) {
    // Sesión iniciada: menú lateral con etiquetas sobre el lienzo gris
    // (barra superior + menú a pantalla completa en móvil). Usuarios y
    // marcas se cargan aquí para que el menú los liste sin otra petición.
    const [navUsers, navClients, workspace] = await Promise.all([
      listUsers(user.workspaceId),
      listClients(user.id),
      getWorkspace(user.workspaceId),
    ]);
    return (
      <html lang="es" className={fonts}>
        <body>
          <AppSidebar
            userName={user.name}
            workspaceName={workspace?.name ?? ""}
            currentUserId={user.id}
            users={navUsers.map((u) => ({ id: u.id, name: u.name }))}
            clients={navClients.map((c) => ({ id: c.id, name: c.name }))}
          />
          <div className="flex min-h-screen min-w-0 flex-col lg:pl-64">
            <main className="flex-1">
              <div className="mx-auto max-w-[1320px] px-4 py-5 sm:px-6 lg:px-8 lg:py-7">{children}</div>
            </main>
            <footer className="px-8 py-6 text-center text-xs text-ink-3 print:hidden">
              © {new Date().getFullYear()} Nexalya · Powered by Fiero ·{" "}
              <Link href="/privacidad" className="tap inline-flex items-center hover:text-ink-2">
                Privacidad
              </Link>
            </footer>
          </div>
        </body>
      </html>
    );
  }

  // Sin sesión: páginas públicas (la landing lleva su propia cabecera).
  return (
    <html lang="es" className={fonts}>
      <body>
        <PublicChrome>{children}</PublicChrome>
      </body>
    </html>
  );
}
