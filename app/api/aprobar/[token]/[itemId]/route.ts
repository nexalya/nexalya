import { NextRequest, NextResponse } from "next/server";
import { getContentItem, updateContentItem } from "@/lib/db-turso";
import { readApprovalToken } from "@/lib/approval-link";

// Aprobación desde el enlace del cliente (ver lib/approval-link.ts). Sin
// sesión: lo que autoriza es el token firmado, y solo sirve para piezas de
// SU cliente. Mismas reglas que /api/planner/[id]/approval.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string; itemId: string }> }) {
  const { token, itemId } = await params;
  const link = readApprovalToken(token);
  if (!link) return NextResponse.json({ error: "El enlace ha caducado o no es válido." }, { status: 401 });

  const item = await getContentItem(itemId);
  // Mismo 404 si no existe o es de otro cliente: no revela piezas ajenas.
  if (!item || item.clientId !== link.clientId) return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  if (item.status === "PUBLISHED") return NextResponse.json({ error: "Ya está publicada." }, { status: 409 });

  const body = (await req.json().catch(() => ({}))) as { decision?: string; note?: string };
  if (body.decision === "APPROVED") {
    if (item.approval !== "PENDING" && item.approval !== "CHANGES") {
      return NextResponse.json({ error: "Esta pieza no espera aprobación." }, { status: 409 });
    }
    if (item.status === "SCHEDULED" && item.autoPublish === 1 && new Date(item.scheduledAt).getTime() < Date.now() - 60_000) {
      return NextResponse.json(
        { error: "La hora programada ya pasó. Avisa a tu agencia para que la cambie de fecha." },
        { status: 400 }
      );
    }
    await updateContentItem(itemId, {
      approval: "APPROVED",
      approvedAt: new Date().toISOString(),
      approvalNote: "Aprobado por el cliente (enlace)",
    });
    return NextResponse.json({ ok: true, approval: "APPROVED" });
  }
  if (body.decision === "CHANGES") {
    const note = (body.note ?? "").trim().slice(0, 1000);
    await updateContentItem(itemId, {
      approval: "CHANGES",
      approvedAt: null,
      approvalNote: note ? `Cliente: ${note}` : "El cliente pide cambios",
      pubState: null,
      pubData: null,
    });
    return NextResponse.json({ ok: true, approval: "CHANGES" });
  }
  return NextResponse.json({ error: "Decisión no válida." }, { status: 400 });
}
