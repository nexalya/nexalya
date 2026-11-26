import type { Metadata } from "next";
import { getClient, listFollowerSnapshots, listIgMedia } from "@/lib/db-turso";
import { readReportToken } from "@/lib/report-link";
import { buildAnalytics, pct } from "@/lib/analytics";
import StatTile from "@/components/analytics/StatTile";
import { TrendChart, HBarList } from "@/components/analytics/Charts";
import PrintButton from "@/components/dashboard/PrintButton";

// Informe mensual de Instagram para el cliente final (enlace público
// firmado, ver lib/report-link.ts). Sin datos internos: solo resultados.
// Pensado para imprimir o guardar en PDF desde el navegador.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Informe de Instagram · Nexalya", robots: { index: false } };

const DAY = 86400000;
const n = (v: number | null, d = 0) => (v === null ? "—" : v.toLocaleString("es-ES", { maximumFractionDigits: d }));

function monthWindow(month: string): { now: number; periodDays: number; label: string; inProgress: boolean } {
  const [y, m] = month.split("-").map(Number);
  const start = Date.UTC(y, m - 1, 1);
  const end = Date.UTC(y, m, 1);
  const inProgress = Date.now() < end;
  const now = inProgress ? Date.now() : end - 1;
  const periodDays = Math.max(1, Math.ceil((now - start) / DAY));
  const label = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(start + 15 * DAY));
  return { now, periodDays, label: label.charAt(0).toUpperCase() + label.slice(1), inProgress };
}

export default async function ReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = readReportToken(token);
  const client = parsed ? await getClient(parsed.clientId) : undefined;
  if (!parsed || !client) {
    return (
      <div className="max-w-md mx-auto card p-6 text-center mt-6 space-y-2">
        <h1 className="text-lg font-semibold">Este informe ya no está disponible</h1>
        <p className="text-sm text-slate-500">Puede que el enlace haya caducado. Pide uno nuevo a quien te lo envió.</p>
      </div>
    );
  }

  const w = monthWindow(parsed.month);
  const [media, snaps] = await Promise.all([listIgMedia(client.id), listFollowerSnapshots(client.id)]);
  const a = buildAnalytics(media, snaps, w.periodDays, w.now);
  const s = a.summary;
  const top = (a.works.length ? a.works : [...a.posts].filter((p) => p.reach).sort((x, y) => (y.reach ?? 0) - (x.reach ?? 0))).slice(0, 3);
  const nextSteps = a.patterns.filter((p) => p.tone === "good").slice(0, 3);

  return (
    <article className="max-w-4xl mx-auto space-y-8 print:space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-center gap-3">
          {client.igProfilePictureUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={client.igProfilePictureUrl} alt="" className="h-14 w-14 rounded-full object-cover border border-slate-200" />
          )}
          <div>
            <p className="text-xs uppercase tracking-widest text-slate-500">Informe de Instagram</p>
            <h1 className="text-2xl font-semibold text-slate-900">{client.name}</h1>
            <p className="text-sm text-slate-500">
              {w.label}
              {w.inProgress ? " (hasta hoy)" : ""}
              {client.igHandle ? ` · ${client.igHandle}` : ""}
            </p>
          </div>
        </div>
        <PrintButton />
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Resumen del mes</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <StatTile label="Seguidores" value={n(a.followers.current)} hint={a.followers.gained !== null ? `${a.followers.gained >= 0 ? "+" : ""}${n(a.followers.gained)} este mes` : undefined} />
          <StatTile label="Publicaciones" value={n(s.posts)} current={s.posts} previous={a.previous.posts} />
          <StatTile label="Alcance medio por publicación" value={n(s.avgReach)} current={s.avgReach} previous={a.previous.avgReach} />
          <StatTile label="Visualizaciones" value={n(s.views)} current={s.views} previous={a.previous.views} />
          <StatTile label="Interacciones" value={n(s.interactions)} current={s.interactions} previous={a.previous.interactions} />
          <StatTile label="Engagement" value={pct(s.engagementRate, 2)} current={s.engagementRate} previous={a.previous.engagementRate} />
        </div>
        <p className="text-xs text-slate-400">Las flechas comparan con el periodo anterior de la misma duración.</p>
      </section>

      <section className="grid md:grid-cols-2 gap-3 print:break-inside-avoid">
        <TrendChart title="Evolución de seguidores" points={a.followers.series} kind="line" valueLabel="seguidores" />
        <TrendChart title="Alcance por día de publicación" points={a.daily.reach} valueLabel="personas" />
      </section>

      {top.length > 0 && (
        <section className="space-y-3 print:break-inside-avoid">
          <h2 className="text-lg font-medium">Lo que mejor ha funcionado</h2>
          <div className="grid md:grid-cols-3 gap-3">
            {top.map((p) => (
              <a key={p.id} href={p.permalink ?? undefined} target="_blank" rel="noreferrer" className="card p-3 space-y-2 hover:border-slate-300">
                {p.thumbnailUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.thumbnailUrl} alt="" className="w-full aspect-square object-cover rounded-lg bg-slate-100" />
                )}
                <p className="text-sm font-medium text-slate-800 line-clamp-2">{p.title}</p>
                <p className="text-xs text-slate-500">
                  {p.formatLabel} · alcance {n(p.reach)} · engagement {pct(p.engagementRate)}
                </p>
              </a>
            ))}
          </div>
        </section>
      )}

      {a.byFormat.length > 1 && (
        <section className="grid md:grid-cols-2 gap-3 print:break-inside-avoid">
          <HBarList title="Alcance medio por formato" rows={a.byFormat.map((f) => ({ label: f.label, value: f.avgReach }))} />
          <HBarList title="Engagement por formato" rows={a.byFormat.map((f) => ({ label: f.label, value: f.avgEngagement }))} valueFormat="percent" />
        </section>
      )}

      {a.stories.count > 0 && (
        <section className="space-y-3 print:break-inside-avoid">
          <h2 className="text-lg font-medium">Historias</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatTile label="Historias" value={n(a.stories.count)} />
            <StatTile label="Visualizaciones" value={n(a.stories.views)} />
            <StatTile label="Alcance medio" value={n(a.stories.avgReach)} />
            <StatTile label="Respuestas" value={n(a.stories.replies)} />
          </div>
        </section>
      )}

      {nextSteps.length > 0 && (
        <section className="card p-5 space-y-2 print:break-inside-avoid">
          <h2 className="text-lg font-medium">Qué vamos a potenciar</h2>
          <ul className="space-y-1.5">
            {nextSteps.map((p) => (
              <li key={p.label} className="text-sm text-slate-700 flex gap-2">
                <span aria-hidden className="text-emerald-600">▲</span>
                <span>
                  <span className="font-medium">{p.label}</span> — {p.detail}.
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="text-xs text-slate-400 text-center pt-4 border-t border-slate-100">
        Datos de Instagram de {client.name}. Informe generado con Nexalya.
      </footer>
    </article>
  );
}
