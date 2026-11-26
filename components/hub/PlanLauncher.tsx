"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { startAndWaitAiJob } from "@/lib/ai-job-client";
import { IconSpark } from "@/components/ui/icons";

// Crear un plan nuevo desde el menú "Plan de contenido IA": marca,
// duración y fecha de inicio. Se genera en segundo plano (unos minutos).

const DURATIONS = [
  { days: 7, label: "1 semana" },
  { days: 14, label: "2 semanas" },
  { days: 30, label: "1 mes" },
];
const MESSAGES = ["Leyendo lo que funciona en la cuenta…", "Mirando tendencias del sector…", "Revisando la competencia…", "Escribiendo textos y guiones…"];

export default function PlanLauncher({
  brands,
  initialBrand,
  aiBlocked,
}: {
  brands: { id: string; name: string; suggestedStart: string }[];
  initialBrand?: string;
  aiBlocked: string | null;
}) {
  const router = useRouter();
  const [brand, setBrand] = useState(initialBrand && brands.some((b) => b.id === initialBrand) ? initialBrand : brands[0]?.id ?? "");
  const current = brands.find((b) => b.id === brand);
  const [days, setDays] = useState(14);
  const [start, setStart] = useState(current?.suggestedStart ?? "");
  const [state, setState] = useState<"idle" | "running" | "done">("idle");
  const [msg, setMsg] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => setStart(current?.suggestedStart ?? ""), [current?.suggestedStart]);
  useEffect(() => {
    if (state !== "running") return;
    const t = setInterval(() => setMsg((m) => (m + 1) % MESSAGES.length), 6000);
    return () => clearInterval(t);
  }, [state]);

  async function generate() {
    setError("");
    setState("running");
    try {
      await startAndWaitAiJob(`/api/clients/${brand}/plan`, { periodDays: days, startDate: start || undefined });
      setState("done");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setState("idle");
    }
  }

  if (brands.length === 0) return null;

  return (
    <section className="card p-5" aria-label="Crear un plan nuevo">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-accent-300">
          <IconSpark size={17} />
        </span>
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Crear un plan nuevo</h2>
          <p className="text-xs text-ink-3">Con lo que funciona en su Instagram, su capacidad real y las tendencias del sector.</p>
        </div>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1.2fr)_auto_minmax(0,0.8fr)_auto] md:items-end">
        <div>
          <label className="label" htmlFor="plan-brand">Marca</label>
          <select id="plan-brand" className="input" value={brand} onChange={(e) => setBrand(e.target.value)} disabled={state === "running"}>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className="label">Duración</span>
          <div className="seg">
            {DURATIONS.map((d) => (
              <button
                key={d.days}
                type="button"
                onClick={() => setDays(d.days)}
                disabled={state === "running"}
                className={`seg-item text-[13px] ${days === d.days ? "seg-item-active" : ""}`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="plan-start">Empieza el</label>
          <input id="plan-start" type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} disabled={state === "running"} />
        </div>
        <button type="button" onClick={generate} disabled={!brand || state === "running" || !!aiBlocked} className="btn-primary h-10 whitespace-nowrap">
          {state === "running" ? "Creando…" : "Crear plan"}
        </button>
      </div>
      <p className="mt-2 text-[11px] text-ink-3">La fecha propuesta es el día siguiente a lo último que ya tiene programado, para no solaparse.</p>

      {aiBlocked && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{aiBlocked}</p>}
      {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {state === "running" && (
        <div className="mt-4 space-y-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-canvas">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-brand-500" />
          </div>
          <p className="text-sm text-ink-2">{MESSAGES[msg]} <span className="text-ink-3">Tarda unos minutos; puedes seguir en otra pestaña.</span></p>
        </div>
      )}
      {state === "done" && (
        <p className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Plan creado.
          <Link href={`/clients/${brand}/plan`} className="font-medium underline underline-offset-2">
            Ver el plan de {current?.name}
          </Link>
        </p>
      )}
    </section>
  );
}
