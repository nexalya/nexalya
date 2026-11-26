import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getLatestPlanBatch, listClients, listContentItems, listPlanItems } from "@/lib/db-turso";
import { checkAiBudget } from "@/lib/ai-budget";
import PageHeader from "@/components/hub/PageHeader";
import PlanLauncher from "@/components/hub/PlanLauncher";

export const dynamic = "force-dynamic";

const DAY = 86400000;
const fmt = (iso: string) =>
  new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" }).format(new Date(iso)).replace(".", "");

// "Plan de contenido IA": crear un plan para cualquier marca y ver de un
// vistazo en qué punto está el de cada una.
export default async function PlanHubPage({ searchParams }: { searchParams: Promise<{ marca?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const [clients, items, budget] = await Promise.all([listClients(user.id), listContentItems({ userId: user.id }), checkAiBudget(user.workspaceId)]);
  const now = Date.now();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());

  const rows = await Promise.all(
    clients.map(async (c) => {
      const [batch, planItems] = await Promise.all([getLatestPlanBatch(c.id), listPlanItems(c.id)]);
      const mine = items.filter((i) => i.clientId === c.id);
      const lastScheduled = mine.map((i) => i.scheduledAt).sort().at(-1);
      const next = lastScheduled && new Date(lastScheduled).getTime() > now ? new Date(new Date(lastScheduled).getTime() + DAY) : null;
      const suggestedStart = next ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(next) : today;
      const upcoming = mine.filter((i) => new Date(i.scheduledAt).getTime() >= now).length;
      const period = c.planPeriodDays || 30;
      const daysSince = c.lastPlanGeneratedAt ? Math.floor((now - new Date(c.lastPlanGeneratedAt).getTime()) / DAY) : null;
      const status = daysSince === null ? "none" : daysSince >= period ? "due" : "ok";
      return { c, batch, planItems: planItems.length, upcoming, lastScheduled, suggestedStart, daysSince, status };
    })
  );

  const STATUS = {
    ok: { label: "Al día", cls: "bg-emerald-50 text-emerald-800", dot: "bg-emerald-500" },
    due: { label: "Toca renovar", cls: "bg-amber-50 text-amber-800", dot: "bg-amber-500" },
    none: { label: "Sin plan", cls: "bg-canvas text-ink-2", dot: "bg-ink-3/50" },
  } as const;

  return (
    <div className="space-y-5">
      <PageHeader title="Plan de contenido IA" subtitle="Elige la marca, cuánto tiempo quieres planificar y desde cuándo. Cada pieza llega con su texto, su guion y las stories del día." />
      {clients.length === 0 ? (
        <div className="card p-6 text-sm text-ink-2">
          Primero añade una marca en{" "}
          <Link href="/clients" className="font-medium text-brand-600 underline underline-offset-2">
            Clientes
          </Link>
          .
        </div>
      ) : (
        <PlanLauncher
          key={sp.marca ?? "all"}
          brands={rows.map((r) => ({ id: r.c.id, name: r.c.name, suggestedStart: r.suggestedStart }))}
          initialBrand={sp.marca}
          aiBlocked={budget.ok ? null : budget.error}
        />
      )}

      {rows.length > 0 && (
        <section className="space-y-3" aria-label="Estado de cada marca">
          <h2 className="text-[15px] font-semibold text-ink">Planes por marca</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((r) => {
              const st = STATUS[r.status as keyof typeof STATUS];
              return (
                <article key={r.c.id} className="card flex min-w-0 flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {r.c.igProfilePictureUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.c.igProfilePictureUrl} alt="" className="h-9 w-9 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-canvas text-sm font-medium text-ink-2">{r.c.name.charAt(0)}</span>
                      )}
                      <div className="min-w-0">
                        <h3 className="truncate font-medium text-ink">{r.c.name}</h3>
                        <p className="truncate text-xs text-ink-3">{r.c.sector || "Sector sin definir"}</p>
                      </div>
                    </div>
                    <span className={`inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${st.cls}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} aria-hidden />
                      {st.label}
                    </span>
                  </div>
                  <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                    {[
                      ["Último plan", r.daysSince === null ? "—" : r.daysSince === 0 ? "Hoy" : `hace ${r.daysSince} d`],
                      ["Por publicar", String(r.upcoming)],
                      ["Programado hasta", r.lastScheduled ? fmt(r.lastScheduled) : "—"],
                    ].map(([l, v]) => (
                      <div key={l} className="rounded-xl bg-canvas/60 px-2 py-2.5">
                        <dd className="text-[15px] font-semibold text-ink tabular-nums">{v}</dd>
                        <dt className="mt-0.5 text-[11px] leading-tight text-ink-3">{l}</dt>
                      </div>
                    ))}
                  </dl>
                  {r.batch?.trendsSummary && <p className="mt-4 line-clamp-3 text-xs leading-relaxed text-ink-2">{r.batch.trendsSummary}</p>}
                  <div className="mt-auto flex flex-wrap gap-2 pt-4">
                    <Link href={`/clients/${r.c.id}/plan`} className="btn-secondary text-xs">
                      Ver plan
                    </Link>
                    <Link href={`/plan?marca=${r.c.id}`} scroll className="btn-secondary text-xs">
                      Crear otro
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
