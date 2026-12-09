import { listApiKeys, listUsers } from "@/lib/db-turso";
import { requireUser } from "@/lib/auth";
import UsersManager from "@/components/UsersManager";
import ChangePasswordForm from "@/components/ChangePasswordForm";
import ApiKeysManager from "@/components/ApiKeysManager";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const currentUser = await requireUser();
  const users = await listUsers(currentUser.workspaceId);
  const apiKeys = await listApiKeys(currentUser.id);
  const appUrl = (process.env.APP_URL || process.env.URL || "https://nexalya.es").replace(/\/$/, "");

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="text-2xl font-semibold">Usuarios</h1>
        <p className="text-slate-500 text-sm mt-1">
          Personas de tu equipo con acceso a esta cuenta de Nexalya.
        </p>
      </div>

      <UsersManager
        initialUsers={users}
        currentUserId={currentUser.id}
        canManage={currentUser.workspaceRole === "owner"}
      />

      <div>
        <h2 className="text-lg font-medium mb-3">Mis claves de API</h2>
        <ApiKeysManager initialKeys={apiKeys} appUrl={appUrl} />
      </div>

      <div>
        <h2 className="text-lg font-medium mb-3">Mi contraseña</h2>
        <div className="card p-6 max-w-sm">
          <ChangePasswordForm />
        </div>
      </div>
    </div>
  );
}
