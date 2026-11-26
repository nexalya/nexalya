import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listClients, listContentItems } from "@/lib/db-turso";
import { getFormatKey } from "@/lib/formats";
import PageHeader from "@/components/hub/PageHeader";
import BrandFilter from "@/components/hub/BrandFilter";
import { IconChevron } from "@/components/ui/icons";

export const dynamic = "force-dynamic";

// Calendario de todas las marcas en una vista de mes. Cada pieza lleva a
// su ficha en el calendario de su marca.

const TZ = "Europe/Madrid";
const STATUS: Record<string, { cls: string; label: string }> = {
  PUBLISHED: { cls: "bg-emerald-500", label: "Publicada" },
  SCHEDULED: { cls: "bg-amber-500", label: "Programada" },
  READY: { cls: "bg-brand-500", label: "Lista" },
  DRAFT: { cls: "bg-ink-3/40", label: "Borrador" },
  FAILED: { cls: "bg-red-500", label: "Fallida" },
};
const FORMAT_SHORT: Record<string, string> = { REEL: "Reel", CARRUSEL: "Carrusel", POST: "Post", STORY: "Historia" };

const madridDay = (iso: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
const time = (iso: string) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso));

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ mes?: string; marca?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const todayKey = madridDay(new Date());
  const month = sp.mes && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : todayKey.slice(0, 7);
  const [y, m] = month.split("-").map(Number);

  const [clients, allItems] = await Promise.all([listClients(user.id), listContentItems({ userId: user.id })]);
  const brand = clients.find((c) => c.id === sp.marca)?.id;
  const items = allItems.filter((i) => (!brand || i.clientId === brand) && madridDay(i.scheduledAt).startsWith(month));

  // Rejilla de lunes a domingo que cubre el mes entero.
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, d) => `${month}-${String(d + 1).padStart(2, "0")}`),
  ];
  while (cells.length % 7) cells.push(null);

  const shift = (delta: number) => {
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    return `/calendario?mes=${key}${brand ? `&marca=${brand}` : ""}`;
  };
  const rawMonth = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
  const monthLabel = rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1);
  const byDay = new Map<string, typeof items>();
  for (const i of items.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))) {
    const k = madridDay(i.scheduledAt);
    byDay.set(k, [...(byDay.get(k) ?? []), i]);
  }
  const counts = Object.keys(STATUS).map((k) => [k, items.filter((i) => i.status === k).length] as const);

  return (
    <div className="space-y-5">
      <PageHeader title="Calendario" subtitle="Todo lo que sale en el mes, de todas tus marcas o de una sola.">
        <BrandFilter brands={clients.map((c) => ({ id: c.id, name: c.name }))} />
      </PageHeader>

      <section className="card p-4 sm:p-5" aria-label={`Calendario de ${monthLabel}`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1">
            <Link href={shift(-1)} aria-label="Mes anterior" className="tap tap-w rounded-full p-2 text-ink-2 hover:bg-canvas">
              <IconChevron size={18} className="rotate-90" />
            </Link>
            <h2 className="min-w-[10rem] text-center text-[17px] font-semibold text-ink">{monthLabel}</h2>
            <Link href={shift(1)} aria-label="Mes siguiente" className="tap tap-w rounded-full p-2 text-ink-2 hover:bg-canvas">
              <IconChevron size={18} className="-rotate-90" />
            </Link>
            {month !== todayKey.slice(0, 7) && (
              <Link href={`/calendario${brand ? `?marca=${brand}` : ""}`} className="btn-secondary ml-2 px-3 py-1.5 text-xs">
                Hoy
              </Link>
            )}
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] text-ink-3">
            {counts.map(([k, n]) => (
              <span key={k} className="flex items-center gap-1">
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS[k].cls}`} /> {STATUS[k].label} {n > 0 && <span className="text-ink-2">{n}</span>}
              </span>
            ))}
          </div>
        </div>

        {/* Escritorio y tableta: rejilla de mes */}
        <div className="hidden md:block">
          <div className="grid grid-cols-7 gap-1.5 pb-1.5 text-center text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">
            {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((day, idx) => {
              if (!day) return <div key={idx} className="min-h-[118px] rounded-2xl bg-canvas/30" />;
              const list = byDay.get(day) ?? [];
              const isToday = day === todayKey;
              return (
                <div key={day} className={`min-h-[118px] rounded-2xl p-1.5 ${isToday ? "bg-brand-600/[0.06] ring-1 ring-brand-600/25" : "bg-canvas/60"}`}>
                  <div className={`mb-1 px-1 text-xs font-semibold ${isToday ? "text-brand-700" : "text-ink-2"}`}>{Number(day.slice(8))}</div>
                  <div className="space-y-1">
                    {list.slice(0, 3).map((i) => {
                      const st = STATUS[i.status] ?? STATUS.DRAFT;
                      return (
                        <Link
                          key={i.id}
                          href={`/clients/${i.clientId}?item=${i.id}`}
                          title={`${i.client.name} · ${i.title} · ${st.label}`}
                          className="block rounded-lg bg-white px-1.5 py-1 shadow-[0_1px_2px_rgba(10,28,27,0.05)] transition-shadow hover:shadow-pill"
                        >
                          <span className="flex items-center gap-1 text-[10px] text-ink-3">
                            <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${st.cls}`} aria-label={st.label} />
                            {time(i.scheduledAt)} · {FORMAT_SHORT[getFormatKey(i)]}
                          </span>
                          {!brand && <span className="block truncate text-[10px] font-medium text-ink-2">{i.client.name}</span>}
                          <span className="line-clamp-2 text-[11px] leading-tight text-ink">{i.title}</span>
                        </Link>
                      );
                    })}
                    {list.length > 3 && (
                      <Link href={`/clients/${list[3].clientId}?item=${list[3].id}`} className="block px-1 text-[10px] font-medium text-brand-600 hover:underline">
                        +{list.length - 3} más
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Móvil: agenda por días */}
        <ol className="space-y-3 md:hidden">
          {[...byDay.entries()].length === 0 && <li className="rounded-2xl bg-canvas/60 px-4 py-3 text-sm text-ink-2">Nada programado este mes.</li>}
          {[...byDay.entries()].map(([day, list]) => (
            <li key={day}>
              <p className={`mb-1.5 text-xs font-semibold ${day === todayKey ? "text-brand-700" : "text-ink-2"}`}>
                {new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`))}
              </p>
              <div className="space-y-1.5">
                {list.map((i) => {
                  const st = STATUS[i.status] ?? STATUS.DRAFT;
                  return (
                    <Link key={i.id} href={`/clients/${i.clientId}?item=${i.id}`} className="tap flex items-center gap-3 rounded-xl bg-canvas/60 px-3 py-2">
                      <span className={`h-2 w-2 flex-shrink-0 rounded-full ${st.cls}`} aria-label={st.label} />
                      <span className="w-11 flex-shrink-0 text-xs text-ink-3 tabular-nums">{time(i.scheduledAt)}</span>
                      <span className="min-w-0 flex-1">
                        {!brand && <span className="block truncate text-[11px] text-ink-3">{i.client.name} · {FORMAT_SHORT[getFormatKey(i)]}</span>}
                        <span className="block truncate text-sm text-ink">{i.title}</span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
