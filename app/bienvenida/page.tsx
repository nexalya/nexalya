import { requireUser } from "@/lib/auth";
import { getClient, getWorkspace, listClients, userCanAccessClient } from "@/lib/db-turso";
import { isInstagramOAuthConfigured } from "@/lib/instagram-oauth";
import OnboardingWizard, { type OnboardingClient } from "@/components/OnboardingWizard";

export const dynamic = "force-dynamic";

// Onboarding de una cuenta nueva: marca → Instagram → preguntas → primer
// plan. ?cliente=<id>&paso=<paso> permite volver a un paso concreto (por
// ejemplo, al volver de conectar Instagram).
export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string; paso?: string; instagram?: string; motivo?: string }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const workspace = await getWorkspace(user.workspaceId);

  // Cliente con el que seguir: el de la URL si es suyo, o el primero de su cuenta.
  let client = sp.cliente && (await userCanAccessClient(sp.cliente, user.id)) ? await getClient(sp.cliente) : undefined;
  if (!client) {
    const own = await listClients(user.id, { includeHidden: true });
    if (own.length === 1) client = own[0];
  }

  const initial: OnboardingClient | null = client
    ? {
        id: client.id,
        name: client.name,
        sector: client.sector ?? "",
        city: client.city ?? "",
        website: client.website ?? "",
        igHandle: client.igHandle ?? "",
        instagramConnected: !!client.accessToken && !!client.igUserId,
        goal: client.goal ?? "",
        targetAudience: client.targetAudience ?? "",
        competitors: client.competitors ?? "",
        toneOfVoice: client.toneOfVoice ?? "",
        avoidTopics: client.avoidTopics ?? "",
        weeklyCapacity: client.weeklyCapacity ?? "",
        canRecordVideo: client.canRecordVideo,
        onCamera: client.onCamera ?? "",
        hasOwnPhotos: client.hasOwnPhotos,
      }
    : null;

  const steps = ["marca", "instagram", "preguntas", "plan"];
  const step = sp.paso && steps.includes(sp.paso) ? sp.paso : initial ? "instagram" : "marca";

  return (
    <OnboardingWizard
      userName={user.name}
      workspaceName={workspace?.name ?? ""}
      kind={workspace?.kind ?? "brand"}
      initialClient={initial}
      initialStep={step as "marca" | "instagram" | "preguntas" | "plan"}
      oauthEnabled={isInstagramOAuthConfigured()}
      instagramError={sp.instagram === "error" ? sp.motivo ?? "error" : null}
    />
  );
}
