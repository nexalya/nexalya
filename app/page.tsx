import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, signupMode } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Landing pública. Fondo casi negro con el brillo petróleo→verde de la
// marca, navegación en cápsula flotante y el propio panel de Nexalya como
// prueba (con datos de ejemplo, marcados como tales). Ningún cliente,
// cifra comercial o precio inventado.

const CONTACT = "mailto:infosemdesign@gmail.com";

function Arrow() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function Nav({ canSignup }: { canSignup: boolean }) {
  return (
    <header className="fixed inset-x-0 top-4 z-40 flex justify-center px-4">
      <nav
        aria-label="Principal"
        className="flex w-full max-w-3xl items-center gap-1 rounded-full border border-white/10 bg-[#0b100f]/85 py-1 pl-4 pr-1 shadow-[0_10px_40px_-12px_rgba(0,0,0,0.8)] backdrop-blur-md"
      >
        <Link href="/" className="mr-auto inline-flex min-h-11 flex-shrink-0 items-center" aria-label="Nexalya, inicio">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/nexalya-logo-light.png" alt="Nexalya" className="h-[22px] w-auto" />
        </Link>
        <div className="hidden items-center gap-1 text-[13px] text-white/60 md:flex">
          <a href="#funciones" className="inline-flex min-h-11 items-center rounded-full px-3 transition-colors hover:text-white">
            Funciones
          </a>
          <a href="#como-funciona" className="inline-flex min-h-11 items-center rounded-full px-3 transition-colors hover:text-white">
            Cómo funciona
          </a>
          <a href="#para-quien" className="inline-flex min-h-11 items-center rounded-full px-3 transition-colors hover:text-white">
            Para quién
          </a>
        </div>
        <Link href="/login" className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-3 text-[13px] max-[359px]:hidden text-white/80 transition-colors hover:text-white">
          Acceder
        </Link>
        {canSignup && (
          <Link href="/registro" className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full bg-white px-4 text-[13px] font-semibold text-[#06201a] transition-colors hover:bg-accent-100">
            Crear cuenta
          </Link>
        )}
      </nav>
    </header>
  );
}

// ---------- Maqueta del panel (datos de ejemplo) ----------

function PanelMock() {
  const tasks = [
    { t: "2 publicaciones esperan tu aprobación", d: "Reel del jueves · Carrusel del sábado", tone: "bg-red-50 text-red-700" },
    { t: "3 piezas por producir esta semana", d: "Mar 24 · Reel de la nueva carta", tone: "bg-amber-50 text-amber-700" },
    { t: "Tu plan de diciembre está listo", d: "14 publicaciones con texto y guion", tone: "bg-[#ECEFEE] text-[#465453]" },
  ];
  return (
    <div className="overflow-hidden rounded-[18px] border border-white/10 bg-[#ECEFEE] text-left text-[#0E1A19] shadow-[0_40px_120px_-30px_rgba(0,221,110,0.35)]">
      <div className="flex items-center gap-1.5 border-b border-black/5 bg-white/60 px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-3 rounded-full bg-black/5 px-3 py-0.5 text-[10px] text-[#7A8786]">nexalya · Inicio</span>
        <span className="ml-auto text-[10px] text-[#7A8786]">Datos de ejemplo</span>
      </div>
      <div className="grid grid-cols-[140px_1fr] gap-3 p-3 sm:grid-cols-[170px_1fr] sm:p-4">
        <aside className="hidden flex-col gap-1 sm:flex">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/nexalya-logo.png" alt="" className="mb-3 ml-2 mt-1 h-4 w-auto self-start" />
          {["Inicio", "Clientes", "Café Aurora", "Estudio Lumen", "Equipo"].map((l, i) => (
            <span
              key={l}
              className={`rounded-full px-3 py-1.5 text-[11px] ${i === 0 ? "bg-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06),0_4px_12px_-6px_rgba(0,0,0,0.18)]" : i === 2 || i === 3 ? "ml-4 text-[#465453]" : "text-[#465453]"}`}
            >
              {l}
            </span>
          ))}
        </aside>
        <div className="col-span-2 min-w-0 space-y-3 sm:col-span-1">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-[#D9DFDD] sm:grid-cols-4">
            {[
              ["Seguidores", "12.480", "+312 en 30 días", true],
              ["Alcance medio", "3.940", "+18 %", true],
              ["Engagement", "4,6 %", "+9 %", true],
              ["Por aprobar", "2", "esperan tu OK", false],
            ].map(([l, v, e, good]) => (
              <div key={l as string} className="bg-white px-3 py-2.5">
                <div className="text-[10px] text-[#7A8786]">{l}</div>
                <div className="text-[17px] font-semibold tracking-tight tabular-nums">{v}</div>
                <div className={`text-[10px] ${good ? "text-emerald-700" : "text-[#7A8786]"}`}>{e}</div>
              </div>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-[1fr_190px]">
            <div className="rounded-2xl bg-white p-3">
              <div className="mb-2 flex items-baseline justify-between">
                <span className="text-[12px] font-semibold">Hoy</span>
                <span className="text-[10px] text-[#7A8786]">3 pendientes</span>
              </div>
              <ul className="space-y-1.5">
                {tasks.map((t) => (
                  <li key={t.t} className="flex items-center gap-2.5 rounded-xl px-1.5 py-1.5">
                    <span className={`h-7 w-7 flex-shrink-0 rounded-lg ${t.tone}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-medium">{t.t}</span>
                      <span className="block truncate text-[10px] text-[#7A8786]">{t.d}</span>
                    </span>
                    <span className="rounded-full bg-[#ECEFEE] px-2.5 py-1 text-[10px]">Ver</span>
                  </li>
                ))}
              </ul>
              <svg viewBox="0 0 320 70" className="mt-2 h-[70px] w-full" aria-hidden>
                <defs>
                  <linearGradient id="m-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#004042" stopOpacity=".18" />
                    <stop offset="1" stopColor="#004042" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d="M0 52 C30 48 45 40 70 42 S120 30 150 34 S205 18 235 22 S290 10 320 8 L320 70 L0 70 Z" fill="url(#m-fill)" />
                <path d="M0 52 C30 48 45 40 70 42 S120 30 150 34 S205 18 235 22 S290 10 320 8" fill="none" stroke="#004042" strokeWidth="2" />
                <circle cx="316" cy="9" r="3.5" fill="#004042" />
              </svg>
            </div>
            <div className="hidden rounded-2xl bg-[#004042] p-3 text-white md:block">
              <div className="text-[10px] text-white/60">Café Aurora · Instagram</div>
              <div className="mt-2 rounded-xl bg-white/[0.07] p-2.5">
                <div className="text-[10px] text-white/60">Seguidores</div>
                <div className="text-[20px] font-semibold tabular-nums">12.480</div>
                <div className="text-[10px] text-[#40ee99]">+312 en 30 días</div>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1">
                {["#2b6e5e", "#5f4b3a", "#8a6a4e"].map((c, i) => (
                  <span key={i} className="aspect-square rounded-lg" style={{ background: `linear-gradient(140deg, ${c}, #0b1f1c)` }} />
                ))}
              </div>
              <div className="mt-2 text-[10px] text-white/60">Más alcance del mes</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Fragmentos de interfaz para las tarjetas ----------

function VerdictMock() {
  return (
    <div className="space-y-2">
      {[
        { v: "Funciona", s: "2,1×", t: "Carrusel · «5 errores al elegir tu café»", r: "Guardados + compartidos 3,4× la media", good: true },
        { v: "No funciona", s: "0,6×", t: "Post · Foto de producto sin texto", r: "Alcance 0,5× la media de posts", good: false },
      ].map((x) => (
        <div key={x.v} className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
          <div className="flex items-center justify-between">
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${x.good ? "bg-accent-500/15 text-accent-300" : "bg-red-500/15 text-red-300"}`}>
              {x.v}
            </span>
            <span className={`text-sm font-semibold tabular-nums ${x.good ? "text-accent-300" : "text-red-300"}`}>{x.s}</span>
          </div>
          <p className="mt-2 text-[13px] text-white/90">{x.t}</p>
          <p className="mt-0.5 text-[12px] text-white/45">{x.r}</p>
        </div>
      ))}
    </div>
  );
}

function PlanMock() {
  const rows = [
    ["Lun 2", "Carrusel", "Qué pedir si no te gusta el café amargo"],
    ["Mié 4", "Post", "La mesa de la ventana, antes de abrir"],
    ["Vie 6", "Carrusel", "3 dulces que no son de la vitrina"],
  ];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-white/70">3–4 por semana</span>
        <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-white/70">Sin vídeo</span>
        <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-white/70">Fotos propias</span>
      </div>
      {rows.map(([d, f, t]) => (
        <div key={d} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5">
          <span className="w-12 flex-shrink-0 text-[11px] text-white/45">{d}</span>
          <span className="w-16 flex-shrink-0 text-[11px] text-accent-300">{f}</span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-white/90">{t}</span>
        </div>
      ))}
    </div>
  );
}

function HeatMock() {
  const cells = [
    [0.7, 0.9, 1.1, 0.8, 1.0, 1.4, 1.2],
    [1.3, 1.0, 0.9, 1.5, 1.1, 0.9, 0.8],
    [0.8, 1.2, 1.0, 1.1, 1.6, 1.0, 0.7],
    [0.6, 0.8, 1.2, 1.0, 1.3, 1.1, 1.0],
  ];
  const days = ["L", "M", "X", "J", "V", "S", "D"];
  return (
    <div>
      <div className="grid grid-cols-[repeat(7,minmax(0,1fr))] gap-1.5">
        {days.map((d) => (
          <span key={d} className="text-center text-[10px] text-white/40">
            {d}
          </span>
        ))}
        {cells.flat().map((v, i) => (
          <span key={i} className="aspect-square rounded-md" style={{ background: `rgba(0, 221, 110, ${Math.max(0.05, Math.min(0.85, (v - 0.55) / 1.1))})` }} />
        ))}
      </div>
      <p className="mt-3 text-[12px] text-white/55">
        Mejor hueco: <span className="text-white">viernes por la tarde</span> · 1,6× la media
      </p>
    </div>
  );
}

function PipelineMock() {
  const steps: [string, string, string][] = [
    ["Guion", "text-white/60", "Lun 10:12"],
    ["Por aprobar", "text-amber-300", "Lun 18:40 · tu OK"],
    ["Programada", "text-sky-300", "Jue 19:30"],
    ["Publicada", "text-accent-300", "Jue 19:30 · sola"],
  ];
  return (
    <ol className="relative space-y-3 pl-5">
      <span className="absolute bottom-1.5 left-[5px] top-1.5 w-px bg-white/10" aria-hidden />
      {steps.map(([s, c, when], i) => (
        <li key={s} className="relative flex items-center justify-between gap-3">
          <span className={`absolute -left-5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border-2 border-[#0b1110] ${i === 3 ? "bg-accent-500" : "bg-white/30"}`} />
          <span className={`text-[13px] ${c}`}>{s}</span>
          <span className="text-[11px] text-white/35">{when}</span>
        </li>
      ))}
    </ol>
  );
}

function ReportMock() {
  return (
    <div className="rounded-2xl bg-[#f4f6f5] p-4 text-[#0E1A19]">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[10px] text-[#7A8786]">Informe de Instagram</div>
          <div className="text-[15px] font-semibold">Estudio Lumen · Noviembre</div>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-[10px] text-[#465453] shadow-sm">PDF</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          ["Seguidores", "+418"],
          ["Alcance", "5.210"],
          ["Engagement", "3,9 %"],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl bg-white p-2.5">
            <div className="text-[10px] text-[#7A8786]">{l}</div>
            <div className="text-[15px] font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-[#465453]">
        Qué vamos a potenciar: <span className="font-medium text-[#0E1A19]">carruseles los jueves a mediodía</span>.
      </p>
    </div>
  );
}

function Feature({ title, text, children, className = "" }: { title: string; text: string; children: React.ReactNode; className?: string }) {
  return (
    <article className={`relative flex min-w-0 flex-col rounded-[24px] border border-white/[0.07] bg-[#0b1110] p-6 sm:p-7 ${className}`}>
      <span className="absolute right-5 top-5 rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-white/40">Ejemplo</span>
      <div className="flex-1 pt-6">{children}</div>
      <h3 className="mt-7 font-display text-[22px] font-semibold tracking-tight text-white">{title}</h3>
      <p className="mt-1.5 max-w-md text-[14px] leading-relaxed text-white/55">{text}</p>
    </article>
  );
}

export default async function LandingPage() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");
  const canSignup = signupMode() !== "closed";
  const primaryHref = canSignup ? "/registro" : CONTACT;
  const primaryLabel = canSignup ? "Crear cuenta" : "Pedir acceso";

  return (
    <div className="landing min-h-screen overflow-x-clip bg-[#050807] text-white selection:bg-accent-500/30 selection:text-white">
      <Nav canSignup={canSignup} />

      {/* Portada */}
      <section className="relative px-4 pt-36 sm:pt-44">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[900px] overflow-hidden">
          <div className="landing-glow absolute left-1/2 top-[-180px] h-[720px] w-[1100px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(0,221,110,0.28),rgba(0,64,66,0.35)_45%,transparent_75%)] blur-2xl" />
        </div>
        <div className="relative mx-auto max-w-4xl text-center">
          <h1 className="landing-title text-balance font-display text-[44px] font-bold leading-[0.98] tracking-[-0.035em] sm:text-[68px] lg:text-[88px]">
            Tu Instagram ya sabe
            <br />
            qué publicar.
          </h1>
          <p className="mx-auto mt-6 max-w-[38rem] text-[16px] leading-relaxed text-white/65 sm:text-[18px]">
            Nexalya analiza lo que de verdad funciona en tu cuenta y lo convierte en tu calendario: textos, guiones, la mejor hora
            para publicar y un informe al final de mes. Para tu marca o para todas las que gestionas.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href={primaryHref}
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-[15px] font-semibold text-[#06201a] shadow-[0_8px_30px_-8px_rgba(0,221,110,0.55)] transition-[background-color,transform] hover:-translate-y-px hover:bg-accent-100"
            >
              {primaryLabel} <Arrow />
            </Link>
            <a href="#como-funciona" className="rounded-full border border-white/15 px-6 py-3 text-[15px] text-white/85 transition-colors hover:border-white/35 hover:text-white">
              Ver cómo funciona
            </a>
          </div>
          {canSignup && <p className="mt-4 text-[12px] text-white/40">Beta privada · necesitas un código de acceso</p>}
        </div>

        <div className="landing-mock relative mx-auto mt-16 max-w-5xl [perspective:1600px] sm:mt-20">
          <div className="[transform-origin:50%_0%] [transform:rotateX(8deg)] sm:[transform:rotateX(10deg)]">
            <PanelMock />
          </div>
        </div>
      </section>

      {/* Funciones */}
      <section id="funciones" className="scroll-mt-28 px-4 pt-24 sm:pt-32">
        <div className="mx-auto max-w-6xl">
          <h2 className="mx-auto max-w-3xl text-balance text-center font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[52px]">
            Deja de adivinar. Publica lo que te funciona.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-center text-[16px] text-white/55">
            Cada publicación se compara con la media de tu propia cuenta, no con la de otros. Y el plan se hace con esos datos.
          </p>
          <p className="mt-2 text-center text-[12px] text-white/35">Las marcas y cifras de las tarjetas son ejemplos ficticios.</p>
          <div className="mt-14 grid grid-cols-1 gap-4 md:grid-cols-6">
            <Feature
              className="md:col-span-3"
              title="Qué funciona y qué no, y por qué"
              text="Cada post, reel y carrusel con su veredicto frente a tu propia media: alcance, interacción, guardados y compartidos."
            >
              <VerdictMock />
            </Feature>
            <Feature
              className="md:col-span-3"
              title="Un plan que podéis producir"
              text="Le dices cuánto podéis preparar a la semana y si grabáis vídeo. El plan lo respeta, con texto, guion y stories de cada día."
            >
              <PlanMock />
            </Feature>
            <Feature className="md:col-span-2" title="La mejor hora, con tus datos" text="El día y la franja en los que tu cuenta rinde más, con tus últimos 90 días.">
              <HeatMock />
            </Feature>
            <Feature className="md:col-span-2" title="Nada sale sin tu OK" text="Del guion a publicado: apruebas, se programa y se publica sola en Instagram.">
              <PipelineMock />
            </Feature>
            <Feature className="md:col-span-2" title="Un informe que se entiende" text="Cada mes, un enlace con los resultados y lo que vais a potenciar, listo para enviar o guardar en PDF.">
              <ReportMock />
            </Feature>
          </div>
        </div>
      </section>

      {/* Cómo funciona */}
      <section id="como-funciona" className="scroll-mt-28 px-4 pt-24 sm:pt-32">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-balance font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[48px]">Tu primer plan, en unos minutos.</h2>
          <ol className="mt-12 grid gap-px overflow-hidden rounded-[24px] border border-white/[0.07] bg-white/[0.07] sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Crea tu cuenta", "Para tu marca, tu comunidad o todas las marcas que gestionas."],
              ["Conecta Instagram", "Leemos tus últimos 90 días para saber qué te funciona. Solo se publica lo que tú apruebas."],
              ["Cuéntanos cómo trabajas", "Objetivo, público, competencia, tono y cuánto podéis producir."],
              ["Recibe tu plan", "Dos semanas con qué publicar cada día, el texto y el guion."],
            ].map(([t, d], i) => (
              <li key={t} className="bg-[#050807] p-7">
                <h3 className="font-display text-[22px] font-semibold tracking-tight">
                  <span className="text-accent-400">{i + 1}.</span> {t}
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-white/55">{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Para quién */}
      <section id="para-quien" className="scroll-mt-28 px-4 pt-24 sm:pt-32">
        <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-2">
          {[
            {
              t: "Para tu marca o tu comunidad",
              d: "Sin equipo de marketing y con poco tiempo. Entras, ves qué toca hoy y lo publicas.",
              items: ["Qué publicar cada semana, con el texto hecho", "Guiones para grabar o diseñar sin improvisar", "La mejor hora para tu cuenta", "Cómo vas, mes a mes"],
            },
            {
              t: "Para agencias y community managers",
              d: "Todas tus marcas en un sitio, ordenadas por las que piden atención.",
              items: ["Un plan por marca, con sus propios datos", "Aprobación antes de publicar", "Equipo y marcas compartidas", "Un informe mensual por cliente, listo para enviar"],
            },
          ].map((c) => (
            <div key={c.t} className="rounded-[24px] border border-white/[0.07] bg-[#0b1110] p-7 sm:p-9">
              <h3 className="font-display text-[28px] font-semibold leading-tight tracking-tight">{c.t}</h3>
              <p className="mt-2 text-[15px] text-white/55">{c.d}</p>
              <ul className="mt-6 space-y-3">
                {c.items.map((it) => (
                  <li key={it} className="flex items-start gap-3 text-[15px] text-white/85">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00DD6E" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-shrink-0" aria-hidden>
                      <path d="m5 12.5 4.5 4.5L19 7.5" />
                    </svg>
                    {it}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Hechos del producto */}
      <section className="px-4 pt-24 sm:pt-32">
        <div className="mx-auto grid max-w-6xl gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["90", "días de tu cuenta analizados para saber qué te funciona"],
            ["14", "días de plan el primer día, con texto y guion"],
            ["1 h", "como mucho tardan tus métricas en actualizarse solas"],
            ["0", "publicaciones salen sin el OK de una persona"],
          ].map(([v, d]) => (
            <div key={d}>
              <div className="landing-stat font-display text-[64px] font-bold leading-none tracking-[-0.04em]">{v}</div>
              <p className="mt-3 max-w-[16rem] text-[14px] leading-relaxed text-white/55">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Cierre */}
      <section className="relative px-4 pb-10 pt-28 sm:pt-36">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[520px] overflow-hidden">
          <div className="absolute bottom-[-260px] left-1/2 h-[560px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(0,221,110,0.22),rgba(0,64,66,0.3)_50%,transparent_75%)] blur-2xl" />
        </div>
        <div className="relative mx-auto max-w-3xl text-center">
          <h2 className="landing-title text-balance font-display text-[40px] font-bold leading-[1] tracking-[-0.035em] sm:text-[64px]">Empieza con tu primer plan.</h2>
          <p className="mx-auto mt-5 max-w-md text-[16px] text-white/60">
            Crea tu cuenta, conecta tu Instagram y en unos minutos sabrás qué publicar las próximas dos semanas.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href={primaryHref} className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-[15px] font-semibold text-[#06201a] transition-colors hover:bg-accent-100">
              {primaryLabel} <Arrow />
            </Link>
            <a href={CONTACT} className="rounded-full border border-white/15 px-6 py-3 text-[15px] text-white/85 transition-colors hover:border-white/35 hover:text-white">
              Hablar con nosotros
            </a>
          </div>
        </div>
        <footer className="relative mx-auto mt-28 flex max-w-6xl flex-col items-center justify-between gap-4 border-t border-white/[0.07] pt-6 text-[12px] text-white/40 sm:flex-row">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/nexalya-logo-light.png" alt="Nexalya" className="h-5 w-auto opacity-80" />
          <div className="flex flex-wrap items-center justify-center gap-5">
            <Link href="/privacidad" className="inline-flex min-h-11 items-center hover:text-white/70">
              Privacidad
            </Link>
            <a href={CONTACT} className="inline-flex min-h-11 items-center hover:text-white/70">
              Contacto
            </a>
            <span>© {new Date().getFullYear()} Nexalya · Powered by Fiero</span>
          </div>
        </footer>
      </section>
    </div>
  );
}
