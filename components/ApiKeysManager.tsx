"use client";

import { useState } from "react";

interface ApiKeyInfo {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

function formatDate(iso: string | null) {
  if (!iso) return "nunca";
  return new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

// Claves personales para usar Nexalya desde Claude (conector MCP y script
// de subida). La clave entera se enseña una sola vez, al crearla.
export default function ApiKeysManager({ initialKeys, appUrl }: { initialKeys: ApiKeyInfo[]; appUrl: string }) {
  const [keys, setKeys] = useState(initialKeys);
  const [name, setName] = useState("Claude de mi Mac");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const mcpCommand = created
    ? `claude mcp add --scope user --transport http nexalya ${appUrl}/api/mcp --header "Authorization: Bearer ${created}"`
    : "";
  const envLines = created ? `export NEXALYA_URL=${appUrl}\nexport NEXALYA_API_KEY=${created}` : "";

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/users/me/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "No se pudo crear la clave.");
      setKeys([data.info, ...keys]);
      setCreated(data.key);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("¿Borrar esta clave? Lo que la use dejará de funcionar al momento.")) return;
    const res = await fetch(`/api/users/me/api-keys/${id}`, { method: "DELETE" });
    if (res.ok) setKeys(keys.filter((k) => k.id !== id));
  }

  async function copy(label: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        Para programar desde Claude sin abrir la web. Cada clave actúa como tú y solo llega a tus clientes. Lo que
        se suba o cambie con ella queda <strong>pendiente de aprobación</strong> hasta que alguien pulse «Aprobar» aquí.
      </p>

      {created && (
        <div className="card p-4 space-y-3 border-emerald-300 bg-emerald-50/50">
          <p className="text-sm font-medium text-emerald-800">
            Clave creada. Cópiala ahora: por seguridad no se vuelve a mostrar.
          </p>
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-600">1. Conector para Claude (pégalo en la Terminal del Mac)</p>
            <pre className="text-xs bg-white border border-slate-200 rounded-md p-2 whitespace-pre-wrap break-all">{mcpCommand}</pre>
            <button type="button" onClick={() => copy("mcp", mcpCommand)} className="tap text-xs font-medium text-brand-700">
              {copied === "mcp" ? "Copiado ✓" : "Copiar"}
            </button>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-600">2. Para subir vídeos e imágenes (script planner-push.mjs)</p>
            <pre className="text-xs bg-white border border-slate-200 rounded-md p-2 whitespace-pre-wrap break-all">{envLines}</pre>
            <button type="button" onClick={() => copy("env", envLines)} className="tap text-xs font-medium text-brand-700">
              {copied === "env" ? "Copiado ✓" : "Copiar"}
            </button>
          </div>
          <button type="button" onClick={() => setCreated(null)} className="tap text-xs text-slate-500">
            Ya la he guardado
          </button>
        </div>
      )}

      {keys.length > 0 && (
        <div className="card divide-y divide-slate-100">
          {keys.map((k) => (
            <div key={k.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-sm">{k.name}</p>
                <p className="text-xs text-slate-500">
                  {k.prefix}… · creada {formatDate(k.createdAt)} · último uso {formatDate(k.lastUsedAt)}
                </p>
              </div>
              <button type="button" onClick={() => remove(k.id)} className="tap text-xs text-red-600 hover:text-red-800">
                Borrar
              </button>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={create} className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <label className="block text-xs font-medium text-slate-600 mb-1">Nombre de la clave</label>
          <input
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="tap w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="tap rounded-md bg-brand-600 text-white text-sm font-medium px-4 py-2 hover:bg-brand-700 disabled:opacity-60"
        >
          {loading ? "Creando…" : "Crear clave"}
        </button>
      </form>
      {error && <div className="text-sm text-red-600">{error}</div>}
    </div>
  );
}
