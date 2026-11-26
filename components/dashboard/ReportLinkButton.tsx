"use client";

import { useState } from "react";
import { IconCheck } from "@/components/ui/icons";

// Genera y copia el enlace del informe mensual del cliente (ver
// lib/report-link.ts), para enviárselo por WhatsApp o email.
export default function ReportLinkButton({ clientId, compact = false }: { clientId: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  async function generate(period: "current" | "previous") {
    setLoading(true);
    setError("");
    setCopied(false);
    try {
      const res = await fetch(`/api/clients/${clientId}/report-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period }),
      });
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
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="btn-secondary text-xs px-3 py-1.5 whitespace-nowrap"
        aria-expanded={open}
      >
        {compact ? "Informe" : "Informe para el cliente"}
      </button>
      {open && (
        <span className="absolute right-0 z-20 mt-1 w-72 card p-3 shadow-lg block space-y-2 text-left">
          <span className="block text-xs text-slate-600">Enlace con el informe de Instagram para enviárselo al cliente. Caduca en 90 días.</span>
          <span className="flex gap-1.5">
            <button type="button" disabled={loading} onClick={() => generate("current")} className="btn-secondary text-xs px-2 py-1 flex-1">
              Este mes
            </button>
            <button type="button" disabled={loading} onClick={() => generate("previous")} className="btn-secondary text-xs px-2 py-1 flex-1">
              Mes anterior
            </button>
          </span>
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
