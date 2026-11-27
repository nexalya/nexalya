"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ClientHealth } from "@/lib/dashboard";

// Tendencias de las últimas 12 semanas de una marca: una sola serie y un
// solo eje (alcance medio, interacciones o seguidores), con la cápsula para
// cambiar de métrica y cruceta + etiqueta al pasar el ratón.

type Metric = "reach" | "interactions" | "followers";
const METRICS: { key: Metric; label: string; unit: string }[] = [
  { key: "reach", label: "Alcance", unit: "alcance medio por publicación" },
  { key: "interactions", label: "Interacciones", unit: "interacciones" },
  { key: "followers", label: "Seguidores", unit: "seguidores" },
];

const fmt = (v: number) => v.toLocaleString("es-ES", { maximumFractionDigits: 0 });
const compact = (v: number) =>
  Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("es-ES", { maximumFractionDigits: 1 })}k` : fmt(v);

export default function TrendsPanel({ clients }: { clients: Pick<ClientHealth, "id" | "name" | "weeks" | "connected">[] }) {
  const usable = clients.filter((c) => c.connected);
  const [clientId, setClientId] = useState(usable[0]?.id ?? "");
  const [metric, setMetric] = useState<Metric>("reach");
  const [hover, setHover] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const client = usable.find((c) => c.id === clientId) ?? usable[0];
  const points = useMemo(() => (client ? client.weeks.map((w) => ({ label: w.label, v: w[metric] })) : []), [client, metric]);
  const values = points.map((p) => p.v).filter((v): v is number => v !== null);
  const H = 220;
  const pad = { t: 16, r: 12, b: 26, l: 44 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 1;
  const lo = metric === "followers" ? min - (max - min || 1) * 0.25 : 0;
  const hi = max + (max - lo || 1) * 0.12;
  const x = (i: number) => pad.l + (iw * i) / Math.max(points.length - 1, 1);
  const y = (v: number) => pad.t + ih - ((v - lo) / (hi - lo || 1)) * ih;

  // Curva suave (Catmull-Rom → Bézier) que se corta en las semanas sin dato.
  // Las semanas sin dato (p. ej. seguidores antes de empezar el registro
  // diario) cortan la línea; nunca quedan tramos vacíos (rompían la página).
  const segments: { i: number; v: number }[][] = [];
  let open = false;
  points.forEach((p, i) => {
    if (p.v === null) {
      open = false;
      return;
    }
    if (!open) segments.push([]);
    open = true;
    segments[segments.length - 1].push({ i, v: p.v });
  });
  const pathOf = (seg: { i: number; v: number }[]) => {
    if (seg.length === 1) return `M${x(seg[0].i)},${y(seg[0].v)}`;
    let d = `M${x(seg[0].i)},${y(seg[0].v)}`;
    for (let k = 0; k < seg.length - 1; k++) {
      const p0 = seg[k - 1] ?? seg[k];
      const p1 = seg[k];
      const p2 = seg[k + 1];
      const p3 = seg[k + 2] ?? p2;
      const c1x = x(p1.i) + (x(p2.i) - x(p0.i)) / 6;
      const c1y = y(p1.v) + (y(p2.v) - y(p0.v)) / 6;
      const c2x = x(p2.i) - (x(p3.i) - x(p1.i)) / 6;
      const c2y = y(p2.v) - (y(p3.v) - y(p1.v)) / 6;
      d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${x(p2.i).toFixed(1)},${y(p2.v).toFixed(1)}`;
    }
    return d;
  };
  const ticks = [lo, lo + (hi - lo) / 2, hi];
  const last = [...points].reverse().find((p) => p.v !== null);
  const first = points.find((p) => p.v !== null);
  const change = last?.v && first?.v ? last.v / first.v - 1 : null;
  const m = METRICS.find((mm) => mm.key === metric)!;
  const hovered = hover !== null ? points[hover] : null;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - pad.l) / iw) * (points.length - 1));
    setHover(i >= 0 && i < points.length ? i : null);
  }

  return (
    <section className="card p-5" aria-label="Tendencias">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Tendencias</h2>
          <p className="mt-0.5 text-xs text-ink-3">Últimas 12 semanas · {m.unit}</p>
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {usable.length > 1 && (
            <select
              className="input w-auto rounded-full py-1.5 text-[13px]"
              value={client?.id}
              onChange={(e) => setClientId(e.target.value)}
              aria-label="Marca"
            >
              {usable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <div className="seg max-w-full overflow-x-auto" role="tablist" aria-label="Métrica">
            {METRICS.map((mm) => (
              <button
                key={mm.key}
                role="tab"
                aria-selected={metric === mm.key}
                onClick={() => setMetric(mm.key)}
                className={`seg-item px-3 text-[13px] ${metric === mm.key ? "seg-item-active" : ""}`}
              >
                {mm.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-baseline gap-3">
        <span className="text-[32px] font-semibold leading-none tracking-tight text-ink tabular-nums">
          {hovered?.v != null ? fmt(hovered.v) : last?.v != null ? fmt(last.v) : "—"}
        </span>
        {hovered ? (
          <span className="text-xs text-ink-3">semana del {hovered.label}</span>
        ) : change !== null ? (
          <span className={`text-xs font-medium ${change >= 0 ? "text-emerald-700" : "text-red-700"}`}>
            {change >= 0 ? "+" : "−"}
            {Math.abs(Math.round(change * 100))} % en 12 semanas
          </span>
        ) : null}
      </div>

      <div ref={boxRef} className="mt-3">
        {!client || values.length < 2 ? (
          <div className="flex h-[180px] items-center justify-center rounded-2xl bg-canvas/60 text-sm text-ink-3">
            {usable.length === 0 ? "Conecta Instagram para ver la evolución." : "Aún no hay datos suficientes."}
          </div>
        ) : (
          <svg
            width={W}
            height={H}
            viewBox={`0 0 ${W} ${H}`}
            className="block max-w-full touch-none select-none"
            role="img"
            aria-label={`${m.label} de ${client.name} en las últimas 12 semanas`}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          >
            <defs>
              <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#004042" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#004042" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((t, k) => (
              <g key={k}>
                <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#D9DFDD" strokeDasharray={k === 0 ? undefined : "3 4"} />
                <text x={pad.l - 8} y={y(t) + 3.5} textAnchor="end" fontSize={11} fill="#7A8786">
                  {compact(t)}
                </text>
              </g>
            ))}
            {points.map((p, i) =>
              i % 2 === 1 || i === points.length - 1 ? (
                <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize={11} fill="#7A8786">
                  {i === points.length - 1 ? "Hoy" : p.label}
                </text>
              ) : null
            )}
            {segments
              .filter((sg) => sg.length > 1)
              .map((sg, k) => (
                <path
                  key={`a${k}`}
                  d={`${pathOf(sg)} L${x(sg[sg.length - 1].i)},${pad.t + ih} L${x(sg[0].i)},${pad.t + ih} Z`}
                  fill="url(#trend-fill)"
                />
              ))}
            {segments.map((sg, k) => (
              <path key={k} d={pathOf(sg)} fill="none" stroke="#004042" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />
            ))}
            {hover !== null && (
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="#004042" strokeOpacity={0.25} />
            )}
            {points.map((p, i) =>
              p.v !== null && (hover === i || i === points.length - 1) ? (
                <circle key={i} cx={x(i)} cy={y(p.v)} r={hover === i ? 5 : 4} fill="#004042" stroke="#fff" strokeWidth={2.5} />
              ) : null
            )}
          </svg>
        )}
      </div>
    </section>
  );
}
