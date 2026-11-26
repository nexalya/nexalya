import { runAiJob } from "../../lib/ai-jobs";

// Función EN SEGUNDO PLANO de Netlify (hasta 15 min): ejecuta las tareas de
// IA (planes y análisis de marca) que la web crea en ai_jobs, porque las
// peticiones normales se cortan a los 60 s. La lanza lib/ai-jobs.ts con
// POST /.netlify/functions/ai-worker y la cabecera CRON_SECRET.
export default async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("No autorizado", { status: 401 });
  }
  const { jobId } = (await req.json().catch(() => ({}))) as { jobId?: string };
  if (!jobId) return new Response("Falta jobId", { status: 400 });
  await runAiJob(jobId);
  return new Response("ok");
};

export const config = { background: true };
