import { NextRequest, NextResponse } from "next/server";
import { getClient, userCanAccessClient } from "@/lib/db-turso";
import { getCurrentUser } from "@/lib/auth";
import { createReportToken, reportLinksEnabled, type ReportPeriod } from "@/lib/report-link";
import { siteUrl } from "@/lib/instagram-oauth";

// Genera el enlace del informe mensual de un cliente para enviárselo.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { id } = await params;
  if (!(await getClient(id)) || !(await userCanAccessClient(id, user.id))) {
    return NextResponse.json({ error: "No tienes acceso a este cliente." }, { status: 403 });
  }
  if (!reportLinksEnabled()) {
    return NextResponse.json({ error: "Los informes compartibles no están configurados (falta REPORT_LINK_SECRET)." }, { status: 503 });
  }
  const body = await req.json().catch(() => ({}));
  const period: ReportPeriod = body.period === "previous" ? "previous" : "current";
  const token = createReportToken(id, period);
  return NextResponse.json({ url: `${siteUrl(req.nextUrl.origin)}/informe/${token}` });
}
