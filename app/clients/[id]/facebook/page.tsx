import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getClient, userCanAccessClient } from "@/lib/db-turso";
import { grantedPermissions, listPages, PICK_COOKIE, readPickCookie } from "@/lib/facebook-oauth";
import FacebookPagePicker from "@/components/FacebookPagePicker";

export const dynamic = "force-dynamic";

// Paso 2 de la conexión con Facebook: de las páginas que se autorizaron,
// se elige UNA para este cliente. Al navegador solo llegan id, nombre y
// foto (nunca los tokens).
export default async function FacebookPickPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const client = await getClient(id);
  if (!client || !(await userCanAccessClient(id, user.id))) notFound();

  const userToken = readPickCookie((await cookies()).get(PICK_COOKIE)?.value, id);
  let pages: { id: string; name: string; pictureUrl: string | null; canPublish: boolean }[] = [];
  let error: string | null = null;
  let granted: string[] = [];
  if (userToken) {
    try {
      pages = (await listPages(userToken)).map(({ token: _token, ...p }) => p);
      if (!pages.length) granted = await grantedPermissions(userToken);
    } catch (err) {
      error = (err as Error).message;
    }
  }

  return (
    <div className="max-w-xl space-y-5">
      <div>
        <Link href={`/clients/${id}`} className="text-sm text-slate-500 hover:text-slate-700">← {client.name}</Link>
        <h1 className="text-2xl font-semibold mt-2">Elige la página de Facebook</h1>
        <p className="text-sm text-slate-500 mt-1">
          Lo que se publique de {client.name} en Instagram saldrá también en la página que elijas. Solo se guarda esa página.
        </p>
      </div>
      {!userToken ? (
        <div className="card p-5 text-sm text-slate-600 space-y-3">
          <p>La autorización de Facebook ha caducado o no se ha hecho todavía.</p>
          <a href={`/api/facebook/oauth/start?clientId=${id}`} className="btn-primary inline-flex">Conectar página de Facebook</a>
        </div>
      ) : error ? (
        <div className="card p-5 text-sm text-red-600">No se pudieron leer tus páginas: {error}</div>
      ) : (
        <FacebookPagePicker clientId={id} clientName={client.name} pages={pages} granted={granted} />
      )}
    </div>
  );
}
