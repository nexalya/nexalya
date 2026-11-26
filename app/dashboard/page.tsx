import { redirect } from "next/navigation";
import { listClients } from "@/lib/db-turso";
import { requireUser } from "@/lib/auth";
import { buildDashboard } from "@/lib/dashboard";
import { reportLinksEnabled } from "@/lib/report-link";
import { KpiStrip, TodayTasks, WeekStrip, ClientsTable, Insights } from "@/components/dashboard/DashboardBlocks";
import TrendsPanel from "@/components/dashboard/TrendsPanel";
import InstagramCard from "@/components/dashboard/InstagramCard";

export const dynamic = "force-dynamic";

// Inicio: qué hacer hoy, cómo va el Instagram de cada marca, qué sale esta
// semana. Una cuenta con una sola marca ve sus cifras; una agencia o
// comunidad con varias, los totales y la tabla de marcas ordenada por las
// que piden atención. Todo sale de lib/dashboard.ts (no gasta IA).
export default async function DashboardPage() {
  const user = await requireUser();
  // Cuenta nueva sin ninguna marca todavía: al onboarding.
  if ((await listClients(user.id, { includeHidden: true })).length === 0) redirect("/bienvenida");

  const d = await buildDashboard(user);
  const reportsEnabled = reportLinksEnabled();
  const date = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Madrid" }).format(new Date());

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
        <div>
          <p className="text-sm text-ink-3 first-letter:uppercase">{date}</p>
          <h1 className="mt-0.5 text-[28px] font-semibold tracking-tight text-ink">Hola, {user.name.split(" ")[0]}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-ink-2 shadow-pill">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden />
            {d.counts.scheduled} programadas
          </span>
          {d.ai.budget !== null && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-ink-2 shadow-pill" title="Uso de IA de este mes (planes y análisis)">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" aria-hidden />
              IA {Math.min(100, Math.round((d.ai.spent / d.ai.budget) * 100))} % del mes
            </span>
          )}
        </div>
      </header>

      <KpiStrip clients={d.clients} published30d={d.counts.published30d} pendingApproval={d.counts.pendingApproval} />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          <TodayTasks tasks={d.tasks} />
          <TrendsPanel clients={d.clients.map((c) => ({ id: c.id, name: c.name, weeks: c.weeks, connected: c.connected }))} />
        </div>
        <div className="xl:sticky xl:top-6">
          <InstagramCard clients={d.clients} reportsEnabled={reportsEnabled} />
        </div>
      </div>

      <WeekStrip week={d.week} showClient={d.layout === "agency"} />
      {d.layout === "agency" && <ClientsTable clients={d.clients} reportsEnabled={reportsEnabled} />}
      <Insights clients={d.clients} />
    </div>
  );
}
