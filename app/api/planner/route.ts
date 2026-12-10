import { NextRequest, NextResponse } from "next/server";
import { authorizeForClient } from "@/lib/api-token";
import { createContentItem, updateFacebookFields } from "@/lib/db-turso";
import { buildPlannerPatch, type PlannerBody } from "@/lib/planner-save";

// Crear una publicación nueva desde el compositor del Planificador.
export async function POST(req: NextRequest) {
  const body = (await req.json()) as PlannerBody & { clientId?: string };
  if (!body.clientId) return NextResponse.json({ error: "Falta el cliente." }, { status: 400 });
  const auth = await authorizeForClient(req, body.clientId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (auth.via === "api") {
    // Lo que sube Claude espera siempre el OK de una persona.
    body.needsApproval = true;
    if (body.mode === "now") body.mode = "schedule";
  }
  const built = await buildPlannerPatch(body.clientId, body);
  if (!built.ok) return NextResponse.json({ error: built.error }, { status: 400 });
  const d = built.data;
  const item = await createContentItem({
    clientId: body.clientId,
    title: d.title!,
    caption: d.caption!,
    mediaUrl: d.mediaUrl!,
    mediaType: d.mediaType!,
    platform: "INSTAGRAM",
    scheduledAt: d.scheduledAt!,
    status: d.status!,
    format: d.format!,
    media: d.media!,
    autoPublish: d.autoPublish!,
    shareToFeed: d.shareToFeed!,
    aiLabel: d.aiLabel ?? null,
    approval: d.approval ?? null,
    figmaUrl: d.figmaUrl ?? null,
  });
  await updateFacebookFields(item.id, built.facebook);
  return NextResponse.json({ ...item, ...built.facebook }, { status: 201 });
}
