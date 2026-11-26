import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getMonthlyAiSpend, getWorkspace, listClients } from "@/lib/db-turso";
import { reportLinksEnabled } from "@/lib/report-link";
import PageHeader from "@/components/hub/PageHeader";
import { IconCheck, IconGauge, IconInstagram, IconSpark } from "@/components/ui/icons";

export const dynamic = "force-dynamic";

// Integración: qué está conectado (Instagram de cada marca), cuánto se ha
// usado la IA este mes y si los informes compartibles están activos.

function ago(iso: string | null) {
  if (!iso) return "nunca";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `hace ${h} h` : `hace ${Math.round(h / 24)} d`;
}

export default async function IntegrationsPage() {
  const user = await requireUser();
  const [clients, workspace] = await Promise.all([listClients(user.id, { includeHidden: true }), getWorkspace(user.workspaceId)]);
  const spent = workspace ? await getMonthlyAiSpend(workspace.id) : 0;
  const budget = workspace?.aiMonthlyBudgetUsd ?? null;
  const used = budget ? Math.min(100, Math.round((spent / budget) * 100)) : null;

  return (
    <div className="space-y-5">
      <PageHeader title="Integración" subtitle="Lo que Nexalya tiene conectado para trabajar solo: el Instagram de cada marca y la IA que crea los planes." />

      <section className="card overflow-hidden" aria-label="Instagram">
        <div className="flex items-center gap-2.5 px-5 pt-5 pb-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-canvas text-ink">
            <IconInstagram size={18} />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Instagram</h2>
            <p className="text-xs text-ink-3">Métricas cada hora, publicación de lo que apruebas e informes. Necesita una cuenta profesional.</p>
          </div>
        </div>
        {clients.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-ink-2">Añade una marca en Clientes para conectar su Instagram.</p>
        ) : (
          <ul>
            {clients.map((c) => {
              const connected = !!c.accessToken && !!c.igUserId;
              const state = !connected
                ? { label: "Sin conectar", cls: "bg-canvas text-ink-2", dot: "bg-ink-3/50" }
                : c.lastSyncError
                ? { label: "Con errores", cls: "bg-red-50 text-red-800", dot: "bg-red-500" }
                : { label: "Conectado", cls: "bg-emerald-50 text-emerald-800", dot: "bg-emerald-500" };
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-3 border-t border-canvas-line/60 px-5 py-3.5">
                  <span className="flex min-w-0 flex-1 basis-56 items-center gap-2.5">
                    {c.igProfilePictureUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.igProfilePictureUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-canvas text-xs font-medium text-ink-2">{c.name.charAt(0)}</span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">{c.name}</span>
                      <span className="block truncate text-xs text-ink-3">{c.igHandle || "Sin @ de Instagram"}</span>
                    </span>
                  </span>
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${state.cls}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${state.dot}`} aria-hidden />
                    {state.label}
                  </span>
                  <span className="w-36 text-xs text-ink-3">{connected ? `Sincronizado ${ago(c.lastSyncAt)}` : "—"}</span>
                  <Link href={`/clients/${c.id}`} className="btn-secondary px-3.5 py-1.5 text-xs">
                    {connected ? "Gestionar" : "Conectar"}
                  </Link>
                  {connected && c.lastSyncError && <p className="w-full pl-[2.6rem] text-xs text-red-700">{c.lastSyncError}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card p-5" aria-label="IA">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-accent-300">
              <IconSpark size={17} />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-ink">IA para planes y análisis</h2>
              <p className="text-xs text-ink-3">Crea los planes de contenido y analiza marcas. Activa.</p>
            </div>
          </div>
          <div className="mt-5">
            <div className="flex items-baseline justify-between text-sm">
              <span className="inline-flex items-center gap-1.5 text-ink-2">
                <IconGauge size={15} /> Uso de este mes
              </span>
              <span className="font-semibold text-ink tabular-nums">{used === null ? "Sin límite" : `${used} %`}</span>
            </div>
            {used !== null && (
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-canvas" role="meter" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100} aria-label="Uso de IA del mes">
                <div className={`h-full rounded-full ${used >= 100 ? "bg-red-500" : used >= 80 ? "bg-amber-500" : "bg-brand-600"}`} style={{ width: `${used}%` }} />
              </div>
            )}
            <p className="mt-2 text-xs text-ink-3">El uso se renueva el día 1 de cada mes.</p>
          </div>
        </section>

        <section className="card p-5" aria-label="Informes">
          <h2 className="text-[15px] font-semibold text-ink">Informes para clientes</h2>
          <p className="mt-0.5 text-xs text-ink-3">Enlaces con el informe mensual de cada marca, listos para enviar o guardar en PDF.</p>
          <p className={`mt-5 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${reportLinksEnabled() ? "bg-emerald-50 text-emerald-800" : "bg-canvas text-ink-2"}`}>
            {reportLinksEnabled() ? <IconCheck size={14} /> : null}
            {reportLinksEnabled() ? "Activos" : "No configurados"}
          </p>
          <p className="mt-3 text-xs text-ink-3">Se crean desde el Dashboard o desde las Métricas de cada marca.</p>
        </section>
      </div>

      <p className="text-xs text-ink-3">
        ¿Necesitas conectar otra cosa?{" "}
        <a href="mailto:infosemdesign@gmail.com" className="font-medium text-brand-600 underline underline-offset-2">
          Escríbenos
        </a>
        .
      </p>
    </div>
  );
}
