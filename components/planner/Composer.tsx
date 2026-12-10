"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CAPTION_MAX,
  HASHTAGS_MAX,
  PLANNER_FORMATS,
  PLANNER_FORMAT_LABELS,
  countHashtags,
  countMentions,
  validatePublication,
  type PlannerFormat,
  type PlannerMedia,
} from "@/lib/planner";
import { FORMAT_ICONS } from "@/components/ContentFormatIcons";
import { dayKey, madridToIso, timeKey, longDay } from "@/components/planner/time";
import { grabFrame, prepareFile, uploadBlob, uploadPrepared } from "@/components/planner/upload";
import type { PlannerAccount, PlannerItem } from "@/components/planner/types";

type Slot = {
  id: string;
  name: string;
  kind: "image" | "video";
  previewUrl: string;
  /** para vídeos: URL reproducible (local mientras se sube, /api/media después) */
  videoUrl?: string;
  progress: number;
  error?: string;
  media?: PlannerMedia;
};

type PublishProgress = {
  label: string;
  progress?: number;
  done?: boolean;
  failed?: boolean;
  permalink?: string | null;
};

const ACCEPT: Record<PlannerFormat, string> = {
  REEL: "video/mp4,video/quicktime,.mp4,.mov",
  POST: "image/*",
  CARRUSEL: "image/*,video/mp4,video/quicktime,.mp4,.mov",
  STORY: "image/*,video/mp4,video/quicktime,.mp4,.mov",
};

const HELP: Record<PlannerFormat, string> = {
  REEL: "Un vídeo vertical 9:16, de 3 s a 15 min, MP4 o MOV (máx. 300 MB).",
  POST: "Una imagen entre 4:5 y 1.91:1. PNG o WebP se convierten a JPG solos.",
  CARRUSEL: "De 2 a 10 imágenes o vídeos (de 3 a 60 s). Todas con la misma proporción.",
  STORY: "Una imagen o un vídeo vertical 9:16 (vídeo hasta 60 s).",
};

let slotSeq = 0;
const newSlotId = () => `s${++slotSeq}`;

function slotFromMedia(m: PlannerMedia): Slot {
  return {
    id: newSlotId(),
    name: m.name,
    kind: m.kind,
    previewUrl: m.kind === "video" && !m.thumbKey ? "" : `/api/media/${m.thumbKey ?? m.key}`,
    videoUrl: m.kind === "video" ? `/api/media/${m.key}` : undefined,
    progress: 1,
    media: m,
  };
}

function formatBytes(n: number) {
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;
}

export default function Composer({
  account,
  item,
  initialDay,
  onClose,
  onSaved,
}: {
  account: PlannerAccount;
  item: PlannerItem | null;
  initialDay: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const locked = item?.status === "PUBLISHED" || item?.pubState === "UPLOADING" || item?.pubState === "PROCESSING";
  const [format, setFormat] = useState<PlannerFormat>(item?.format ?? "REEL");
  const [slots, setSlots] = useState<Slot[]>(() => (item?.media ?? []).map(slotFromMedia));
  const [caption, setCaption] = useState(item?.caption ?? "");
  const defaultDay = initialDay ?? dayKey(new Date(Date.now() + 24 * 3600 * 1000));
  const [date, setDate] = useState(item ? dayKey(item.scheduledAt) : defaultDay);
  const [time, setTime] = useState(item ? timeKey(item.scheduledAt) : "13:00");
  const [autoPublish, setAutoPublish] = useState(item ? item.autoPublish || item.status !== "SCHEDULED" : true);
  const [shareToFeed, setShareToFeed] = useState(item?.shareToFeed ?? true);
  // null = automático: los reels llevan la etiqueta de IA, el resto no.
  const [aiLabel, setAiLabel] = useState<boolean | null>(item?.aiLabel ?? null);
  const aiLabelOn = aiLabel ?? (format === "REEL" || slots.some((x) => x.kind === "video"));
  // Página de Facebook: null = sí (si el cliente la tiene conectada).
  const [fbPublish, setFbPublish] = useState<boolean>(item?.fbPublish ?? true);
  const [fbCaption, setFbCaption] = useState(item?.fbCaption ?? "");
  const [fbOwnText, setFbOwnText] = useState(!!item?.fbCaption);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publish, setPublish] = useState<PublishProgress | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [coverTime, setCoverTime] = useState(1);
  const [coverBusy, setCoverBusy] = useState(false);
  const [needsApproval, setNeedsApproval] = useState(!!item?.approval);
  const [figmaUrl, setFigmaUrl] = useState(item?.figmaUrl ?? "");
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [askChanges, setAskChanges] = useState(false);
  const [changesNote, setChangesNote] = useState("");
  const awaitingOk = item?.approval === "PENDING" || item?.approval === "CHANGES";
  const fileInput = useRef<HTMLInputElement>(null);

  // Cerrar con Escape (salvo mientras se publica).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !publish) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, publish]);

  const uploaded = slots.filter((s) => s.media).map((s) => s.media!);
  const uploading = slots.some((s) => !s.media && !s.error);
  const issues = useMemo(() => validatePublication(format, uploaded, caption), [format, uploaded, caption]);
  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level === "warning");
  const isPast = new Date(madridToIso(date, time)).getTime() < Date.now() - 60_000;
  const multi = format === "CARRUSEL";

  function patchSlot(id: string, patch: Partial<Slot>) {
    setSlots((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  async function addFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    const chosen = multi ? list.slice(0, Math.max(0, 10 - slots.length)) : list.slice(0, 1);
    for (const file of chosen) {
      const id = newSlotId();
      const isVideo = /^video\//.test(file.type) || /\.(mp4|mov)$/i.test(file.name);
      const placeholder: Slot = { id, name: file.name, kind: isVideo ? "video" : "image", previewUrl: "", progress: 0 };
      setSlots((prev) => (multi ? [...prev, placeholder] : [placeholder]));
      try {
        const prepared = await prepareFile(file);
        patchSlot(id, {
          name: prepared.name,
          kind: prepared.kind,
          previewUrl: prepared.kind === "image" ? prepared.previewUrl : "",
          videoUrl: prepared.kind === "video" ? prepared.previewUrl : undefined,
        });
        if (prepared.kind === "video") {
          grabFrame(prepared.previewUrl, 1)
            .then((b) => patchSlot(id, { previewUrl: URL.createObjectURL(b) }))
            .catch(() => {});
        }
        const media = await uploadPrepared(account.clientId, prepared, (f) => patchSlot(id, { progress: f }));
        patchSlot(id, { media, progress: 1 });
      } catch (err) {
        patchSlot(id, { error: (err as Error).message });
      }
    }
  }

  function move(id: string, dir: -1 | 1) {
    setSlots((prev) => {
      const i = prev.findIndex((s) => s.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  async function changeCover() {
    const slot = slots[0];
    if (!slot?.media || !slot.videoUrl) return;
    setCoverBusy(true);
    try {
      const frame = await grabFrame(slot.videoUrl, coverTime);
      const thumbKey = await uploadBlob(account.clientId, frame, slot.name.replace(/\.\w+$/, "-portada.jpg"), "image/jpeg");
      patchSlot(slot.id, { previewUrl: URL.createObjectURL(frame), media: { ...slot.media, thumbKey } });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCoverBusy(false);
    }
  }

  async function save(mode: "draft" | "schedule" | "now") {
    setError(null);
    if (mode === "now" && !confirm(`Se publicará ahora mismo en ${account.handle ?? "Instagram"}. ¿Seguir?`)) return;
    setSaving(true);
    try {
      const body = {
        clientId: account.clientId,
        caption,
        format,
        media: uploaded,
        scheduledAt: madridToIso(date, time),
        autoPublish,
        shareToFeed,
        aiLabel,
        ...(account.facebookPage ? { fbPublish, fbCaption: fbOwnText ? fbCaption : null } : {}),
        mode,
        needsApproval,
        figmaUrl: figmaUrl.trim() || null,
      };
      const res = await fetch(item ? `/api/planner/${item.id}` : "/api/planner", {
        method: item ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error ?? "No se pudo guardar.");
      if (mode === "now") {
        await runPublishNow(data.id);
      } else {
        onSaved();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function runPublishNow(id: string) {
    setPublish({ label: "Preparando…" });
    for (let i = 0; i < 90; i++) {
      const res = await fetch(`/api/content/${id}/publish-step`, { method: "POST" });
      const r = (await res.json().catch(() => ({}))) as {
        status?: string;
        pubState?: string | null;
        progress?: number;
        errorMessage?: string | null;
        permalink?: string | null;
        busy?: boolean;
        error?: string;
        fbState?: string | null;
        fbError?: string | null;
      };
      if (!res.ok) {
        setPublish({ label: r.error ?? "No se pudo publicar.", failed: true });
        return;
      }
      if (r.status === "PUBLISHED" && r.fbState === "WORKING") {
        setPublish({ label: "Publicado en Instagram. Publicando en Facebook…" });
        await new Promise((res2) => setTimeout(res2, 2500));
        continue;
      }
      if (r.status === "PUBLISHED") {
        const label =
          r.fbState === "PUBLISHED"
            ? "Publicado en Instagram y en Facebook"
            : r.fbState === "FAILED"
              ? `Publicado en Instagram. En Facebook no se pudo: ${r.fbError ?? "error"}`
              : "Publicado en Instagram";
        setPublish({ label, done: true, permalink: r.permalink });
        return;
      }
      if (r.status === "FAILED") {
        setPublish({ label: r.errorMessage ?? "Instagram rechazó la publicación.", failed: true });
        return;
      }
      if (r.pubState === "UPLOADING") setPublish({ label: "Subiendo a Instagram", progress: r.progress });
      else if (r.pubState === "PROCESSING") setPublish({ label: "Instagram lo está procesando…" });
      else if (r.errorMessage) setPublish({ label: r.errorMessage });
      await new Promise((res2) => setTimeout(res2, r.busy || r.pubState === "PROCESSING" ? 2500 : 300));
    }
    setPublish({
      label: "Sigue procesándose. Puedes cerrar: se terminará de publicar sola en unos minutos.",
      done: true,
    });
  }

  async function decide(decision: "APPROVED" | "CHANGES") {
    if (!item) return;
    setApprovalBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/planner/${item.id}/approval`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note: changesNote }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar la decisión.");
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setApprovalBusy(false);
    }
  }

  async function remove() {
    if (!item || !confirm("¿Eliminar esta publicación del calendario?")) return;
    const res = await fetch(`/api/content/${item.id}`, { method: "DELETE" });
    if (res.ok) onSaved();
    else setError("No se pudo eliminar.");
  }

  const hashtags = countHashtags(caption);
  const mentions = countMentions(caption);
  const FormatIcon = FORMAT_ICONS[format];

  return (
    <div className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-slate-900/40 backdrop-blur-[2px] sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={item ? "Editar publicación" : "Nueva publicación"}
        className="relative bg-white w-full max-w-5xl sm:rounded-2xl shadow-xl flex flex-col max-h-full overflow-hidden"
      >
        {/* Cabecera */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-brand-600"><FormatIcon /></span>
            <h2 className="font-semibold text-slate-800 truncate">
              {item ? "Editar publicación" : "Nueva publicación"}
              <span className="font-normal text-slate-400"> · {account.handle ?? account.name}</span>
            </h2>
          </div>
          <button onClick={onClose} className="h-8 w-8 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="grid lg:grid-cols-[1fr_340px]">
            {/* Formulario */}
            <div className="p-5 space-y-6 min-w-0">
              {locked && (
                <p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-sm text-slate-600">
                  {item?.status === "PUBLISHED"
                    ? "Ya está publicada: solo se puede consultar."
                    : "Se está subiendo a Instagram ahora mismo. Espera a que termine para cambiar algo."}
                </p>
              )}

              {item && awaitingOk && !locked && (
                <div className="rounded-xl border border-violet-200 bg-violet-50 p-4">
                  <p className="text-sm font-medium text-violet-900">
                    {item.approval === "CHANGES" ? "Pediste cambios en esta pieza" : "Esperando tu aprobación"}
                  </p>
                  <p className="mt-0.5 text-xs text-violet-700">
                    {item.approval === "CHANGES"
                      ? item.approvalNote
                      : "No se publicará hasta que la apruebes. Revísala en Figma antes de dar el OK."}
                  </p>
                  {askChanges ? (
                    <div className="mt-3 space-y-2">
                      <textarea
                        rows={2}
                        value={changesNote}
                        onChange={(e) => setChangesNote(e.target.value)}
                        placeholder="Qué hay que cambiar"
                        className="input bg-white"
                      />
                      <div className="flex gap-2">
                        <button onClick={() => decide("CHANGES")} disabled={approvalBusy} className="btn-primary text-xs px-3 py-1.5">
                          Enviar cambios
                        </button>
                        <button onClick={() => setAskChanges(false)} className="btn-secondary text-xs px-3 py-1.5">
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {item.figmaUrl && (
                        <a href={item.figmaUrl} target="_blank" rel="noreferrer" className="btn-secondary text-xs px-3 py-1.5 bg-white">
                          Ver en Figma ↗
                        </a>
                      )}
                      <button onClick={() => decide("APPROVED")} disabled={approvalBusy} className="btn text-xs px-3 py-1.5 bg-violet-600 text-white hover:bg-violet-700">
                        {approvalBusy ? "Guardando…" : "Aprobar"}
                      </button>
                      <button onClick={() => setAskChanges(true)} className="btn-secondary text-xs px-3 py-1.5 bg-white">
                        Pedir cambios
                      </button>
                    </div>
                  )}
                </div>
              )}
              {item?.approval === "APPROVED" && item.approvalNote && (
                <p className="text-xs text-emerald-700">✓ {item.approvalNote}</p>
              )}

              <fieldset disabled={locked || saving || !!publish} className="space-y-6 disabled:opacity-90">
                <div>
                  <span className="label">Formato</span>
                  <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-slate-100 p-1">
                    {PLANNER_FORMATS.map((f) => {
                      const Icon = FORMAT_ICONS[f];
                      const active = f === format;
                      return (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFormat(f)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition-colors ${
                            active ? "bg-white text-brand-700 shadow-sm" : "text-slate-500 hover:text-slate-700"
                          }`}
                        >
                          <span className="scale-90"><Icon /></span>
                          {PLANNER_FORMAT_LABELS[f]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <span className="label">{multi ? `Diapositivas (${slots.length}/10)` : "Archivo"}</span>
                  {(multi || slots.length === 0) && (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(true);
                      }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOver(false);
                        addFiles(e.dataTransfer.files);
                      }}
                      onClick={() => fileInput.current?.click()}
                      className={`cursor-pointer rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
                        dragOver ? "border-brand-500 bg-brand-50" : "border-slate-200 hover:border-brand-300 hover:bg-slate-50"
                      }`}
                    >
                      <p className="text-sm font-medium text-slate-700">Arrastra aquí o pulsa para elegir</p>
                      <p className="text-xs text-slate-400 mt-1">{HELP[format]}</p>
                    </div>
                  )}
                  <input
                    ref={fileInput}
                    type="file"
                    hidden
                    multiple={multi}
                    accept={ACCEPT[format]}
                    onChange={(e) => {
                      if (e.target.files) addFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />

                  {slots.length > 0 && (
                    <ul className="mt-3 space-y-2">
                      {slots.map((s, i) => (
                        <li key={s.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-2">
                          <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-slate-100 relative">
                            {s.previewUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={s.previewUrl} alt="" className="h-full w-full object-cover" />
                            ) : s.videoUrl ? (
                              <video src={`${s.videoUrl}#t=0.5`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                            ) : null}
                            {s.kind === "video" && (
                              <span className="absolute bottom-0.5 right-0.5 rounded bg-black/60 px-1 text-[9px] text-white">
                                {s.media?.duration ? `${Math.round(s.media.duration)} s` : "vídeo"}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm text-slate-700">
                              {multi && <span className="text-slate-400">{i + 1}. </span>}
                              {s.name}
                            </p>
                            {s.error ? (
                              <p className="text-xs text-red-600">{s.error}</p>
                            ) : s.media ? (
                              <p className="text-xs text-slate-400">
                                {s.media.width}×{s.media.height} · {formatBytes(s.media.size)}
                              </p>
                            ) : (
                              <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full bg-brand-500 transition-[width] duration-300"
                                  style={{ width: `${Math.round(s.progress * 100)}%` }}
                                />
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-0.5 text-slate-400">
                            {multi && (
                              <>
                                <button type="button" onClick={() => move(s.id, -1)} disabled={i === 0} className="h-7 w-7 rounded hover:bg-slate-100 disabled:opacity-30" aria-label="Subir">↑</button>
                                <button type="button" onClick={() => move(s.id, 1)} disabled={i === slots.length - 1} className="h-7 w-7 rounded hover:bg-slate-100 disabled:opacity-30" aria-label="Bajar">↓</button>
                              </>
                            )}
                            {!multi && (
                              <button type="button" onClick={() => fileInput.current?.click()} className="h-7 rounded px-2 text-xs hover:bg-slate-100">
                                Cambiar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSlots((prev) => prev.filter((x) => x.id !== s.id))}
                              className="h-7 w-7 rounded hover:bg-red-50 hover:text-red-600"
                              aria-label="Quitar"
                            >
                              ✕
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {format === "REEL" && slots[0]?.media && slots[0].videoUrl && (
                    <div className="mt-3 rounded-xl bg-slate-50 p-3">
                      <span className="text-xs font-medium text-slate-600">Portada: fotograma del segundo {coverTime.toFixed(1)}</span>
                      <div className="mt-1.5 flex items-center gap-3">
                        <input
                          type="range"
                          min={0}
                          max={Math.max(1, slots[0].media.duration ?? 10)}
                          step={0.1}
                          value={coverTime}
                          onChange={(e) => setCoverTime(Number(e.target.value))}
                          className="flex-1 accent-brand-600"
                        />
                        <button type="button" onClick={changeCover} disabled={coverBusy} className="btn-secondary text-xs px-3 py-1.5">
                          {coverBusy ? "Guardando…" : "Usar este fotograma"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="label" htmlFor="planner-caption">
                    {format === "STORY" ? "Nota interna (no sale en la historia)" : "Texto de la publicación"}
                  </label>
                  <textarea
                    id="planner-caption"
                    rows={7}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder={format === "STORY" ? "Opcional" : "Escribe el copy, con sus hashtags y menciones…"}
                    className="input resize-y leading-relaxed"
                  />
                  <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-400">
                    <span className={caption.length > CAPTION_MAX ? "text-red-600" : ""}>
                      {caption.length.toLocaleString("es-ES")} / {CAPTION_MAX.toLocaleString("es-ES")}
                    </span>
                    <span className={hashtags > HASHTAGS_MAX ? "text-red-600" : ""}>
                      {hashtags} {hashtags === 1 ? "hashtag" : "hashtags"}
                    </span>
                    <span>{mentions} {mentions === 1 ? "mención" : "menciones"}</span>
                  </div>
                </div>

                {format === "REEL" && (
                  <label className="flex items-center gap-2.5 text-sm text-slate-700">
                    <input type="checkbox" checked={shareToFeed} onChange={(e) => setShareToFeed(e.target.checked)} className="h-4 w-4 accent-brand-600" />
                    Mostrar también en la cuadrícula del perfil
                  </label>
                )}

                <label className="flex items-start gap-2.5 text-sm text-slate-700">
                  <input type="checkbox" checked={aiLabelOn} onChange={(e) => setAiLabel(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
                  <span>
                    Marcar como contenido hecho con IA
                    <span className="block text-xs text-slate-400">Instagram le pone la etiqueta «Info de IA». Los reels y los vídeos van marcados por defecto.</span>
                  </span>
                </label>

                {account.facebookPage && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3 space-y-2.5">
                    <label className="flex items-start gap-2.5 text-sm text-slate-700">
                      <input type="checkbox" checked={fbPublish} onChange={(e) => setFbPublish(e.target.checked)} className="mt-0.5 h-4 w-4 accent-sky-600" />
                      <span>
                        Publicar también en Facebook
                        <span className="block text-xs text-slate-500">En la página «{account.facebookPage}», justo después de Instagram.</span>
                      </span>
                    </label>
                    {fbPublish && format !== "STORY" && (
                      <>
                        <label className="flex items-center gap-2.5 text-xs text-slate-600 pl-6">
                          <input type="checkbox" checked={fbOwnText} onChange={(e) => setFbOwnText(e.target.checked)} className="h-3.5 w-3.5 accent-sky-600" />
                          Usar otro texto en Facebook
                        </label>
                        {fbOwnText && (
                          <textarea
                            rows={5}
                            value={fbCaption}
                            onChange={(e) => setFbCaption(e.target.value)}
                            placeholder="Texto para Facebook (si lo dejas vacío, se usa el de Instagram)"
                            className="input resize-y leading-relaxed text-sm"
                          />
                        )}
                      </>
                    )}
                    {item?.fbState && (
                      <p className={`text-xs ${item.fbState === "FAILED" ? "text-red-600" : "text-sky-800"}`}>
                        {item.fbState === "PUBLISHED" ? (
                          <>
                            ✓ Publicada en Facebook
                            {item.fbPermalink && (
                              <>
                                {" · "}
                                <a href={item.fbPermalink} target="_blank" rel="noreferrer" className="underline">Ver</a>
                              </>
                            )}
                          </>
                        ) : item.fbState === "FAILED" ? (
                          `No se pudo publicar en Facebook: ${item.fbError ?? "error"}`
                        ) : (
                          item.fbError ?? "Publicándose en Facebook…"
                        )}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <span className="label">Fecha y hora (Madrid)</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input w-auto" />
                    <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="input w-auto" />
                    <span className="text-xs text-slate-400">{longDay(date)}</span>
                  </div>
                  {isPast && <p className="mt-1 text-xs text-amber-700">Esa hora ya ha pasado.</p>}
                </div>

                <div className="rounded-xl border border-slate-200 p-3 space-y-2.5">
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={needsApproval}
                      onChange={(e) => setNeedsApproval(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-violet-600"
                    />
                    <span>
                      <span className="block text-sm font-medium text-slate-800">Necesita aprobación antes de publicarse</span>
                      <span className="block text-xs text-slate-500 mt-0.5">
                        Queda en «Pendiente de aprobación» hasta que alguien la apruebe aquí.
                      </span>
                    </span>
                  </label>
                  <input
                    type="url"
                    value={figmaUrl}
                    onChange={(e) => setFigmaUrl(e.target.value)}
                    placeholder="Enlace al diseño en Figma (opcional)"
                    className="input"
                  />
                </div>

                <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
                  <input
                    type="checkbox"
                    checked={autoPublish}
                    onChange={(e) => setAutoPublish(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-brand-600"
                  />
                  <span>
                    <span className="block text-sm font-medium text-slate-800">Publicar automáticamente a esa hora</span>
                    <span className="block text-xs text-slate-500 mt-0.5">
                      {account.connected
                        ? "Nexalya lo sube a Instagram sola, sin que nadie tenga que estar conectado."
                        : "Este cliente aún no tiene Instagram conectado: quedará en el calendario, pero no saldrá sola."}
                    </span>
                  </span>
                </label>
              </fieldset>

              {(errors.length > 0 || warnings.length > 0) && slots.length > 0 && (
                <ul className="space-y-1">
                  {errors.map((i) => (
                    <li key={i.text} className="text-sm text-red-700">• {i.text}</li>
                  ))}
                  {warnings.map((i) => (
                    <li key={i.text} className="text-sm text-amber-700">• {i.text}</li>
                  ))}
                </ul>
              )}
              {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            </div>

            {/* Vista previa */}
            <div className="border-t lg:border-t-0 lg:border-l border-slate-100 bg-slate-50 p-5">
              <div className="lg:sticky lg:top-0">
                <p className="text-xs font-medium text-slate-500 mb-3">Vista previa</p>
                <PhonePreview format={format} slots={slots} caption={caption} account={account} />
              </div>
            </div>
          </div>
        </div>

        {/* Pie */}
        <div className="flex flex-wrap items-center gap-2 px-5 py-3.5 border-t border-slate-100 bg-white">
          {item && !locked && (
            <button onClick={remove} className="text-sm text-slate-400 hover:text-red-600 mr-auto">
              Eliminar
            </button>
          )}
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {!locked && (
              <>
                <button onClick={() => save("draft")} disabled={saving || uploading || !!publish} className="btn-secondary">
                  Guardar borrador
                </button>
                <button
                  onClick={() => save("now")}
                  disabled={saving || uploading || !!publish || errors.length > 0 || !account.connected || (needsApproval && item?.approval !== "APPROVED")}
                  title={
                    !account.connected
                      ? "Conecta primero el Instagram del cliente"
                      : needsApproval && item?.approval !== "APPROVED"
                        ? "Primero hay que aprobarla"
                        : undefined
                  }
                  className="btn-secondary"
                >
                  Publicar ahora
                </button>
                <button
                  onClick={() => save("schedule")}
                  disabled={saving || uploading || !!publish || (autoPublish && (errors.length > 0 || isPast))}
                  className="btn-primary"
                >
                  {saving ? "Guardando…" : uploading ? "Subiendo archivos…" : autoPublish ? "Programar" : "Guardar en el calendario"}
                </button>
              </>
            )}
            {locked && (
              <button onClick={onClose} className="btn-secondary">
                Cerrar
              </button>
            )}
          </div>
        </div>

        {publish && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/85 backdrop-blur-sm">
            <div className="card w-[min(92vw,380px)] p-6 text-center" role="status" aria-live="polite">
              <p className={`font-medium ${publish.failed ? "text-red-700" : publish.done ? "text-emerald-700" : "text-slate-800"}`}>
                {publish.label}
              </p>
              {!publish.done && !publish.failed && (
                <div className="mt-4 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full bg-brand-500 ${publish.progress === undefined ? "w-1/3 animate-pulse" : "transition-[width] duration-300"}`}
                    style={publish.progress !== undefined ? { width: `${Math.round(publish.progress * 100)}%` } : undefined}
                  />
                </div>
              )}
              {(publish.done || publish.failed) && (
                <div className="mt-5 flex justify-center gap-2">
                  {publish.permalink && (
                    <a href={publish.permalink} target="_blank" rel="noreferrer" className="btn-secondary">
                      Ver en Instagram
                    </a>
                  )}
                  <button onClick={onSaved} className="btn-primary">
                    Volver al planificador
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PhonePreview({
  format,
  slots,
  caption,
  account,
}: {
  format: PlannerFormat;
  slots: Slot[];
  caption: string;
  account: PlannerAccount;
}) {
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [format, slots.length]);
  const current = slots[Math.min(index, Math.max(0, slots.length - 1))];
  const vertical = format === "REEL" || format === "STORY";
  const first = slots[0]?.media;
  const ratio = vertical ? 9 / 16 : first ? Math.min(1.91, Math.max(0.8, first.width / first.height)) : 4 / 5;
  const handle = (account.handle ?? account.name).replace(/^@/, "");

  const avatar = (
    <span className="h-7 w-7 rounded-full bg-gradient-to-br from-accent-400 to-brand-600 p-[1.5px] flex-shrink-0">
      {account.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={account.avatarUrl} alt="" className="h-full w-full rounded-full object-cover border border-white" />
      ) : (
        <span className="block h-full w-full rounded-full bg-white" />
      )}
    </span>
  );

  const mediaEl = current ? (
    current.kind === "video" && current.videoUrl ? (
      <video
        key={current.videoUrl}
        src={current.videoUrl}
        poster={current.previewUrl || undefined}
        muted
        loop
        playsInline
        autoPlay
        className="h-full w-full object-cover"
      />
    ) : current.previewUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={current.previewUrl} alt="" className="h-full w-full object-cover" />
    ) : null
  ) : (
    <div className="h-full w-full flex items-center justify-center text-xs text-slate-400">Sin archivo</div>
  );

  if (vertical) {
    return (
      <div className="mx-auto w-[240px] rounded-[28px] bg-slate-900 p-2 shadow-lg">
        <div className="relative overflow-hidden rounded-[22px] bg-slate-800" style={{ aspectRatio: "9 / 16" }}>
          {mediaEl}
          {format === "STORY" && (
            <div className="absolute inset-x-0 top-0 p-2.5 bg-gradient-to-b from-black/40 to-transparent">
              <div className="h-0.5 rounded-full bg-white/80" />
              <div className="mt-2 flex items-center gap-2 text-[11px] font-semibold text-white">
                {avatar}
                {handle}
              </div>
            </div>
          )}
          {format === "REEL" && (
            <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/60 to-transparent text-white">
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                {avatar}
                {handle}
              </div>
              {caption && <p className="mt-1.5 text-[11px] leading-snug line-clamp-2 whitespace-pre-line">{caption}</p>}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-[300px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 px-3 py-2.5 text-[12px] font-semibold text-slate-800">
        {avatar}
        {handle}
      </div>
      <div className="relative bg-slate-100" style={{ aspectRatio: String(ratio) }}>
        {mediaEl}
        {format === "CARRUSEL" && slots.length > 1 && (
          <>
            <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">
              {index + 1}/{slots.length}
            </span>
            {index > 0 && (
              <button onClick={() => setIndex(index - 1)} className="absolute left-2 top-1/2 -translate-y-1/2 h-6 w-6 rounded-full bg-white/90 text-xs shadow" aria-label="Anterior">‹</button>
            )}
            {index < slots.length - 1 && (
              <button onClick={() => setIndex(index + 1)} className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 rounded-full bg-white/90 text-xs shadow" aria-label="Siguiente">›</button>
            )}
          </>
        )}
      </div>
      {format === "CARRUSEL" && slots.length > 1 && (
        <div className="flex justify-center gap-1 pt-2">
          {slots.map((s, i) => (
            <span key={s.id} className={`h-1.5 w-1.5 rounded-full ${i === index ? "bg-brand-600" : "bg-slate-300"}`} />
          ))}
        </div>
      )}
      <div className="px-3 py-2.5 text-[12px] leading-snug text-slate-800">
        <p className="line-clamp-3 whitespace-pre-line">
          <span className="font-semibold">{handle}</span> {caption || <span className="text-slate-400">Texto de la publicación</span>}
        </p>
      </div>
    </div>
  );
}
