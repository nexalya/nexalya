/**
 * Tareas de IA en segundo plano: generar un plan y analizar una marca.
 *
 * Tardan de uno a varios minutos y Netlify corta las peticiones normales a
 * los 60 s, así que la web crea una tarea (ai_jobs) y la pantalla va
 * preguntando por su estado (GET /api/ai-jobs/[id]). La ejecuta:
 *  - En Netlify: la función en segundo plano netlify/functions/ai-worker.mts
 *    (hasta 15 min), que llama a runAiJob.
 *  - En local (npm run dev): el propio servidor, sin esperar a que acabe.
 *
 * Este archivo no puede importar nada con JSX (lo empaqueta la función de
 * Netlify), por eso usa lib/formats.ts y no los componentes.
 */

import {
  claimAiJob,
  createContentItem,
  createIdeaBankItem,
  createPlanBatch,
  createPlanItem,
  createAiJob,
  deleteIdeaPlanItemsForClient,
  finishAiJob,
  getClient,
  getAiJob,
  listContentItems,
  listFollowerSnapshots,
  listIdeaBank,
  listIgMedia,
  listPlanItems,
  updateClient,
  updatePlanItem,
  type AiJob,
} from "@/lib/db-turso";
import { buildAiPerformanceContext } from "@/lib/analytics";
import {
  AiCallError,
  analyzeExistingBrand,
  defaultHourForFormat,
  generateContentPlan,
  madridScheduledAt,
  type GeneratedPlan,
} from "@/lib/ai";
import { chargeAi, checkAiBudget } from "@/lib/ai-budget";

/** Genera el plan con IA y lo guarda: plan, borradores en el calendario e ideas. */
export async function generateAndSavePlan(
  clientId: string,
  opts: { periodDays?: number; startDate?: string | null }
): Promise<{ batchId: string; pieces: number; costUsd: number }> {
  const client = await getClient(clientId);
  if (!client) throw new Error("Cliente no encontrado.");

  const recentPlanItems = await listPlanItems(clientId);
  const recentIdeas = await listIdeaBank(clientId);
  // Lo ya publicado de verdad, para que el plan nuevo tenga en cuenta qué
  // funcionó y qué no en vez de proponer a ciegas.
  const recentPublishedItems = (await listContentItems({ clientId })).filter((i) => i.status === "PUBLISHED");
  // Con Instagram conectado, la IA recibe el análisis completo de qué
  // publicaciones funcionan y cuáles no (y por qué).
  const instagramPerformanceContext =
    client.accessToken && client.igUserId
      ? buildAiPerformanceContext(await listIgMedia(clientId), await listFollowerSnapshots(clientId))
      : null;

  let generated: GeneratedPlan;
  try {
    generated = await generateContentPlan(client, {
      recentPlanItems,
      recentIdeas,
      recentPublishedItems,
      instagramPerformanceContext,
      periodDays: opts.periodDays,
      startDate: opts.startDate ?? undefined,
    });
  } catch (err) {
    // Lo que la API ya cobró cuenta para el límite aunque el plan falle.
    if (err instanceof AiCallError) await chargeAi(client.workspaceId, "plan", err.costUsd, clientId);
    throw err;
  }
  await chargeAi(client.workspaceId, "plan", generated.costUsd, clientId);

  const batch = await createPlanBatch({
    clientId,
    periodDays: opts.periodDays || client.planPeriodDays || 30,
    trendsSummary: generated.trendsSummary,
    model: generated.model,
  });

  await deleteIdeaPlanItemsForClient(clientId);
  for (const item of generated.plan) {
    const planItem = await createPlanItem({
      clientId,
      planBatchId: batch.id,
      date: item.date,
      day: item.day,
      format: item.format,
      family: item.family,
      topic: item.topic,
      objective: item.objective,
      kpi: item.kpi,
      keyword: item.keyword,
      notes: item.notes,
      status: "IDEA",
    });

    // Cada fila del plan se convierte en un borrador real del calendario,
    // con el texto ya redactado por la IA, enlazado a la fila del plan.
    const isReel = (item.format || "").toLowerCase().includes("reel");
    const caption =
      item.caption ||
      [item.topic, item.objective ? `Objetivo: ${item.objective}` : null, item.notes].filter(Boolean).join("\n\n");

    const contentItem = await createContentItem({
      clientId,
      title: item.topic || item.family || "Publicación sin título",
      caption,
      mediaUrl: `https://picsum.photos/seed/plan-${planItem.id}/600/600`,
      mediaType: isReel ? "VIDEO" : "IMAGE",
      platform: "INSTAGRAM",
      scheduledAt: madridScheduledAt(item.date, defaultHourForFormat(item.format)),
      status: "DRAFT",
      productionNotes: item.production ? JSON.stringify({ format: item.format, ...item.production }) : null,
    });

    await updatePlanItem(planItem.id, { status: "SCHEDULED", contentItemId: contentItem.id });
  }
  for (const idea of generated.ideas) {
    await createIdeaBankItem({
      clientId,
      planBatchId: batch.id,
      priority: idea.priority,
      family: idea.family,
      idea: idea.idea,
      hook: idea.hook,
      execution: idea.execution,
      resources: idea.resources,
      duration: idea.duration,
      objective: idea.objective,
      whenToUse: idea.whenToUse,
    });
  }

  await updateClient(clientId, { lastPlanGeneratedAt: new Date().toISOString() });
  return { batchId: batch.id, pieces: generated.plan.length, costUsd: generated.costUsd };
}

type AnalysisInput = { name: string; sector?: string | null; igHandle?: string | null; website?: string | null };

/** Ejecuta una tarea pendiente (solo una vez aunque se llame dos veces). */
export async function runAiJob(jobId: string): Promise<void> {
  if (!(await claimAiJob(jobId))) return;
  const job = (await getAiJob(jobId))!;
  try {
    const budget = await checkAiBudget(job.workspaceId);
    if (!budget.ok) throw new Error(budget.error);

    if (job.kind === "plan") {
      if (!job.clientId) throw new Error("Falta el cliente.");
      const result = await generateAndSavePlan(job.clientId, {
        periodDays: job.periodDays ?? undefined,
        startDate: job.startDate,
      });
      await finishAiJob(jobId, { status: "DONE", result: JSON.stringify(result) });
    } else if (job.kind === "analysis") {
      const input = JSON.parse(job.input ?? "{}") as AnalysisInput;
      try {
        const analysis = await analyzeExistingBrand(input);
        await chargeAi(job.workspaceId, "analysis", analysis.costUsd ?? 0, job.clientId ?? undefined);
        await finishAiJob(jobId, { status: "DONE", result: JSON.stringify(analysis) });
      } catch (err) {
        if (err instanceof AiCallError) await chargeAi(job.workspaceId, "analysis", err.costUsd, job.clientId ?? undefined);
        throw err;
      }
    } else {
      throw new Error(`Tipo de tarea desconocido: ${job.kind}`);
    }
  } catch (err) {
    console.error("[ai-job]", jobId, (err as Error).message);
    await finishAiJob(jobId, { status: "FAILED", error: (err as Error).message.slice(0, 500) });
  }
}

/**
 * Crea la tarea y la pone en marcha. En Netlify se lanza la función en
 * segundo plano (responde 202 al momento); en local se ejecuta aquí mismo
 * sin esperar.
 */
export async function startAiJob(data: Parameters<typeof createAiJob>[0], origin?: string): Promise<AiJob> {
  const job = await createAiJob(data);
  // NETLIFY solo está garantizada al compilar; en ejecución se reconoce
  // Netlify también por SITE_ID o por correr en una función (Lambda).
  const onNetlify = process.env.NETLIFY === "true" || !!process.env.SITE_ID || !!process.env.AWS_LAMBDA_FUNCTION_NAME;
  const siteUrl = process.env.URL || origin;
  if (onNetlify && siteUrl) {
    try {
      const res = await fetch(`${siteUrl}/.netlify/functions/ai-worker`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.CRON_SECRET ?? ""}` },
        body: JSON.stringify({ jobId: job.id }),
      });
      if (!res.ok && res.status !== 202) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      await finishAiJob(job.id, { status: "FAILED", error: `No se pudo lanzar la tarea (${(err as Error).message}).` });
    }
  } else {
    void runAiJob(job.id);
  }
  return job;
}
