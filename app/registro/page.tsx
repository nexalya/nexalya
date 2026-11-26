import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, signupMode } from "@/lib/auth";
import SignupForm from "@/components/SignupForm";

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");
  const mode = signupMode();

  return (
    <div className="min-h-[70vh] flex items-center justify-center">
      <div className="card p-8 w-full max-w-md">
        <div className="flex justify-center mb-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/nexalya-logo.png" alt="Nexalya" className="h-8 w-auto" />
        </div>
        <h1 className="text-lg font-semibold text-center mb-1">Crea tu cuenta</h1>
        <p className="text-sm text-slate-500 text-center mb-6">
          Tu calendario de contenido con IA, basado en lo que de verdad funciona en tu Instagram.
        </p>
        {mode === "closed" ? (
          <p className="text-sm text-slate-600 text-center">
            Nexalya está en beta privada. Si quieres probarla, escríbenos y te damos acceso.
          </p>
        ) : (
          <SignupForm needsCode={mode === "code"} />
        )}
        <p className="text-xs text-slate-500 text-center mt-6">
          ¿Ya tienes cuenta?{" "}
          <Link href="/login" className="text-brand-600 hover:underline">
            Inicia sesión
          </Link>
        </p>
      </div>
    </div>
  );
}
