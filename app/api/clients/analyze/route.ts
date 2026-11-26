import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { startAiJob } from "@/lib/ai-jobs";
import { checkAiStart } from "@/lib/ai-budget";

// "Analizar con IA": propone el brief de una marca a partir de su
// Instagram/web. Se ejecuta en segundo plano (puede pasar de 60 s): devuelve
// el id de la tarea y la pantalla consulta /api/ai-jobs/[id].
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  if (!user.workspaceId) return NextResponse.json({ error: "Tu cuenta no tiene espacio de trabajo." }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  if (!body.name || typeof body.name !== "string") {
    return NextResponse.json({ error: "Falta el nombre del cliente." }, { status: 400 });
  }
  if (!body.igHandle && !body.website) {
    return NextResponse.json({ error: "Añade la cuenta de Instagram o la web para poder analizarla." }, { status: 400 });
  }

  const budget = await checkAiStart(user.workspaceId);
  if (!budget.ok) return NextResponse.json({ error: budget.error }, { status: 429 });

  const job = await startAiJob({
    kind: "analysis",
    workspaceId: user.workspaceId,
    clientId: null,
    userId: user.id,
    input: {
      name: body.name,
      sector: body.sector || null,
      igHandle: body.igHandle || null,
      website: body.website || null,
    },
  }, req.nextUrl.origin);
  return NextResponse.json({ jobId: job.id }, { status: 202 });
}
