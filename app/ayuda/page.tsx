import Link from "next/link";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/hub/PageHeader";
import { IconChevron } from "@/components/ui/icons";

export const dynamic = "force-dynamic";

// Help Center: respuestas cortas a lo que más se pregunta, y contacto.
const SECTIONS: { title: string; items: [string, React.ReactNode][] }[] = [
  {
    title: "Empezar",
    items: [
      ["¿Qué necesito para empezar?", "Una cuenta de Instagram profesional (de empresa o de creador). Si es personal, se cambia gratis en Instagram: Configuración → Tipo de cuenta y herramientas → Cambiar a cuenta profesional."],
      ["¿Cómo conecto el Instagram de una marca?", <>Desde <Link href="/integraciones" className="font-medium text-brand-600 underline underline-offset-2">Integración</Link> o desde la ficha de la marca. Si eres una agencia, puedes mandar al cliente un enlace para que la conecte él desde el móvil.</>],
      ["¿Puedo añadir a mi equipo?", <>Sí. El responsable de la cuenta añade personas desde <Link href="/users" className="font-medium text-brand-600 underline underline-offset-2">Equipo</Link> (el icono junto a tu nombre, abajo del menú).</>],
    ],
  },
  {
    title: "Plan de contenido IA",
    items: [
      ["¿De dónde salen las ideas del plan?", "De tres sitios: lo que de verdad funciona en tu cuenta (últimos 90 días), las tendencias actuales de tu sector y tu competencia, y lo que nos contaste de tu marca: objetivo, público, tono y límites."],
      ["¿Por qué el plan tiene pocas piezas o no tiene reels?", "Porque respeta lo que dijiste que podéis producir: publicaciones por semana y si grabáis vídeo. Puedes cambiarlo en la ficha de la marca."],
      ["¿Cuánto tarda en crearse?", "Unos minutos. Se hace en segundo plano: puedes seguir trabajando y volver cuando esté."],
      ["¿Hay un límite de uso?", <>Sí, un uso mensual de IA por cuenta que se renueva el día 1. Lo ves en <Link href="/integraciones" className="font-medium text-brand-600 underline underline-offset-2">Integración</Link>.</>],
    ],
  },
  {
    title: "Métricas e insights",
    items: [
      ["¿Cada cuánto se actualizan las métricas?", "Solas, cada hora. Las historias solo dan datos mientras están activas (24 h), por eso el historial de historias empieza desde que conectas la cuenta."],
      ["¿Qué significa «1,7×» en una publicación?", "Que rindió 1,7 veces la media de tu propia cuenta, comparando alcance (con las de su mismo formato), interacción y guardados + compartidos. «Funciona» es a partir de 1,25× y «No funciona» por debajo de 0,75×."],
      ["¿Cómo envío un informe a mi cliente?", "Con el botón «Informe» del Dashboard o de las Métricas de la marca. Genera un enlace que dura 90 días y se puede guardar en PDF."],
    ],
  },
  {
    title: "Publicación",
    items: [
      ["¿Se publica algo sin mi permiso?", "No. Solo se publica lo que una persona del equipo ha aprobado y programado."],
      ["¿Qué no se puede publicar automáticamente?", "Encuestas, stickers y enlaces de historias: Instagram no lo permite por API. Esas piezas quedan marcadas para subirlas a mano."],
    ],
  },
  {
    title: "Privacidad",
    items: [
      ["¿Quién ve los datos de mi cuenta?", <>Solo las personas de tu equipo en Nexalya. Más detalle en la <Link href="/privacidad" className="font-medium text-brand-600 underline underline-offset-2">política de privacidad</Link>.</>],
      ["¿Cómo desconecto Instagram o borro mis datos?", "Desde la ficha de la marca (Desconectar) o en Instagram: Configuración → Seguridad → Apps y sitios web. Para borrar los datos guardados, escríbenos."],
    ],
  },
];

export default async function HelpPage() {
  await requireUser();
  return (
    <div className="space-y-5">
      <PageHeader title="Help Center" subtitle="Respuestas cortas a lo que más se pregunta. Si no encuentras la tuya, escríbenos." />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          {SECTIONS.map((s) => (
            <section key={s.title} className="card p-2" aria-label={s.title}>
              <h2 className="px-4 pb-1 pt-3 text-[15px] font-semibold text-ink">{s.title}</h2>
              {s.items.map(([q, a]) => (
                <details key={q} className="group rounded-2xl px-4 py-3 open:bg-canvas/50">
                  <summary className="tap flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
                    {q}
                    <IconChevron size={16} className="flex-shrink-0 text-ink-3 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="mt-2 max-w-[65ch] text-sm leading-relaxed text-ink-2">{a}</div>
                </details>
              ))}
            </section>
          ))}
        </div>
        <aside className="rounded-sheet bg-brand-600 p-5 text-white shadow-sheet lg:sticky lg:top-6">
          <h2 className="text-[15px] font-semibold">¿Hablamos?</h2>
          <p className="mt-1 text-sm text-white/70">Dudas, errores o ideas para Nexalya: te respondemos por email.</p>
          <a href="mailto:infosemdesign@gmail.com" className="btn mt-4 bg-white text-brand-700 hover:bg-white/90">
            Escribir un email
          </a>
        </aside>
      </div>
    </div>
  );
}
