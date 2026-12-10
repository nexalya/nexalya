"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Page = { id: string; name: string; pictureUrl: string | null; canPublish: boolean };

function norm(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
}

export default function FacebookPagePicker({ clientId, clientName, pages, granted }: { clientId: string; clientName: string; pages: Page[]; granted?: string[] }) {
  const router = useRouter();
  // Si una página se llama como el cliente, se deja marcada; si no, ninguna.
  const guess = pages.find((p) => p.canPublish && (norm(p.name).includes(norm(clientName)) || norm(clientName).includes(norm(p.name))));
  const [selected, setSelected] = useState<string | null>(guess?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/facebook`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId: selected }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar.");
      router.push(`/clients/${clientId}?facebook=conectado`);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (!pages.length) {
    return (
      <div className="card p-5 text-sm text-slate-600 space-y-3">
        <p>Facebook no ha devuelto ninguna página. Vuelve a conectar y, en la pantalla de Facebook, marca la página del cliente.</p>
        <p className="text-xs text-slate-400">
          Permisos que ha dado Facebook: {granted?.length ? granted.join(", ") : "ninguno"}.
        </p>
        <a href={`/api/facebook/oauth/start?clientId=${clientId}`} className="btn-primary inline-flex">Volver a conectar</a>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="card divide-y divide-slate-100">
        {pages.map((p) => (
          <label
            key={p.id}
            className={`flex items-center gap-3 p-4 ${p.canPublish ? "cursor-pointer hover:bg-slate-50" : "opacity-50 cursor-not-allowed"}`}
          >
            <input
              type="radio"
              name="fb-page"
              className="h-4 w-4 accent-brand-600"
              checked={selected === p.id}
              disabled={!p.canPublish}
              onChange={() => setSelected(p.id)}
            />
            {p.pictureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.pictureUrl} alt="" className="h-9 w-9 rounded-full object-cover border border-slate-200" />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-sm font-medium text-slate-500">
                {p.name.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="text-sm">
              <span className="block font-medium text-slate-800">{p.name}</span>
              {!p.canPublish && <span className="block text-xs text-slate-500">Tu usuario no puede publicar en esta página</span>}
            </span>
          </label>
        ))}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary" onClick={save} disabled={!selected || busy}>
        {busy ? "Guardando…" : "Usar esta página"}
      </button>
    </div>
  );
}
