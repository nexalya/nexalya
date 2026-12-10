"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Composer from "@/components/planner/Composer";
import ApprovalLinkButton from "@/components/planner/ApprovalLinkButton";
import { FORMAT_ICONS } from "@/components/ContentFormatIcons";
import { PLANNER_FORMATS, PLANNER_FORMAT_LABELS, PUB_STATE_LABELS, type PlannerFormat } from "@/lib/planner";
import { addDays, dayKey, longDay, madridParts, madridToIso, monthTitle, timeKey, weekday } from "@/components/planner/time";
import type { PlannerAccount, PlannerItem } from "@/components/planner/types";

type View = "month" | "week" | "queue";

const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];

// Estado visible de una pieza (orden de prioridad: aprobación > subida > estado).
function visualState(item: PlannerItem): { label: string; tone: string; bar: string } {
  if (item.status === "PUBLISHED") return { label: "Publicado", tone: "text-emerald-700 bg-emerald-50", bar: "bg-emerald-400" };
  if (item.status === "FAILED") return { label: "Error", tone: "text-red-700 bg-red-50", bar: "bg-red-400" };
  if (item.approval === "PENDING") return { label: "Pendiente de aprobación", tone: "text-violet-700 bg-violet-50", bar: "bg-violet-400" };
  if (item.approval === "CHANGES") return { label: "Cambios pedidos", tone: "text-orange-700 bg-orange-50", bar: "bg-orange-400" };
  if (item.pubState && PUB_STATE_LABELS[item.pubState])
    return { label: PUB_STATE_LABELS[item.pubState], tone: "text-brand-700 bg-brand-50", bar: "bg-brand-500" };
  if (item.status === "SCHEDULED" && item.autoPublish)
    return { label: "Programado", tone: "text-brand-700 bg-brand-50", bar: "bg-brand-600" };
  if (item.status === "SCHEDULED") return { label: "Subir a mano", tone: "text-amber-700 bg-amber-50", bar: "bg-amber-400" };
  if (item.media.length) return { label: "Borrador", tone: "text-slate-600 bg-slate-100", bar: "bg-indigo-300" };
  return { label: "Sin archivo", tone: "text-slate-500 bg-slate-100", bar: "bg-slate-300" };
}

function thumbOf(item: PlannerItem): string | null {
  const m = item.media[0];
  return m ? `/api/media/${m.thumbKey ?? m.key}` : null;
}

// Miniatura: la portada JPG si existe; si es un vídeo sin portada, su
// primer fotograma (el navegador solo pide el principio del archivo).
function Thumb({ item, fallback }: { item: PlannerItem; fallback: React.ReactNode }) {
  const m = item.media[0];
  if (!m) return <>{fallback}</>;
  if (m.kind === "video" && !m.thumbKey) {
    return <video src={`/api/media/${m.key}#t=0.5`} muted playsInline preload="metadata" className="h-full w-full object-cover" />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbOf(item)!} alt="" className="h-full w-full object-cover" loading="lazy" />;
}

export default function PlannerView({
  account,
  items: initialItems,
  initialItemId,
}: {
  account: PlannerAccount;
  items: PlannerItem[];
  initialItemId: string | null;
}) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  useEffect(() => setItems(initialItems), [initialItems]);

  const today = dayKey(new Date());
  const [view, setView] = useState<View>("month");
  const [cursor, setCursor] = useState(() => {
    const p = madridParts(new Date());
    return { y: p.y, m: p.m };
  });
  const [weekStart, setWeekStart] = useState(() => addDays(today, -weekday(today)));
  const [filter, setFilter] = useState<PlannerFormat | null>(null);
  const [composer, setComposer] = useState<{ item: PlannerItem | null; day: string | null } | null>(() => {
    const it = initialItems.find((i) => i.id === initialItemId);
    return it ? { item: it, day: null } : null;
  });
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropDay, setDropDay] = useState<string | null>(null);
  const [permission, setPermission] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!account.connected) {
      setPermission({ ok: false, text: "Instagram sin conectar" });
      return;
    }
    fetch(`/api/clients/${account.clientId}/publishing-status`)
      .then((r) => r.json())
      .then((r: { ok: boolean; used?: number; limit?: number; error?: string }) =>
        setPermission(
          r.ok
            ? { ok: true, text: `Publicación automática activa · ${r.used ?? 0}/${r.limit ?? 100} hoy` }
            : { ok: false, text: "Falta el permiso para publicar: vuelve a conectar Instagram" }
        )
      )
      .catch(() => setPermission(null));
  }, [account.clientId, account.connected]);

  const visible = useMemo(() => items.filter((i) => !filter || i.format === filter), [items, filter]);
  const byDay = useMemo(() => {
    const map = new Map<string, PlannerItem[]>();
    for (const i of visible) {
      const k = dayKey(i.scheduledAt);
      map.set(k, [...(map.get(k) ?? []), i]);
    }
    for (const list of map.values()) list.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    return map;
  }, [visible]);

  const pendingApproval = items
    .filter((i) => (i.approval === "PENDING" || i.approval === "CHANGES") && i.status !== "PUBLISHED")
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));

  // Días que se pintan según la vista.
  const days = useMemo(() => {
    if (view === "week") return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const first = `${cursor.y}-${String(cursor.m).padStart(2, "0")}-01`;
    const start = addDays(first, -weekday(first));
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [view, weekStart, cursor]);

  const rangeCounts = useMemo(() => {
    const set = new Set(days);
    const counts: Record<string, number> = {};
    for (const i of items) if (set.has(dayKey(i.scheduledAt))) counts[i.format] = (counts[i.format] ?? 0) + 1;
    return counts;
  }, [items, days]);

  function shift(dir: -1 | 1) {
    if (view === "week") setWeekStart(addDays(weekStart, 7 * dir));
    else {
      const m = cursor.m + dir;
      setCursor(m < 1 ? { y: cursor.y - 1, m: 12 } : m > 12 ? { y: cursor.y + 1, m: 1 } : { y: cursor.y, m });
    }
  }

  function goToday() {
    const p = madridParts(new Date());
    setCursor({ y: p.y, m: p.m });
    setWeekStart(addDays(today, -weekday(today)));
  }

  const canDrag = (i: PlannerItem) => i.status !== "PUBLISHED" && i.pubState !== "UPLOADING" && i.pubState !== "PROCESSING";

  async function moveTo(id: string, day: string) {
    const item = items.find((i) => i.id === id);
    if (!item || dayKey(item.scheduledAt) === day) return;
    const iso = madridToIso(day, timeKey(item.scheduledAt));
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, scheduledAt: iso } : i)));
    const res = await fetch(`/api/planner/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "move", scheduledAt: iso }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      alert(data.error ?? "No se pudo mover.");
      setItems((prev) => prev.map((i) => (i.id === id ? item : i)));
    }
    router.refresh();
  }

  function closeComposer(refresh: boolean) {
    setComposer(null);
    if (initialItemId) router.replace(`/clients/${account.clientId}/planner`, { scroll: false });
    if (refresh) router.refresh();
  }

  const title = view === "week" ? `Semana del ${longDay(weekStart).replace(/^\w+ /, "")}` : monthTitle(cursor.y, cursor.m);

  return (
    <div className="space-y-4">
      {/* Cuenta + acciones */}
      <div className="card p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <span className="h-10 w-10 rounded-full bg-gradient-to-br from-accent-400 to-brand-600 p-[2px] flex-shrink-0">
            {account.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={account.avatarUrl} alt="" className="h-full w-full rounded-full object-cover border-2 border-white" />
            ) : (
              <span className="block h-full w-full rounded-full bg-white" />
            )}
          </span>
          <div className="min-w-0">
            <p className="font-medium text-slate-800 truncate">{account.handle ?? account.name}</p>
            {permission && (
              <p className={`text-xs flex items-center gap-1.5 ${permission.ok ? "text-emerald-700" : "text-amber-700"}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${permission.ok ? "bg-emerald-500" : "bg-amber-500"}`} />
                {permission.text}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-slate-100 p-0.5 text-sm">
            {(
              [
                ["month", "Mes"],
                ["week", "Semana"],
                ["queue", "Cola"],
              ] as [View, string][]
            ).map(([v, label]) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`tap px-3 py-1.5 rounded-md font-medium ${view === v ? "bg-white shadow-sm text-brand-700" : "text-slate-500 hover:text-slate-700"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <ApprovalLinkButton clientId={account.clientId} />
          <button onClick={() => setComposer({ item: null, day: null })} className="btn-primary whitespace-nowrap">
            Nueva publicación
          </button>
        </div>
      </div>

      {/* Pendientes de aprobación */}
      {pendingApproval.length > 0 && (
        <div className="card border-violet-200 bg-violet-50/40 p-3">
          <p className="px-1 text-sm font-medium text-violet-800">
            {pendingApproval.length === 1 ? "1 publicación espera" : `${pendingApproval.length} publicaciones esperan`} tu aprobación
            <span className="font-normal text-violet-600"> · no saldrán hasta que las apruebes</span>
          </p>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {pendingApproval.map((i) => {
              const Icon = FORMAT_ICONS[i.format];
              return (
                <button
                  key={i.id}
                  onClick={() => setComposer({ item: i, day: null })}
                  className="flex-shrink-0 w-56 flex items-center gap-2.5 rounded-xl bg-white border border-violet-100 p-2 text-left hover:border-violet-300"
                >
                  <span className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
                    <Thumb item={i} fallback={<Icon />} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs text-slate-500">
                      {longDay(dayKey(i.scheduledAt)).split(" ").slice(0, 2).join(" ")} · {timeKey(i.scheduledAt)}
                    </span>
                    <span className="block truncate text-sm text-slate-800">{i.title}</span>
                    <span className={`text-[11px] ${i.approval === "CHANGES" ? "text-orange-700" : "text-violet-700"}`}>
                      {i.approval === "CHANGES" ? "Cambios pedidos" : PLANNER_FORMAT_LABELS[i.format]}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Barra: periodo + filtros */}
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div className="flex items-center gap-1">
          {view !== "queue" && (
            <>
              <button onClick={() => shift(-1)} className="tap tap-w h-8 w-8 rounded-lg hover:bg-white text-slate-500" aria-label="Anterior">‹</button>
              <button onClick={() => shift(1)} className="tap tap-w h-8 w-8 rounded-lg hover:bg-white text-slate-500" aria-label="Siguiente">›</button>
              <h2 className="ml-1 font-semibold text-slate-800">{title}</h2>
              <button onClick={goToday} className="tap tap-w ml-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50">
                Hoy
              </button>
            </>
          )}
          {view === "queue" && <h2 className="font-semibold text-slate-800">Próximas publicaciones</h2>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <FilterChip active={!filter} onClick={() => setFilter(null)} label="Todo" />
          {PLANNER_FORMATS.map((f) => (
            <FilterChip
              key={f}
              active={filter === f}
              onClick={() => setFilter(filter === f ? null : f)}
              label={`${PLANNER_FORMAT_LABELS[f]}${view !== "queue" && rangeCounts[f] ? ` · ${rangeCounts[f]}` : ""}`}
            />
          ))}
        </div>
      </div>

      {view === "queue" ? (
        <QueueList items={visible} onOpen={(i) => setComposer({ item: i, day: null })} />
      ) : (
        <div className="card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50 text-[11px] font-semibold text-slate-400">
            {WEEKDAYS.map((d) => (
              <div key={d} className="px-2 py-1.5">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day) => {
              const list = byDay.get(day) ?? [];
              const inMonth = view === "week" || Number(day.slice(5, 7)) === cursor.m;
              const isPastDay = day < today;
              const max = view === "week" ? 12 : 3;
              return (
                <div
                  key={day}
                  onDragOver={(e) => {
                    if (!dragId) return;
                    e.preventDefault();
                    setDropDay(day);
                  }}
                  onDragLeave={() => setDropDay((d) => (d === day ? null : d))}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragId) moveTo(dragId, day);
                    setDragId(null);
                    setDropDay(null);
                  }}
                  className={`group relative border-b border-r border-slate-100 p-1.5 ${view === "week" ? "min-h-[420px]" : "min-h-[118px]"} ${
                    dropDay === day ? "bg-brand-50" : !inMonth ? "bg-slate-50/60" : "bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs ${
                        day === today ? "bg-brand-600 text-white font-semibold" : inMonth ? "text-slate-600" : "text-slate-300"
                      }`}
                    >
                      {Number(day.slice(8))}
                    </span>
                    {!isPastDay && (
                      <button
                        onClick={() => setComposer({ item: null, day })}
                        className="h-6 w-6 rounded-md text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-slate-100 hover:text-brand-700"
                        aria-label={`Nueva publicación el ${longDay(day)}`}
                      >
                        +
                      </button>
                    )}
                  </div>
                  <div className="mt-1 space-y-1">
                    {list.slice(0, max).map((i) => (
                      <Chip
                        key={i.id}
                        item={i}
                        big={view === "week"}
                        draggable={canDrag(i)}
                        onDragStart={() => setDragId(i.id)}
                        onDragEnd={() => {
                          setDragId(null);
                          setDropDay(null);
                        }}
                        onClick={() => setComposer({ item: i, day: null })}
                      />
                    ))}
                    {list.length > max && (
                      <button
                        onClick={() => {
                          setView("week");
                          setWeekStart(addDays(day, -weekday(day)));
                        }}
                        className="w-full rounded px-1 text-left text-[11px] text-slate-500 hover:text-brand-700"
                      >
                        +{list.length - max} más
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Legend />

      {composer && (
        <Composer
          account={account}
          item={composer.item}
          initialDay={composer.day}
          onClose={() => closeComposer(false)}
          onSaved={() => closeComposer(true)}
        />
      )}
    </div>
  );
}

function FilterChip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`tap rounded-full border px-3 py-1 text-xs font-medium ${
        active ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
      }`}
    >
      {label}
    </button>
  );
}

function Chip({
  item,
  big,
  draggable,
  onDragStart,
  onDragEnd,
  onClick,
}: {
  item: PlannerItem;
  big: boolean;
  draggable: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onClick: () => void;
}) {
  const st = visualState(item);
  const thumb = thumbOf(item);
  const Icon = FORMAT_ICONS[item.format];
  return (
    <button
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onClick={onClick}
      title={`${item.title} · ${st.label}`}
      className={`relative w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-left hover:border-brand-300 hover:shadow-sm ${
        draggable ? "cursor-grab active:cursor-grabbing" : ""
      } ${item.status === "PUBLISHED" ? "opacity-75" : ""}`}
    >
      <span className={`absolute inset-y-0 left-0 w-[3px] ${st.bar}`} />
      <span className={`flex gap-1.5 pl-[7px] pr-1 py-1 ${big ? "flex-col" : "items-center"}`}>
        <span
          className={`flex-shrink-0 overflow-hidden rounded bg-slate-100 text-slate-400 flex items-center justify-center ${
            big ? "w-full aspect-[4/5]" : "h-7 w-7"
          } ${!thumb ? "border border-dashed border-slate-300" : ""}`}
        >
          <Thumb item={item} fallback={<span className="scale-75"><Icon /></span>} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1 text-[10px] font-medium text-slate-500">
            {timeKey(item.scheduledAt)}
            <span className="text-slate-300">·</span>
            {PLANNER_FORMAT_LABELS[item.format]}
            {item.status === "SCHEDULED" && item.autoPublish && !item.approval?.match(/PENDING|CHANGES/) && (
              <span className="text-brand-600" aria-label="Automática">⚡</span>
            )}
          </span>
          <span className="block truncate text-[11px] leading-tight text-slate-700">{item.title}</span>
          {big && <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] ${st.tone}`}>{st.label}</span>}
        </span>
      </span>
    </button>
  );
}

function QueueList({ items, onOpen }: { items: PlannerItem[]; onOpen: (i: PlannerItem) => void }) {
  const now = Date.now();
  const upcoming = items.filter((i) => i.status !== "PUBLISHED" && new Date(i.scheduledAt).getTime() >= now - 24 * 3600 * 1000);
  const failed = items.filter((i) => i.status === "FAILED");
  const published = items
    .filter((i) => i.status === "PUBLISHED")
    .sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))
    .slice(0, 10);

  const row = (i: PlannerItem) => {
    const st = visualState(i);
    const Icon = FORMAT_ICONS[i.format];
    return (
      <li key={i.id}>
        <button onClick={() => onOpen(i)} className="w-full flex items-center gap-3 p-3 text-left hover:bg-slate-50">
          <span className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
            <Thumb item={i} fallback={<Icon />} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-slate-500">
              {longDay(dayKey(i.scheduledAt))} · {timeKey(i.scheduledAt)} · {PLANNER_FORMAT_LABELS[i.format]}
            </span>
            <span className="block truncate text-sm text-slate-800">{i.title}</span>
            {i.errorMessage && <span className="block truncate text-xs text-red-600">{i.errorMessage}</span>}
            {i.fbState === "FAILED" && <span className="block truncate text-xs text-red-600">Facebook: {i.fbError ?? "no se pudo publicar"}</span>}
          </span>
          <span className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${st.tone}`}>{st.label}</span>
        </button>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      {failed.length > 0 && (
        <section className="card overflow-hidden border-red-200">
          <h3 className="px-3 py-2 text-xs font-semibold text-red-700 bg-red-50">Con error</h3>
          <ul className="divide-y divide-slate-100">{failed.map(row)}</ul>
        </section>
      )}
      <section className="card overflow-hidden">
        <h3 className="px-3 py-2 text-xs font-semibold text-slate-500 bg-slate-50">Próximas</h3>
        {upcoming.length ? (
          <ul className="divide-y divide-slate-100">{upcoming.filter((i) => i.status !== "FAILED").map(row)}</ul>
        ) : (
          <p className="p-6 text-center text-sm text-slate-400">No hay nada programado.</p>
        )}
      </section>
      {published.length > 0 && (
        <section className="card overflow-hidden">
          <h3 className="px-3 py-2 text-xs font-semibold text-slate-500 bg-slate-50">Publicadas hace poco</h3>
          <ul className="divide-y divide-slate-100">{published.map(row)}</ul>
        </section>
      )}
    </div>
  );
}

function Legend() {
  const entries: [string, string][] = [
    ["bg-violet-400", "Pendiente de aprobación"],
    ["bg-brand-600", "Programado ⚡ (sale solo)"],
    ["bg-amber-400", "Subir a mano"],
    ["bg-indigo-300", "Borrador"],
    ["bg-slate-300", "Sin archivo (del plan)"],
    ["bg-emerald-400", "Publicado"],
    ["bg-red-400", "Error"],
  ];
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
      {entries.map(([c, l]) => (
        <span key={l} className="flex items-center gap-1.5">
          <span className={`h-2.5 w-[3px] rounded ${c}`} />
          {l}
        </span>
      ))}
      <span className="text-slate-400">Arrastra una pieza a otro día para moverla.</span>
    </div>
  );
}
