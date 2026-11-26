// Lado del navegador de las tareas de IA en segundo plano (ver
// lib/ai-jobs.ts): lanza la petición y consulta el estado cada pocos
// segundos hasta que termina. Sin "use client" porque no es un componente;
// solo lo importan componentes de cliente.

export type AiJobStatus = { id: string; status: string; error: string | null; result: unknown };

export async function startAndWaitAiJob<T>(
  url: string,
  body: unknown,
  opts?: { intervalMs?: number; timeoutMs?: number }
): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "No se pudo iniciar la tarea.");
  return waitAiJob<T>(data.jobId, opts);
}

export async function waitAiJob<T>(jobId: string, opts?: { intervalMs?: number; timeoutMs?: number }): Promise<T> {
  const interval = opts?.intervalMs ?? 4000;
  const deadline = Date.now() + (opts?.timeoutMs ?? 16 * 60000);
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, interval));
    const res = await fetch(`/api/ai-jobs/${jobId}`, { cache: "no-store" }).catch(() => null);
    if (res?.status === 401) throw new Error("Tu sesión ha caducado. Vuelve a entrar; la tarea sigue en marcha.");
    if (res?.status === 404) throw new Error("No se encuentra la tarea.");
    if (!res?.ok) continue;
    const job = (await res.json()) as AiJobStatus;
    if (job.status === "DONE") return job.result as T;
    if (job.status === "FAILED") throw new Error(job.error || "La tarea ha fallado.");
  }
  throw new Error("Está tardando más de lo normal. Recarga la página en unos minutos para ver si ha terminado.");
}
