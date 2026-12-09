import { NextRequest, NextResponse } from "next/server";
import { listDuePublications } from "@/lib/db-turso";
import { runPublication, type RunResult } from "@/lib/ig-publish";

// Publicación automática del Planificador. La llama cada 5 minutos
// netlify/functions/publish-scheduled.mts con "Authorization: Bearer
// <CRON_SECRET>". Coge lo programado (con publicación automática) cuya
// hora cae en los próximos LEAD_MINUTES, lo va preparando en Instagram y
// lo publica en cuanto llega su hora. Trabaja ~15 s por ejecución (la
// función admite 26 s); lo que no termine sigue en la siguiente. El tiempo
// se cuenta desde que la base de datos responde, para que el arranque en
// frío no se coma el presupuesto (09/12: con 8 s contados desde el
// arranque, un carrusel no avanzaba nunca).
export const dynamic = "force-dynamic";
export const maxDuration = 26;

const LEAD_MINUTES = 20;
const BUDGET_MS = 15000;

async function handle(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Falta CRON_SECRET en las variables de entorno." }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  const until = new Date(Date.now() + LEAD_MINUTES * 60_000).toISOString();
  const ids = await listDuePublications(until);
  const started = Date.now();
  const results: RunResult[] = [];
  for (const id of ids) {
    const left = BUDGET_MS - (Date.now() - started);
    if (left < 4000) break;
    try {
      results.push(await runPublication(id, left));
    } catch (err) {
      results.push({ id, status: "ERROR", pubState: null, errorMessage: (err as Error).message, permalink: null });
    }
  }
  return NextResponse.json({ ranAt: new Date().toISOString(), due: ids.length, results });
}

export const GET = handle;
export const POST = handle;
