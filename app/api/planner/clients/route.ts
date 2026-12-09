import { NextRequest, NextResponse } from "next/server";
import { getApiKeyUser, isPlannerApiRequest } from "@/lib/api-token";
import { listClientsBasic, listClientsBasicForUser } from "@/lib/db-turso";

// Lista de clientes (id, nombre, @usuario) para scripts/planner-push.mjs.
// Con el token compartido: los del equipo de Innovapro. Con una clave
// personal: solo los clientes de esa persona. Sin tokens ni datos privados.
export async function GET(req: NextRequest) {
  if (isPlannerApiRequest(req)) return NextResponse.json(await listClientsBasic());
  const user = await getApiKeyUser(req);
  if (!user) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  return NextResponse.json(await listClientsBasicForUser(user.id));
}
