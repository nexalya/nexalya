"use client";

import { useMemo, useState } from "react";
import { IconCheck } from "@/components/ui/icons";

// Lista de piezas que el cliente aprueba desde su enlace (/aprobar/<token>).
// Cada decisión va a /api/aprobar/<token>/<id>; la página no necesita sesión.

export interface ApprovalPiece {
  id: string;
  formatLabel: string;
  isStory: boolean;
  when: string;
  caption: string;
  media: { key: string; kind: "image" | "video"; thumbKey: string | null }[];
  approval: "PENDING" | "CHANGES" | "APPROVED";
  note: string | null;
}

async function decide(token: string, id: string, decision: "APPROVED" | "CHANGES", note?: string) {
  const res = await fetch(`/api/aprobar/${encodeURIComponent(token)}/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision, note }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "No se pudo guardar. Inténtalo de nuevo.");
}

function Media({ piece }: { piece: ApprovalPiece }) {
  const aspect = piece.isStory ? "aspect-[9/16]" : "aspect-[4/5]";
  if (!piece.media.length) {
    return (
      <div className={`${aspect} w-full ${piece.isStory ? "max-w-[260px] mx-auto" : ""} rounded-lg bg-slate-100 grid place-items-center text-xs text-slate-400`}>
        Sin archivo
      </div>
    );
  }
  return (
    <div className={`flex gap-2 overflow-x-auto snap-x snap-mandatory rounded-lg ${piece.isStory ? "w-full max-w-[260px] mx-auto" : ""}`}>
      {piece.media.map((m) => (
        <div key={m.key} className={`${aspect} w-full flex-shrink-0 snap-center overflow-hidden rounded-lg bg-slate-100`}>
          {m.kind === "video" ? (
            <video
              src={`/api/media/${m.key}`}
              poster={m.thumbKey ? `/api/media/${m.thumbKey}` : undefined}
              controls
              playsInline
              preload="metadata"
              className="h-full w-full object-cover"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/media/${m.key}`} alt="" loading="lazy" className="h-full w-full object-cover" />
          )}
        </div>
      ))}
    </div>
  );
}

function Card({ token, piece, onChange }: { token: string; piece: ApprovalPiece; onChange: (p: ApprovalPiece) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");

  async function run(decision: "APPROVED" | "CHANGES") {
    setBusy(true);
    setError("");
    try {
      await decide(token, piece.id, decision, decision === "CHANGES" ? note : undefined);
      onChange({ ...piece, approval: decision, note: decision === "CHANGES" ? note.trim() || null : null });
      setAsking(false);
      setNote("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const badge =
    piece.approval === "APPROVED"
      ? { text: "Aprobada", cls: "bg-emerald-50 text-emerald-700" }
      : piece.approval === "CHANGES"
        ? { text: "Cambios pedidos", cls: "bg-orange-50 text-orange-700" }
        : { text: "Pendiente", cls: "bg-violet-50 text-violet-700" };

  return (
    <li className="card p-3 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-slate-500">{piece.formatLabel}</p>
          <p className="text-sm font-medium text-slate-800">{piece.when}</p>
        </div>
        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${badge.cls}`}>{badge.text}</span>
      </div>
      <Media piece={piece} />
      {piece.caption && <p className="text-sm text-slate-700 whitespace-pre-line line-clamp-6">{piece.caption}</p>}
      {piece.approval === "CHANGES" && piece.note && (
        <p className="text-xs text-orange-800 bg-orange-50 rounded-md px-2 py-1.5">{piece.note}</p>
      )}

      {asking ? (
        <div className="space-y-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={3}
            autoFocus
            placeholder="¿Qué cambiarías? (texto, imagen, fecha…)"
            className="input text-sm"
          />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => run("CHANGES")} className="btn-primary text-sm flex-1">
              Enviar cambios
            </button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className="btn-secondary text-sm">
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-auto flex gap-2">
          {piece.approval !== "APPROVED" && (
            <button type="button" disabled={busy} onClick={() => run("APPROVED")} className="btn-primary text-sm flex-1 inline-flex items-center justify-center gap-1.5">
              <IconCheck size={15} /> Aprobar
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => setAsking(true)} className="btn-secondary text-sm flex-1">
            Pedir cambios
          </button>
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </li>
  );
}

export default function ApprovalBoard({ token, pieces: initial }: { token: string; pieces: ApprovalPiece[] }) {
  const [pieces, setPieces] = useState(initial);
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const [bulkError, setBulkError] = useState("");

  const pending = useMemo(() => pieces.filter((p) => p.approval === "PENDING"), [pieces]);
  const toReview = pieces.filter((p) => p.approval !== "APPROVED");
  const approved = pieces.filter((p) => p.approval === "APPROVED");
  const update = (p: ApprovalPiece) => setPieces((all) => all.map((x) => (x.id === p.id ? p : x)));

  async function approveAll() {
    if (!window.confirm(`¿Aprobar las ${pending.length} piezas pendientes? Se publicarán en su fecha.`)) return;
    setBulkError("");
    setBulk({ done: 0, total: pending.length });
    const failed: string[] = [];
    for (const [n, p] of pending.entries()) {
      try {
        await decide(token, p.id, "APPROVED");
        update({ ...p, approval: "APPROVED", note: null });
      } catch (err) {
        failed.push(`${p.when}: ${(err as Error).message}`);
      }
      setBulk({ done: n + 1, total: pending.length });
    }
    setBulk(null);
    if (failed.length) setBulkError(`No se pudieron aprobar ${failed.length}: ${failed.join(" · ")}`);
  }

  if (!pieces.length) {
    return (
      <div className="card p-8 text-center space-y-1">
        <p className="font-medium text-slate-800">No hay nada pendiente de aprobar</p>
        <p className="text-sm text-slate-500">Cuando tu agencia suba contenido nuevo aparecerá aquí, en este mismo enlace.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Por revisar ({toReview.length})</h2>
            <p className="text-sm text-slate-500">Revisa cada pieza y pulsa «Aprobar» o «Pedir cambios». Solo se publica lo que apruebes.</p>
          </div>
          {pending.length > 1 && (
            <button type="button" disabled={!!bulk} onClick={approveAll} className="btn bg-white text-ink shadow-sheet hover:bg-slate-50 whitespace-nowrap">
              {bulk ? `Aprobando ${bulk.done} de ${bulk.total}…` : `Aprobar las ${pending.length} pendientes`}
            </button>
          )}
        </div>
        {bulkError && <p className="text-sm text-red-600">{bulkError}</p>}
        {toReview.length ? (
          <ul className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {toReview.map((p) => (
              <Card key={p.id} token={token} piece={p} onChange={update} />
            ))}
          </ul>
        ) : (
          <p className="card p-5 text-sm text-emerald-700 inline-flex items-center gap-2">
            <IconCheck size={16} /> Todo revisado. ¡Gracias!
          </p>
        )}
      </section>

      {approved.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Ya aprobadas ({approved.length})</h2>
            <p className="text-sm text-slate-500">Saldrán en su fecha. Si quieres cambiar algo, aún puedes pedirlo.</p>
          </div>
          <ul className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {approved.map((p) => (
              <Card key={p.id} token={token} piece={p} onChange={update} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
