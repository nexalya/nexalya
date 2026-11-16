/**
 * Reglas del Planificador, compartidas por la pantalla (avisos en el
 * compositor) y el servidor (no deja programar algo que Instagram vaya a
 * rechazar). Sin dependencias de Node: se importa también desde el
 * navegador.
 */

export const PLANNER_FORMATS = ["REEL", "POST", "CARRUSEL", "STORY"] as const;
export type PlannerFormat = (typeof PLANNER_FORMATS)[number];

export const PLANNER_FORMAT_LABELS: Record<PlannerFormat, string> = {
  REEL: "Reel",
  POST: "Post",
  CARRUSEL: "Carrusel",
  STORY: "Historia",
};

export interface PlannerMedia {
  key: string;
  kind: "image" | "video";
  name: string;
  size: number;
  width: number;
  height: number;
  /** segundos, solo vídeo */
  duration?: number;
  /** portada JPG de un vídeo (primer fotograma elegido), también clave de media */
  thumbKey?: string;
}

export const CAPTION_MAX = 2200;
export const HASHTAGS_MAX = 30;
export const MENTIONS_MAX = 20;

export function parseMedia(json: string | null | undefined): PlannerMedia[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as PlannerMedia[]) : [];
  } catch {
    return [];
  }
}

export function countHashtags(caption: string): number {
  return (caption.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? []).length;
}

export function countMentions(caption: string): number {
  return (caption.match(/(^|\s)@[\w.]+/g) ?? []).length;
}

export interface Issue {
  level: "error" | "warning";
  text: string;
}

function ratioLabel(w: number, h: number) {
  return `${w}×${h}`;
}

/**
 * Lo que Instagram exige (errores: no se puede programar) y lo que
 * recomienda (avisos: se puede, pero se verá recortado o peor).
 */
export function validatePublication(format: PlannerFormat, media: PlannerMedia[], caption: string): Issue[] {
  const issues: Issue[] = [];
  const err = (text: string) => issues.push({ level: "error", text });
  const warn = (text: string) => issues.push({ level: "warning", text });

  if (caption.length > CAPTION_MAX) err(`El texto supera los ${CAPTION_MAX} caracteres.`);
  if (countHashtags(caption) > HASHTAGS_MAX) err(`Instagram admite como máximo ${HASHTAGS_MAX} hashtags.`);
  if (countMentions(caption) > MENTIONS_MAX) err(`Instagram admite como máximo ${MENTIONS_MAX} menciones.`);

  if (media.length === 0) {
    err("Falta subir el archivo.");
    return issues;
  }

  const feedRatioOk = (m: PlannerMedia) => {
    const r = m.width / m.height;
    return r >= 0.79 && r <= 1.92;
  };
  const isVertical916 = (m: PlannerMedia) => Math.abs(m.width / m.height - 9 / 16) < 0.03;

  switch (format) {
    case "REEL": {
      if (media.length !== 1 || media[0].kind !== "video") {
        err("Un reel es un único vídeo.");
        break;
      }
      const v = media[0];
      if (v.duration !== undefined && v.duration < 3) err("El reel dura menos de 3 segundos.");
      if (v.duration !== undefined && v.duration > 15 * 60) err("El reel dura más de 15 minutos.");
      if (!isVertical916(v)) warn(`El vídeo es ${ratioLabel(v.width, v.height)}; los reels se ven mejor en vertical 9:16.`);
      break;
    }
    case "POST": {
      if (media.length !== 1 || media[0].kind !== "image") {
        err("Un post es una única imagen (para vídeo, usa Reel).");
        break;
      }
      if (!feedRatioOk(media[0])) err("La imagen debe estar entre 4:5 (vertical) y 1.91:1 (horizontal).");
      break;
    }
    case "CARRUSEL": {
      if (media.length < 2) err("Un carrusel necesita al menos 2 diapositivas.");
      if (media.length > 10) err("Un carrusel admite como máximo 10 diapositivas.");
      media.forEach((m, i) => {
        if (m.kind === "image" && !feedRatioOk(m)) err(`Diapositiva ${i + 1}: debe estar entre 4:5 y 1.91:1.`);
        if (m.kind === "video" && m.duration !== undefined && (m.duration < 3 || m.duration > 60)) {
          err(`Diapositiva ${i + 1}: los vídeos de carrusel duran entre 3 y 60 segundos.`);
        }
      });
      const first = media[0];
      if (media.some((m) => Math.abs(m.width / m.height - first.width / first.height) > 0.02)) {
        warn("Las diapositivas tienen proporciones distintas; Instagram las recorta todas a la de la primera.");
      }
      break;
    }
    case "STORY": {
      if (media.length !== 1) {
        err("Una historia es una única imagen o vídeo.");
        break;
      }
      const s = media[0];
      if (s.kind === "video" && s.duration !== undefined && s.duration > 60) err("La historia en vídeo dura más de 60 segundos.");
      if (!isVertical916(s)) warn(`El archivo es ${ratioLabel(s.width, s.height)}; las historias van en vertical 9:16.`);
      if (caption.trim()) warn("Instagram no muestra texto en las historias publicadas por API; el texto solo queda como nota.");
      break;
    }
  }
  return issues;
}

export interface PubData {
  /** contenedor principal (post, reel, historia o el carrusel) */
  containerId?: string;
  /** bytes ya enviados del vídeo principal */
  uploaded?: number;
  /** hijos del carrusel, en orden */
  children?: { key: string; containerId?: string; uploaded?: number }[];
  step?: string;
  startedAt?: string;
}

export const PUB_STATE_LABELS: Record<string, string> = {
  UPLOADING: "Subiendo a Instagram",
  PROCESSING: "Instagram lo está procesando",
  READY: "Listo, esperando la hora",
};
