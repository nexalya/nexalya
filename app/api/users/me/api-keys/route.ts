import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createApiKey, listApiKeys } from "@/lib/db-turso";

// Claves de API personales de la persona con sesión (nunca con otra clave:
// una clave no puede crear claves).
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  return NextResponse.json(await listApiKeys(user.id));
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
  if (!name) return NextResponse.json({ error: "Ponle un nombre (p. ej. «Claude de mi Mac»)." }, { status: 400 });
  if ((await listApiKeys(user.id)).length >= 10) {
    return NextResponse.json({ error: "Máximo 10 claves. Borra alguna que ya no uses." }, { status: 400 });
  }
  const { key, info } = await createApiKey(user.id, name);
  return NextResponse.json({ key, info }, { status: 201 });
}
