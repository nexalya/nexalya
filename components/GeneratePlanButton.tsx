"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { startAndWaitAiJob } from "@/lib/ai-job-client";

export default function GeneratePlanButton({ clientId, label }: { clientId: string; label?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      // La generación va en segundo plano (tarda varios minutos); aquí solo
      // se espera a que termine para recargar.
      await startAndWaitAiJob(`/api/clients/${clientId}/plan`, {});
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <button onClick={handleGenerate} disabled={loading} className="btn-primary">
        {loading ? "Investigando tendencias y escribiendo el plan… (unos minutos; puedes seguir en otra pestaña)" : label || "Generar / actualizar plan"}
      </button>
      {error && (
        <div className="mt-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 max-w-xl whitespace-pre-wrap">
          {error}
        </div>
      )}
    </div>
  );
}
