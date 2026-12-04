"use client";

import { useState } from "react";
import { IconCheck } from "@/components/ui/icons";

// Genera y copia el enlace de aprobación del cliente (ver
// lib/approval-link.ts): una página sin cuenta donde ve solo sus piezas
// pendientes y las aprueba o pide cambios.
export default function ApprovalLinkButton({ clientId }: { clientId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  async function generate() {
    setLoading(true);
    setError("");
    setCopied(false);
    try {
      const res = await fetch(`/api/clients/${clientId}/approval-link`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo crear el enlace.");
      setUrl(data.url);
      try {
        await navigator.clipboard.writeText(data.url);
        setCopied(true);
      } catch {
        // sin permiso de portapapeles: el enlace queda visible
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <span className="relative inline-block text-left">
      <button type="button" onClick={() => setOpen((o) => !o)} className="btn-secondary whitespace-nowrap" aria-expanded={open}>
        Enlace para aprobar
      </button>
      {open && (
        <span className="absolute right-0 z-20 mt-1 w-72 card p-3 shadow-lg block space-y-2 text-left">
          <span className="block text-xs text-slate-600">
            El cliente ve sus piezas pendientes y pulsa «Aprobar» o «Pedir cambios», sin crear cuenta. Caduca en 30 días.
          </span>
          <button type="button" disabled={loading} onClick={generate} className="btn-secondary text-xs px-2 py-1 w-full">
            {loading ? "Creando…" : url ? "Crear otro enlace" : "Crear y copiar enlace"}
          </button>
          {url && (
            <span className="block space-y-1">
              <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="input text-[11px] py-1" />
              <span className="flex justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 text-emerald-700">{copied && (<><IconCheck size={13} /> Copiado</>)}</span>
                <a href={url} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">
                  Abrir
                </a>
              </span>
            </span>
          )}
          {error && <span className="block text-xs text-red-600">{error}</span>}
        </span>
      )}
    </span>
  );
}
