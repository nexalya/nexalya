"use client";

import Link from "next/link";
import { useState } from "react";
import type { ClientHealth } from "@/lib/dashboard";
import ReportLinkButton from "@/components/dashboard/ReportLinkButton";
import { IconArrowDown, IconArrowUp, IconExternal, IconInstagram } from "@/components/ui/icons";

// La hoja en petróleo del dashboard: el Instagram de una marca de un
// vistazo (seguidores, interacciones del mes y sus mejores publicaciones).
// Es la pieza de marca del panel; el verde de acento solo marca lo que sube.

const n = (v: number | null) => (v === null ? "—" : v.toLocaleString("es-ES"));

function Change({ v, label }: { v: number | null; label: string }) {
  if (v === null) return null;
  const up = v >= 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${up ? "text-accent-300" : "text-red-300"}`}>
      {up ? <IconArrowUp size={13} /> : <IconArrowDown size={13} />}
      {up ? "+" : "−"}
      {Math.abs(v).toLocaleString("es-ES")}
      <span className="ml-1 font-normal text-white/50">{label}</span>
    </span>
  );
}

export default function InstagramCard({ clients, reportsEnabled }: { clients: ClientHealth[]; reportsEnabled: boolean }) {
  const usable = clients.filter((c) => c.connected);
  const [id, setId] = useState(usable[0]?.id ?? "");
  const c = usable.find((x) => x.id === id) ?? usable[0];

  if (!c) {
    const first = clients[0];
    return (
      <section className="rounded-sheet bg-brand-600 p-5 text-white shadow-sheet">
        <div className="flex items-center gap-2 text-sm font-medium text-white/80">
          <IconInstagram size={18} /> Instagram
        </div>
        <p className="mt-4 text-[15px] leading-snug">Conecta Instagram para ver aquí seguidores, interacciones y lo que mejor te funciona.</p>
        {first && (
          <Link href={`/clients/${first.id}`} className="btn mt-4 bg-white text-brand-700 hover:bg-white/90">
            Conectar
          </Link>
        )}
      </section>
    );
  }

  const i = c.interactions30d;
  return (
    <section className="rounded-sheet bg-brand-600 p-5 text-white shadow-sheet" aria-label={`Instagram de ${c.name}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {c.pictureUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.pictureUrl} alt="" className="h-8 w-8 rounded-full border border-white/20 object-cover" />
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10">
              <IconInstagram size={16} />
            </span>
          )}
          {usable.length > 1 ? (
            <select
              value={c.id}
              onChange={(e) => setId(e.target.value)}
              aria-label="Marca"
              className="tap min-w-0 truncate rounded-full border-0 bg-white/10 py-1 pl-3 pr-7 text-sm font-medium text-white focus:ring-2 focus:ring-white/30 [&>option]:text-ink"
            >
              {usable.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="truncate text-sm font-medium">{c.name}</span>
          )}
        </div>
        <span className="flex items-center gap-1.5 text-[11px] text-white/60">
          <span className="h-1.5 w-1.5 rounded-full bg-accent-500" aria-hidden />
          30 días
        </span>
      </div>

      <div className="mt-5 rounded-2xl bg-white/[0.07] p-4">
        <div className="text-xs text-white/60">Seguidores</div>
        <div className="mt-1 text-[30px] font-semibold leading-none tracking-tight tabular-nums">{n(c.followers)}</div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          <Change v={c.followers7d} label="7 días" />
          <Change v={c.followers30d} label="30 días" />
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        {[
          ["Me gusta", i.likes],
          ["Comentarios", i.comments],
          ["Guardados", i.saves],
          ["Compartidos", i.shares],
        ].map(([label, v]) => (
          <div key={label as string} className="rounded-2xl bg-white/[0.07] px-4 py-3">
            <div className="text-[11px] text-white/60">{label}</div>
            <div className="mt-0.5 text-lg font-semibold tabular-nums">{(v as number).toLocaleString("es-ES")}</div>
          </div>
        ))}
      </div>

      {c.topPosts.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 text-xs text-white/60">Más alcance del mes</div>
          <div className="grid grid-cols-4 gap-1.5">
            {c.topPosts.map((p) => (
              <a
                key={p.id}
                href={p.permalink ?? undefined}
                target="_blank"
                rel="noreferrer"
                title={`${p.title} · alcance ${n(p.reach)}`}
                className="group relative block aspect-square overflow-hidden rounded-xl bg-white/10"
              >
                <span className="absolute inset-0 flex items-center justify-center text-[10px] text-white/45">{p.formatLabel}</span>
                {p.thumb && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.thumb}
                    alt=""
                    onError={(e) => (e.currentTarget.style.visibility = "hidden")}
                    className="relative h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-1.5 pb-1 pt-4 text-[10px] font-medium tabular-nums">
                  {n(p.reach)}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
        <Link href={`/clients/${c.id}/metrics`} className="tap inline-flex items-center gap-1.5 text-sm font-medium text-white hover:text-accent-200">
          Ver métricas <IconExternal size={14} />
        </Link>
        {reportsEnabled && (
          <span className="[&_button]:bg-white/10 [&_button]:text-white [&_button:hover]:bg-white/20">
            <ReportLinkButton clientId={c.id} compact />
          </span>
        )}
      </div>
    </section>
  );
}
