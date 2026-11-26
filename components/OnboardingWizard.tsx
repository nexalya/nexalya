"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import BrandAnalyzeButton, { type BrandAnalysisResult } from "@/components/BrandAnalyzeButton";
import { startAndWaitAiJob } from "@/lib/ai-job-client";

// Asistente de bienvenida de una cuenta nueva. Pide lo mínimo para que el
// primer plan de contenido salga bien: la marca, su Instagram (para leer
// qué le funciona), objetivo, público, competencia, tono, límites y — lo
// que más cambia el plan — cuánto puede producir de verdad y con qué
// medios. Termina generando un primer plan corto (14 días).

export type OnboardingClient = {
  id: string;
  name: string;
  sector: string;
  city: string;
  website: string;
  igHandle: string;
  instagramConnected: boolean;
  goal: string;
  targetAudience: string;
  competitors: string;
  toneOfVoice: string;
  avoidTopics: string;
  weeklyCapacity: string;
  canRecordVideo: number | null;
  onCamera: string;
  hasOwnPhotos: number | null;
};

type Step = "marca" | "instagram" | "preguntas" | "plan";
const STEPS: { key: Step; label: string }[] = [
  { key: "marca", label: "Tu marca" },
  { key: "instagram", label: "Instagram" },
  { key: "preguntas", label: "Cuéntanos" },
  { key: "plan", label: "Tu primer plan" },
];

const GOALS = [
  "Conseguir clientes, citas o reservas",
  "Vender más online",
  "Ganar seguidores y comunidad",
  "Dar a conocer la marca",
];

const EMPTY: Omit<OnboardingClient, "id" | "instagramConnected"> = {
  name: "",
  sector: "",
  city: "",
  website: "",
  igHandle: "",
  goal: "",
  targetAudience: "",
  competitors: "",
  toneOfVoice: "",
  avoidTopics: "",
  weeklyCapacity: "",
  canRecordVideo: null,
  onCamera: "",
  hasOwnPhotos: null,
};

const PLAN_MESSAGES = [
  "Analizando tu marca y tu sector…",
  "Mirando tendencias de tu sector…",
  "Revisando a tu competencia…",
  "Escribiendo los textos de cada publicación…",
  "Preparando los guiones…",
];

export default function OnboardingWizard({
  userName,
  workspaceName,
  kind,
  initialClient,
  initialStep,
  oauthEnabled,
  instagramError,
}: {
  userName: string;
  workspaceName: string;
  kind: string;
  initialClient: OnboardingClient | null;
  initialStep: Step;
  oauthEnabled: boolean;
  instagramError: string | null;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(initialStep);
  const [clientId, setClientId] = useState<string | null>(initialClient?.id ?? null);
  const [form, setForm] = useState(() => ({
    ...EMPTY,
    // En una cuenta de una sola marca, la marca suele llamarse como la cuenta.
    name: kind === "agency" ? "" : workspaceName,
    ...(initialClient ?? {}),
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [planState, setPlanState] = useState<"idle" | "running" | "done">("idle");
  const [planMsg, setPlanMsg] = useState(0);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const connected = !!initialClient?.instagramConnected;

  useEffect(() => {
    if (planState !== "running") return;
    const t = setInterval(() => setPlanMsg((m) => (m + 1) % PLAN_MESSAGES.length), 6000);
    return () => clearInterval(t);
  }, [planState]);

  async function saveBrand() {
    setError("");
    if (!form.name.trim()) return setError("Pon el nombre de la marca.");
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        sector: form.sector.trim() || null,
        city: form.city.trim() || null,
        website: form.website.trim() || null,
        igHandle: form.igHandle.trim() ? `@${form.igHandle.trim().replace(/^@/, "")}` : null,
      };
      const res = await fetch(clientId ? `/api/clients/${clientId}` : "/api/clients", {
        method: clientId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo guardar.");
      setClientId(data.id);
      setStep("instagram");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function saveAnswers() {
    setError("");
    if (!form.weeklyCapacity) return setError("Dinos cuántas publicaciones podéis preparar a la semana.");
    if (form.canRecordVideo === null) return setError("Dinos si podéis grabar vídeo.");
    setSaving(true);
    try {
      const res = await fetch(`/api/clients/${clientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: form.goal || null,
          targetAudience: form.targetAudience.trim() || null,
          competitors: form.competitors.trim() || null,
          toneOfVoice: form.toneOfVoice.trim() || null,
          avoidTopics: form.avoidTopics.trim() || null,
          weeklyCapacity: form.weeklyCapacity,
          canRecordVideo: form.canRecordVideo,
          onCamera: form.canRecordVideo ? form.onCamera.trim() || null : null,
          hasOwnPhotos: form.hasOwnPhotos,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo guardar.");
      setStep("plan");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function generatePlan() {
    setError("");
    setPlanState("running");
    try {
      await startAndWaitAiJob(`/api/clients/${clientId}/plan`, { periodDays: 14 });
      setPlanState("done");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setPlanState("idle");
    }
  }

  function applyAnalysis(a: BrandAnalysisResult) {
    setForm((f) => ({
      ...f,
      targetAudience: a.targetAudience || f.targetAudience,
      competitors: a.competitors || f.competitors,
      toneOfVoice: a.toneOfVoice || f.toneOfVoice,
      avoidTopics: a.avoidTopics || f.avoidTopics,
    }));
  }

  const input = "input";
  const label = "label";
  const stepIndex = STEPS.findIndex((s) => s.key === step);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Hola, {userName.split(" ")[0]} 👋</h1>
        <p className="text-slate-500 text-sm mt-1">
          En unos minutos tendrás tu primer calendario de contenido, hecho a medida de tu marca.
        </p>
      </div>

      <ol className="flex gap-2 text-xs" aria-label="Pasos">
        {STEPS.map((s, i) => (
          <li
            key={s.key}
            className={`flex-1 rounded-full px-3 py-1.5 text-center border ${
              i === stepIndex
                ? "bg-brand-600 border-brand-600 text-white font-medium"
                : i < stepIndex
                ? "bg-brand-50 border-brand-100 text-brand-700"
                : "bg-white border-slate-200 text-slate-400"
            }`}
          >
            {i < stepIndex ? "✓ " : `${i + 1}. `}
            {s.label}
          </li>
        ))}
      </ol>

      {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{error}</div>}

      {step === "marca" && (
        <div className="card p-6 space-y-4">
          <h2 className="font-medium">{kind === "agency" ? "Tu primera marca" : "Tu marca"}</h2>
          {kind === "agency" && (
            <p className="text-xs text-slate-500">Empieza por una de las marcas que gestionas; luego podrás añadir el resto.</p>
          )}
          <div>
            <label className={label}>Nombre</label>
            <input className={input} value={form.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={label}>Sector o actividad</label>
              <input className={input} placeholder="Ej. clínica estética, cafetería, gimnasio" value={form.sector} onChange={(e) => set("sector", e.target.value)} />
            </div>
            <div>
              <label className={label}>Ciudad o mercado</label>
              <input className={input} placeholder="Ej. Murcia, toda España, online" value={form.city} onChange={(e) => set("city", e.target.value)} />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={label}>Instagram</label>
              <input className={input} placeholder="@tumarca" value={form.igHandle} onChange={(e) => set("igHandle", e.target.value)} />
            </div>
            <div>
              <label className={label}>Web (opcional)</label>
              <input className={input} placeholder="https://" value={form.website} onChange={(e) => set("website", e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end">
            <button onClick={saveBrand} disabled={saving} className="btn-primary">
              {saving ? "Guardando…" : "Continuar"}
            </button>
          </div>
        </div>
      )}

      {step === "instagram" && (
        <div className="card p-6 space-y-4">
          <h2 className="font-medium">Conecta tu Instagram</h2>
          <p className="text-sm text-slate-600">
            Así leemos tus últimos 90 días y el plan se basa en lo que de verdad funciona en tu cuenta. Es solo
            lectura: no publicamos nada sin que tú lo apruebes.
          </p>
          {connected ? (
            <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3">✓ Instagram conectado.</p>
          ) : oauthEnabled ? (
            <>
              <a href={`/api/instagram/oauth/start?clientId=${clientId}&next=bienvenida`} className="btn-primary inline-flex">
                Conectar con Instagram
              </a>
              <p className="text-xs text-slate-500">
                Necesitas una cuenta profesional (de empresa o creador). Si es personal, se cambia gratis en Instagram:
                Configuración → Tipo de cuenta y herramientas.
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
              La conexión con Instagram estará disponible muy pronto. De momento puedes seguir: el plan se basará en tu
              sector, tu competencia y lo que nos cuentes.
            </p>
          )}
          {instagramError && (
            <p className="text-xs text-red-600">
              No se pudo conectar ({instagramError}). Comprueba que la cuenta es profesional y vuelve a intentarlo, o
              sigue sin conectar.
            </p>
          )}
          <div className="flex justify-between">
            <button onClick={() => setStep("marca")} className="btn-secondary">
              Atrás
            </button>
            <button onClick={() => setStep("preguntas")} className={connected ? "btn-primary" : "btn-secondary"}>
              {connected ? "Continuar" : "Seguir sin conectar"}
            </button>
          </div>
        </div>
      )}

      {step === "preguntas" && (
        <div className="card p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-medium">Cuéntanos un poco más</h2>
              <p className="text-xs text-slate-500 mt-0.5">Cuanto más concreto, mejor sale el plan.</p>
            </div>
            <BrandAnalyzeButton
              name={form.name}
              sector={form.sector}
              igHandle={form.igHandle}
              website={form.website}
              onResult={applyAnalysis}
            />
          </div>

          <div>
            <label className={label}>¿Qué quieres conseguir con tus redes?</label>
            <div className="grid sm:grid-cols-2 gap-2">
              {GOALS.map((g) => (
                <label
                  key={g}
                  className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm cursor-pointer ${
                    form.goal === g ? "border-brand-600 bg-brand-50" : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input type="radio" name="goal" checked={form.goal === g} onChange={() => set("goal", g)} />
                  {g}
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className={label}>¿A quién quieres llegar?</label>
            <textarea className={input} rows={2} placeholder="Ej. mujeres de 30-50 años de Murcia que cuidan su piel" value={form.targetAudience} onChange={(e) => set("targetAudience", e.target.value)} />
          </div>
          <div>
            <label className={label}>Tu competencia (2-3 marcas o @)</label>
            <input className={input} placeholder="Si lo dejas vacío, la IA buscará competidores de tu zona" value={form.competitors} onChange={(e) => set("competitors", e.target.value)} />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={label}>¿Cómo habla tu marca?</label>
              <input className={input} placeholder="Ej. cercano, con humor, profesional" value={form.toneOfVoice} onChange={(e) => set("toneOfVoice", e.target.value)} />
            </div>
            <div>
              <label className={label}>¿Qué no se puede decir o prometer?</label>
              <input className={input} placeholder="Ej. precios, resultados garantizados" value={form.avoidTopics} onChange={(e) => set("avoidTopics", e.target.value)} />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-4">
            <p className="text-sm font-medium text-slate-700">Lo que podéis preparar de verdad</p>
            <div>
              <label className={label}>Publicaciones a la semana que podéis preparar</label>
              <div className="flex flex-wrap gap-2">
                {[
                  ["1-2", "1 o 2"],
                  ["3-4", "3 o 4"],
                  ["5+", "5 o más"],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => set("weeklyCapacity", v)}
                    className={`rounded-full border px-4 py-1.5 text-sm ${
                      form.weeklyCapacity === v ? "bg-brand-600 border-brand-600 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <YesNo label="¿Podéis grabar vídeo (reels)?" value={form.canRecordVideo} onChange={(v) => set("canRecordVideo", v)} />
            {form.canRecordVideo === 1 && (
              <div>
                <label className={label}>¿Quién puede salir a cámara?</label>
                <input className={input} placeholder="Ej. la dueña, el equipo, nadie (solo producto)" value={form.onCamera} onChange={(e) => set("onCamera", e.target.value)} />
              </div>
            )}
            <YesNo label="¿Tenéis fotos propias del negocio o del producto?" value={form.hasOwnPhotos} onChange={(v) => set("hasOwnPhotos", v)} />
          </div>

          <div className="flex justify-between">
            <button onClick={() => setStep("instagram")} className="btn-secondary">
              Atrás
            </button>
            <button onClick={saveAnswers} disabled={saving} className="btn-primary">
              {saving ? "Guardando…" : "Continuar"}
            </button>
          </div>
        </div>
      )}

      {step === "plan" && (
        <div className="card p-6 space-y-4">
          <h2 className="font-medium">Tu primer plan</h2>
          {planState === "done" ? (
            <>
              <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                ✓ ¡Listo! Tienes las próximas 2 semanas planificadas, con el texto y el guion de cada publicación.
              </p>
              <div className="flex flex-wrap gap-2">
                <Link href={`/clients/${clientId}/plan`} className="btn-primary">
                  Ver mi plan
                </Link>
                <Link href={`/clients/${clientId}`} className="btn-secondary">
                  Ver el calendario
                </Link>
              </div>
            </>
          ) : planState === "running" ? (
            <div className="space-y-3">
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full w-1/3 bg-brand-500 rounded-full animate-pulse" />
              </div>
              <p className="text-sm text-slate-600">{PLAN_MESSAGES[planMsg]}</p>
              <p className="text-xs text-slate-400">Tarda unos minutos. Puedes dejar esta pestaña abierta y volver luego.</p>
            </div>
          ) : (
            <>
              <p className="text-sm text-slate-600">
                Vamos a preparar las próximas 2 semanas: qué publicar cada día, el texto de cada publicación, el guion
                para grabar o diseñar y las stories de apoyo.
              </p>
              <div className="flex flex-wrap justify-between gap-2">
                <button onClick={() => setStep("preguntas")} className="btn-secondary">
                  Atrás
                </button>
                <div className="flex gap-2">
                  <Link href="/dashboard" className="btn-secondary">
                    Más tarde
                  </Link>
                  <button onClick={generatePlan} className="btn-primary">
                    Crear mi primer plan
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function YesNo({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number) => void }) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex gap-2">
        {[
          [1, "Sí"],
          [0, "No"],
        ].map(([v, l]) => (
          <button
            key={l}
            type="button"
            onClick={() => onChange(v as number)}
            className={`rounded-full border px-4 py-1.5 text-sm ${
              value === v ? "bg-brand-600 border-brand-600 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
