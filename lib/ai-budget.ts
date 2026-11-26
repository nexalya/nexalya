/**
 * Límite mensual de gasto de IA por espacio de trabajo.
 *
 * Cada cuenta nueva tiene un presupuesto en dólares al mes
 * (workspaces.aiMonthlyBudgetUsd, por defecto AI_DEFAULT_MONTHLY_BUDGET_USD
 * o 1,5 $). NULL = sin límite de Nexalya (el espacio interno de Innovapro;
 * el freno por llamada de lib/ai.ts sigue aplicando). Lo gastado se apunta
 * en ai_usage después de cada llamada.
 */

import { countActiveAiJobs, getMonthlyAiSpend, getWorkspace, recordAiUsage } from "@/lib/db-turso";

export type BudgetCheck = { ok: true } | { ok: false; error: string };

export async function checkAiBudget(workspaceId: string | null | undefined): Promise<BudgetCheck> {
  if (!workspaceId) return { ok: false, error: "Tu cuenta no tiene espacio de trabajo." };
  const ws = await getWorkspace(workspaceId);
  if (!ws) return { ok: false, error: "Espacio de trabajo no encontrado." };
  if (ws.aiMonthlyBudgetUsd === null) return { ok: true };
  const spent = await getMonthlyAiSpend(workspaceId);
  if (spent >= ws.aiMonthlyBudgetUsd) {
    return {
      ok: false,
      error: "Has llegado al límite de uso de IA de este mes. Se renueva el día 1; si lo necesitas antes, escríbenos.",
    };
  }
  return { ok: true };
}

// Lo gastado se apunta al terminar cada tarea, así que varias lanzadas a
// la vez pasarían todas el límite con el gasto aún a 0. Por eso, además,
// cada cuenta (salvo la interna) solo puede tener 2 tareas en marcha.
const MAX_ACTIVE_JOBS = 2;

/** Comprobación al CREAR una tarea: límite del mes + tareas en marcha. */
export async function checkAiStart(workspaceId: string | null | undefined): Promise<BudgetCheck> {
  const budget = await checkAiBudget(workspaceId);
  if (!budget.ok) return budget;
  const ws = await getWorkspace(workspaceId!);
  if (ws && ws.aiMonthlyBudgetUsd !== null && (await countActiveAiJobs(ws.id)) >= MAX_ACTIVE_JOBS) {
    return { ok: false, error: "Ya hay dos tareas de IA en marcha en tu cuenta. Espera a que termine una." };
  }
  return { ok: true };
}

export async function chargeAi(workspaceId: string | null | undefined, kind: string, costUsd: number, clientId?: string) {
  if (!workspaceId || !(costUsd > 0)) return;
  await recordAiUsage({ workspaceId, clientId: clientId ?? null, kind, costUsd });
}
