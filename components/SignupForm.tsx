"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const KINDS = [
  { value: "brand", label: "Mi negocio o marca", hint: "Una sola marca" },
  { value: "agency", label: "Gestiono varias marcas", hint: "Agencia o community manager" },
  { value: "community", label: "Una comunidad", hint: "Asociación, club, creador…" },
];

export default function SignupForm({ needsCode }: { needsCode: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    workspaceName: "",
    kind: "brand",
    code: "",
    acceptTerms: false,
  });
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "No se pudo crear la cuenta.");
      router.push("/bienvenida");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const input = "tap w-full rounded-md border border-slate-300 px-3 py-2 text-sm";
  const label = "block text-xs font-medium text-slate-600 mb-1";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-md px-3 py-2">{error}</div>}

      <fieldset>
        <legend className={label}>¿Para qué vas a usar Nexalya?</legend>
        <div className="grid gap-2">
          {KINDS.map((k) => (
            <label
              key={k.value}
              className={`flex items-center gap-3 rounded-md border px-3 py-2 cursor-pointer text-sm ${
                form.kind === k.value ? "border-brand-600 bg-brand-50" : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <input type="radio" name="kind" value={k.value} checked={form.kind === k.value} onChange={() => set("kind", k.value)} />
              <span>
                <span className="font-medium text-slate-800">{k.label}</span>
                <span className="block text-xs text-slate-500">{k.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label className={label}>{form.kind === "agency" ? "Nombre de tu agencia o estudio" : form.kind === "community" ? "Nombre de la comunidad" : "Nombre de tu negocio o marca"}</label>
        <input required value={form.workspaceName} onChange={(e) => set("workspaceName", e.target.value)} className={input} />
      </div>
      <div>
        <label className={label}>Tu nombre</label>
        <input required autoComplete="name" value={form.name} onChange={(e) => set("name", e.target.value)} className={input} />
      </div>
      <div>
        <label className={label}>Email</label>
        <input type="email" required autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} className={input} />
      </div>
      <div>
        <label className={label}>Contraseña (mínimo 8 caracteres)</label>
        <input
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={form.password}
          onChange={(e) => set("password", e.target.value)}
          className={input}
        />
      </div>
      {needsCode && (
        <div>
          <label className={label}>Código de acceso a la beta</label>
          <input required value={form.code} onChange={(e) => set("code", e.target.value)} className={input} />
        </div>
      )}
      <label className="flex items-start gap-2 text-xs text-slate-600">
        <input type="checkbox" required checked={form.acceptTerms} onChange={(e) => set("acceptTerms", e.target.checked)} className="mt-0.5" />
        <span>
          He leído y acepto la{" "}
          <Link href="/privacidad" target="_blank" className="text-brand-600 hover:underline">
            política de privacidad
          </Link>
          .
        </span>
      </label>
      <button
        type="submit"
        disabled={loading}
        className="tap w-full rounded-md bg-brand-600 text-white text-sm font-medium py-2 hover:bg-brand-700 disabled:opacity-60"
      >
        {loading ? "Creando tu cuenta…" : "Crear cuenta"}
      </button>
    </form>
  );
}
