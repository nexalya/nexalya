import { NextRequest, NextResponse } from "next/server";
import { getAiJob, userCanAccessClient } from "@/lib/db-turso";
import { getCurrentUser } from "@/lib/auth";

// Estado de una tarea de IA en segundo plano (ver lib/ai-jobs.ts).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { id } = await params;
  const job = await getAiJob(id);
  if (!job || job.workspaceId !== user.workspaceId || (job.clientId && !(await userCanAccessClient(job.clientId, user.id)))) {
    return NextResponse.json({ error: "Tarea no encontrada." }, { status: 404 });
  }
  return NextResponse.json({
    id: job.id,
    kind: job.kind,
    status: job.status,
    error: job.error,
    result: job.result ? JSON.parse(job.result) : null,
  });
}
