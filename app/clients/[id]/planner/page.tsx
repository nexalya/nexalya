import { notFound } from "next/navigation";
import { getClient, listContentItems, userCanAccessClient } from "@/lib/db-turso";
import { requireUser } from "@/lib/auth";
import ClientTabs from "@/components/ClientTabs";
import PlannerView from "@/components/planner/PlannerView";
import { getFormatKey } from "@/components/ContentFormatIcons";
import { parseMedia, PLANNER_FORMATS, type PlannerFormat } from "@/lib/planner";
import type { PlannerAccount, PlannerItem } from "@/components/planner/types";

export const dynamic = "force-dynamic";

// Planificador estilo Metricool: calendario con miniaturas, compositor de
// reels/posts/carruseles/historias, aprobación y publicación automática en
// Instagram (lib/ig-publish.ts + tarea programada cada 5 min).
export default async function PlannerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ item?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const { item: itemId } = await searchParams;
  const client = await getClient(id);
  if (!client || !(await userCanAccessClient(id, user.id))) notFound();

  const raw = await listContentItems({ clientId: id });
  // Solo lo que necesita la pantalla: nunca el token del cliente.
  const items: PlannerItem[] = raw.map((i) => {
    const f = getFormatKey(i);
    return {
      id: i.id,
      title: i.title,
      caption: i.caption,
      format: (PLANNER_FORMATS as readonly string[]).includes(f) ? (f as PlannerFormat) : "POST",
      media: parseMedia(i.media),
      scheduledAt: i.scheduledAt,
      status: i.status,
      autoPublish: i.autoPublish === 1,
      shareToFeed: i.shareToFeed !== 0,
      aiLabel: i.aiLabel === null || i.aiLabel === undefined ? null : i.aiLabel === 1,
      pubState: i.pubState,
      errorMessage: i.errorMessage,
      permalink: i.permalink,
      approval: i.approval,
      approvalNote: i.approvalNote,
      figmaUrl: i.figmaUrl,
      fbPublish: i.fbPublish === null || i.fbPublish === undefined ? null : i.fbPublish === 1,
      fbCaption: i.fbCaption ?? null,
      fbState: i.fbState ?? null,
      fbError: i.fbError ?? null,
      fbPermalink: i.fbPermalink ?? null,
    };
  });

  const account: PlannerAccount = {
    clientId: client.id,
    name: client.name,
    handle: client.igHandle,
    avatarUrl: client.igProfilePictureUrl,
    connected: !!(client.accessToken && client.igUserId),
    facebookPage: client.fbPageName ?? null,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{client.name}</h1>
        <p className="text-slate-500 text-sm mt-1">
          {client.sector || "Sector sin definir"}
          {client.igHandle ? ` · ${client.igHandle}` : ""}
        </p>
      </div>
      <ClientTabs clientId={client.id} active="planner" />
      <PlannerView account={account} items={items} initialItemId={itemId ?? null} />
    </div>
  );
}
