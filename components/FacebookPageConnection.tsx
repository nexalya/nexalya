"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

// Chip de la página de Facebook en la ficha del cliente: lo que se publica
// en Instagram sale también en esta página (lib/fb-publish.ts).
export default function FacebookPageConnection({
  clientId,
  pageName,
  enabled,
  error,
}: {
  clientId: string;
  pageName: string | null;
  /** hay FACEBOOK_APP_ID/SECRET configurados */
  enabled: boolean;
  error: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(!!error);
  const [busy, setBusy] = useState(false);
  const connected = !!pageName;

  async function disconnect() {
    if (!confirm(`¿Desconectar la página «${pageName}»? Lo que se publique a partir de ahora saldrá solo en Instagram.`)) return;
    setBusy(true);
    await fetch(`/api/clients/${clientId}/facebook`, { method: "DELETE" });
    setBusy(false);
    router.refresh();
  }

  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        className={`tap inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
          connected ? "bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100" : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${connected ? "bg-sky-500" : "bg-slate-400"}`} />
        {connected ? `Facebook: ${pageName}` : "Página de Facebook no conectada"}
      </button>
      {open && (
        <div className={`mt-2 card p-4 text-sm space-y-3 ${connected ? "bg-sky-50 border-sky-200" : ""}`}>
          {connected ? (
            <p className="text-sky-800">
              Lo que se publique en Instagram desde el Planificador sale también en la página <strong>{pageName}</strong> (se puede
              desactivar en cada publicación).
            </p>
          ) : (
            <p className="text-slate-600">
              Conecta la página de Facebook del cliente para que lo que se publique en Instagram salga también allí. En Facebook
              marca solo la página de este cliente; aquí se guarda únicamente la que elijas.
            </p>
          )}
          {error && <p className="text-xs text-red-600">No se pudo conectar ({error}).</p>}
          <div className="flex flex-wrap gap-2">
            {enabled ? (
              <a href={`/api/facebook/oauth/start?clientId=${clientId}`} className="btn-primary text-xs">
                {connected ? "Cambiar de página" : "Conectar página de Facebook"}
              </a>
            ) : (
              <span className="text-xs text-slate-400">Falta configurar la app de Facebook (FACEBOOK_APP_ID y FACEBOOK_APP_SECRET).</span>
            )}
            {connected && (
              <button className="btn-secondary text-xs" onClick={disconnect} disabled={busy}>
                Desconectar
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
