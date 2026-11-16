import { NextRequest, NextResponse } from "next/server";
import { isPlannerApiRequest } from "@/lib/api-token";
import { listClientsBasic } from "@/lib/db-turso";

// Lista de clientes (id, nombre, @usuario) para scripts/planner-push.mjs.
// Solo con la clave de API del Planificador; sin tokens ni datos privados.
export async function GET(req: NextRequest) {
  if (!isPlannerApiRequest(req)) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  return NextResponse.json(await listClientsBasic());
}
