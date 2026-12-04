import type { Metadata } from "next";
import { getClient, listContentItems } from "@/lib/db-turso";
import { readApprovalToken } from "@/lib/approval-link";
import { getFormatKey } from "@/components/ContentFormatIcons";
import { parseMedia, PLANNER_FORMAT_LABELS, PLANNER_FORMATS, type PlannerFormat } from "@/lib/planner";
import ApprovalBoard, { type ApprovalPiece } from "@/components/planner/ApprovalBoard";

// Página para que el cliente apruebe su contenido sin cuenta (enlace
// público firmado, ver lib/approval-link.ts). Solo ve SUS piezas que
// esperan el OK y las ya aprobadas que aún no se han publicado. Nada de
// datos internos: ni notas de producción, ni Figma, ni tokens.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Aprobar contenido · Nexalya", robots: { index: false, follow: false } };

const dateFmt = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const expFmt = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "long" });

export default async function ApprovalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = readApprovalToken(token);
  const client = link ? await getClient(link.clientId) : undefined;
  if (!link || !client) {
    return (
      <div className="max-w-md mx-auto card p-6 text-center mt-6 space-y-2">
        <h1 className="text-lg font-semibold">Este enlace ya no está disponible</h1>
        <p className="text-sm text-slate-500">Puede que haya caducado. Pide uno nuevo a quien te lo envió.</p>
      </div>
    );
  }

  const now = Date.now();
  const raw = await listContentItems({ clientId: client.id });
  const pieces: ApprovalPiece[] = raw
    .filter((i) => i.status !== "PUBLISHED")
    .filter(
      (i) =>
        i.approval === "PENDING" ||
        i.approval === "CHANGES" ||
        (i.approval === "APPROVED" && new Date(i.scheduledAt).getTime() > now)
    )
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
    .map((i) => {
      const f = getFormatKey(i);
      const format = (PLANNER_FORMATS as readonly string[]).includes(f) ? (f as PlannerFormat) : "POST";
      const when = dateFmt.format(new Date(i.scheduledAt));
      return {
        id: i.id,
        formatLabel: PLANNER_FORMAT_LABELS[format],
        isStory: format === "STORY",
        when: when.charAt(0).toUpperCase() + when.slice(1),
        caption: format === "STORY" ? "" : i.caption,
        media: parseMedia(i.media).map((m) => ({ key: m.key, kind: m.kind, thumbKey: m.thumbKey ?? null })),
        approval: i.approval as ApprovalPiece["approval"],
        note: i.approval === "CHANGES" ? i.approvalNote : null,
      };
    });

  return (
    <article className="max-w-5xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-center gap-3">
          {client.igProfilePictureUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={client.igProfilePictureUrl} alt="" className="h-12 w-12 rounded-full object-cover border border-slate-200" />
          )}
          <div>
            <p className="text-xs uppercase tracking-widest text-slate-500">Contenido para aprobar</p>
            <h1 className="text-2xl font-semibold text-slate-900">{client.name}</h1>
          </div>
        </div>
        <p className="text-xs text-slate-500">Enlace válido hasta el {expFmt.format(new Date(link.expiresAt))}</p>
      </header>
      <ApprovalBoard token={token} pieces={pieces} />
    </article>
  );
}
