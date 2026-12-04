import { NextRequest, NextResponse } from "next/server";
import { getClient, userCanAccessClient } from "@/lib/db-turso";
import { getCurrentUser } from "@/lib/auth";
import { approvalLinksEnabled, createApprovalToken } from "@/lib/approval-link";
import { siteUrl } from "@/lib/instagram-oauth";

// Genera el enlace de aprobación de un cliente para enviárselo (WhatsApp,
// email). Solo alguien del equipo con acceso al cliente puede crearlo.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { id } = await params;
  if (!(await getClient(id)) || !(await userCanAccessClient(id, user.id))) {
    return NextResponse.json({ error: "No tienes acceso a este cliente." }, { status: 403 });
  }
  if (!approvalLinksEnabled()) {
    return NextResponse.json({ error: "Los enlaces de aprobación no están configurados (falta REPORT_LINK_SECRET)." }, { status: 503 });
  }
  const { token, expiresAt } = createApprovalToken(id);
  return NextResponse.json({ url: `${siteUrl(req.nextUrl.origin)}/aprobar/${token}`, expiresAt });
}
