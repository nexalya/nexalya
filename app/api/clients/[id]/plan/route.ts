import { NextRequest, NextResponse } from "next/server";
import {
  getClient,
  listPlanItems,
  listIdeaBank,
  getLatestPlanBatch,
  userCanAccessClient,
  getActivePlanJob,
} from "@/lib/db-turso";
import { startAiJob } from "@/lib/ai-jobs";
import { checkAiStart } from "@/lib/ai-budget";
import { getCurrentUser } from "@/lib/auth";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { id } = await params;
  const client = await getClient(id);
  if (!client) {
    return NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });
  }
  if (!await userCanAccessClient(id, user.id)) {
    return NextResponse.json({ error: "No tienes acceso a este cliente." }, { status: 403 });
  }

  const planItems = await listPlanItems(id);
  const ideaBank = await listIdeaBank(id);
  const latestBatch = await getLatestPlanBatch(id);

  const periodDays = client.planPeriodDays || 30;
  const daysSinceGenerated = client.lastPlanGeneratedAt
    ? Math.floor((Date.now() - new Date(client.lastPlanGeneratedAt).getTime()) / 86400000)
    : null;
  const isDue = daysSinceGenerated === null || daysSinceGenerated >= periodDays;

  return NextResponse.json({ planItems, ideaBank, latestBatch, daysSinceGenerated, isDue, periodDays });
}

// Lanza la generación del plan en segundo plano y responde al momento con
// el id de la tarea; la pantalla consulta /api/ai-jobs/[id] hasta que
// termina (ver lib/ai-jobs.ts). Opcional en el cuerpo: periodDays (7-31) y
// startDate (YYYY-MM-DD).
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { id } = await params;
  const client = await getClient(id);
  if (!client) {
    return NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });
  }
  if (!await userCanAccessClient(id, user.id) || !client.workspaceId) {
    return NextResponse.json({ error: "No tienes acceso a este cliente." }, { status: 403 });
  }

  const active = await getActivePlanJob(id);
  if (active) return NextResponse.json({ jobId: active.id, alreadyRunning: true }, { status: 202 });

  const budget = await checkAiStart(client.workspaceId);
  if (!budget.ok) return NextResponse.json({ error: budget.error }, { status: 429 });

  const body = await req.json().catch(() => ({}));
  const periodDays = Number.isInteger(body.periodDays) && body.periodDays >= 7 && body.periodDays <= 31 ? body.periodDays : client.planPeriodDays || 30;
  const startDate = typeof body.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate) ? body.startDate : null;

  const job = await startAiJob({ kind: "plan", workspaceId: client.workspaceId, clientId: id, userId: user.id, periodDays, startDate }, req.nextUrl.origin);
  return NextResponse.json({ jobId: job.id }, { status: 202 });
}
