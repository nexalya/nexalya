"use client";

import { useState } from "react";
import { HOUR_BANDS, WEEKDAY_SHORT, type BestTimes } from "@/lib/best-times";

// Mapa de cuándo publicar, con los datos de la PROPIA cuenta: rendimiento
// medio (1× = la media de la cuenta) de lo publicado en cada día y franja
// de los últimos 90 días. Una sola tonalidad (petróleo): más oscuro = mejor.

const BAND_HOURS = ["antes de 12 h", "12–16 h", "16–20 h", "desde 20 h"];

function shade(score: number): { bg: string; fg: string } {
  // 0,5× → muy claro · 1,5× o más → petróleo intenso
  const t = Math.max(0, Math.min(1, (score - 0.5) / 1));
  const light = [232, 238, 238];
  const dark = [0, 64, 66];
  const c = light.map((l, i) => Math.round(l + (dark[i] - l) * t));
  return { bg: `rgb(${c.join(",")})`, fg: t > 0.55 ? "#ffffff" : "#0f172a" };
}

export default function BestTimesPanel({ clients }: { clients: { id: string; name: string; bestTimes: BestTimes | null }[] }) {
  const [selected, setSelected] = useState(clients[0]?.id ?? "");
  const current = clients.find((c) => c.id === selected) ?? clients[0];
  const bt = current?.bestTimes ?? null;

  return (
    <section className="card space-y-4 p-5" aria-label="Mejor momento para publicar">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Mejor momento para publicar</h2>
          <p className="mt-0.5 text-xs text-ink-3">Rendimiento medio por día y franja · 1× = la media de la cuenta</p>
        </div>
        {clients.length > 1 && (
          <select className="input w-auto rounded-full py-1.5 text-[13px]" value={selected} onChange={(e) => setSelected(e.target.value)} aria-label="Marca">
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {!bt ? (
        <p className="text-sm text-ink-3">
          {clients.length === 0
            ? "Conecta Instagram para ver cuándo te funciona mejor publicar."
            : "Hacen falta unas cuantas publicaciones más con métricas para calcularlo."}
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="text-[11px] border-separate" style={{ borderSpacing: 3 }}>
              <thead>
                <tr>
                  <th />
                  {WEEKDAY_SHORT.map((d) => (
                    <th key={d} className="font-medium text-slate-500 w-10 text-center">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {HOUR_BANDS.map((b, bi) => (
                  <tr key={b}>
                    <th className="whitespace-nowrap pr-3 text-left font-medium text-ink-2">
                      {b}
                      <span className="block font-normal text-ink-3">{BAND_HOURS[bi]}</span>
                    </th>
                    {bt.cells.map((row, wi) => {
                      const c = row[bi];
                      if (!c) return <td key={wi} className="h-9 w-11 rounded-lg bg-canvas/70" title="Sin publicaciones" />;
                      const s = shade(c.score);
                      return (
                        <td
                          key={wi}
                          className="h-9 w-11 rounded-lg text-center tabular-nums"
                          style={{ background: s.bg, color: s.fg }}
                          title={`${c.score.toLocaleString("es-ES", { maximumFractionDigits: 1 })}× la media · ${c.n} publicación${c.n === 1 ? "" : "es"}`}
                        >
                          {c.score.toLocaleString("es-ES", { maximumFractionDigits: 1 })}×
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-ink-2">
            {bt.best ? (
              <>
                <span className="font-semibold text-ink">Mejor hueco:</span> {bt.best}.
              </>
            ) : (
              "Todavía no hay un hueco con suficientes publicaciones para recomendarlo."
            )}{" "}
            <span className="text-ink-3">Basado en {bt.sample} publicaciones de los últimos 90 días; 1× = la media de la cuenta.</span>
          </p>
        </>
      )}
    </section>
  );
}
