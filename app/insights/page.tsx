import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listClients, listFollowerSnapshots, listIgMedia } from "@/lib/db-turso";
import { buildAnalytics, classifyPosts, pct } from "@/lib/analytics";
import { computeBestTimes } from "@/lib/best-times";
import PageHeader from "@/components/hub/PageHeader";
import BrandFilter from "@/components/hub/BrandFilter";
import WhatWorks from "@/components/analytics/WhatWorks";
import BestTimesPanel from "@/components/dashboard/BestTimesPanel";
import { HBarList } from "@/components/analytics/Charts";
import StatTile from "@/components/analytics/StatTile";

export const dynamic = "force-dynamic";

// Insights de marca: lo que la propia cuenta dice que funciona (últimos 90
// días). Es lo mismo que recibe la IA al generar el plan.
const n = (v: number | null) => (v === null ? "—" : v.toLocaleString("es-ES", { maximumFractionDigits: 0 }));

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ marca?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const clients = await listClients(user.id);
  const connected = clients.filter((c) => c.accessToken && c.igUserId);
  const client = connected.find((c) => c.id === sp.marca) ?? connected[0];

  if (!client) {
    return (
      <div className="space-y-5">
        <PageHeader title="Insights de marca" subtitle="Qué funciona en cada cuenta y por qué, con sus propios datos." />
        <div className="card p-6 text-sm text-ink-2">
          Conecta el Instagram de una marca para ver sus insights.{" "}
          <Link href="/integraciones" className="font-medium text-brand-600 underline underline-offset-2">
            Ir a Integración
          </Link>
        </div>
      </div>
    );
  }

  const [media, snaps] = await Promise.all([listIgMedia(client.id), listFollowerSnapshots(client.id)]);
  const a = buildAnalytics(media, snaps, 90);
  const now = Date.now();
  const bestTimes = computeBestTimes(classifyPosts(media, now).filter((p) => now - new Date(p.timestamp).getTime() <= 90 * 86400000));

  return (
    <div className="space-y-5">
      <PageHeader title="Insights de marca" subtitle="Lo que la propia cuenta dice que funciona en los últimos 90 días. Es lo mismo que usa la IA al crear el plan.">
        <BrandFilter brands={connected.map((c) => ({ id: c.id, name: c.name }))} allLabel={null} />
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Publicaciones analizadas" value={n(a.summary.posts)} />
        <StatTile label="Alcance medio" value={n(a.summary.avgReach)} current={a.summary.avgReach} previous={a.previous.avgReach} />
        <StatTile label="Engagement medio" value={pct(a.summary.engagementRate, 2)} current={a.summary.engagementRate} previous={a.previous.engagementRate} />
        <StatTile label="Seguidores" value={n(a.followers.current)} hint={a.followers.gained !== null ? `${a.followers.gained >= 0 ? "+" : ""}${n(a.followers.gained)} en 90 días` : undefined} />
      </div>

      <WhatWorks clientId={client.id} works={a.works} fails={a.fails} patterns={a.patterns} ready={a.verdictReady} />

      <div className="grid gap-4 lg:grid-cols-2">
        <BestTimesPanel clients={[{ id: client.id, name: client.name, bestTimes }]} />
        {a.byFormat.length > 0 && (
          <div className="grid gap-4">
            <HBarList title="Alcance medio por formato" rows={a.byFormat.map((f) => ({ label: f.label, value: f.avgReach, note: `${f.count} publicaciones` }))} />
            <HBarList title="Engagement medio por formato" rows={a.byFormat.map((f) => ({ label: f.label, value: f.avgEngagement }))} valueFormat="percent" />
          </div>
        )}
      </div>

      <p className="text-xs text-ink-3">
        ¿Quieres usar esto ahora?{" "}
        <Link href={`/plan?marca=${client.id}`} className="font-medium text-brand-600 underline underline-offset-2">
          Crear un plan para {client.name}
        </Link>{" "}
        o ver todas sus{" "}
        <Link href={`/clients/${client.id}/metrics`} className="font-medium text-brand-600 underline underline-offset-2">
          métricas
        </Link>
        .
      </p>
    </div>
  );
}
