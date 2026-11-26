// Mapa de "mejor momento para publicar" (día × franja horaria). Sin
// dependencias de servidor: lo usa también el componente del navegador.

import type { ScoredPost } from "@/lib/analytics";

const TIME_ZONE = "Europe/Madrid";

export const HOUR_BANDS = ["Mañana", "Mediodía", "Tarde", "Noche"] as const;
const BAND_PHRASE = ["por la mañana", "a mediodía", "por la tarde", "por la noche"];
export const WEEKDAY_SHORT = ["L", "M", "X", "J", "V", "S", "D"];
// cells[weekday][band]: puntuación media (1 = media de la cuenta) y nº de publicaciones
export type BestTimes = { cells: ({ score: number; n: number } | null)[][]; best: string | null; sample: number };

function madridHour(iso: string): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: TIME_ZONE }).format(new Date(iso)));
}
function madridWeekday(iso: string): number {
  const name = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: TIME_ZONE }).format(new Date(iso));
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(name);
}
function band(iso: string): number {
  const h = madridHour(iso);
  return h < 12 ? 0 : h < 16 ? 1 : h < 20 ? 2 : 3;
}

export function computeBestTimes(scored: ScoredPost[]): BestTimes | null {
  const acc: { sum: number; n: number }[][] = Array.from({ length: 7 }, () => Array.from({ length: 4 }, () => ({ sum: 0, n: 0 })));
  let sample = 0;
  for (const p of scored) {
    if (p.score === null) continue;
    const cell = acc[madridWeekday(p.timestamp)][band(p.timestamp)];
    cell.sum += p.score;
    cell.n++;
    sample++;
  }
  if (sample < 4) return null;
  const cells = acc.map((row) => row.map((c) => (c.n ? { score: c.sum / c.n, n: c.n } : null)));
  let best: { w: number; b: number; score: number } | null = null;
  cells.forEach((row, w) =>
    row.forEach((c, b) => {
      // Solo se recomienda un hueco con al menos 2 publicaciones (uno solo puede ser casualidad).
      if (c && c.n >= 2 && (!best || c.score > best.score)) best = { w, b, score: c.score };
    })
  );
  const DAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
  const b = best as { w: number; b: number; score: number } | null;
  return {
    cells,
    sample,
    best: b ? `${DAYS[b.w]} ${BAND_PHRASE[b.b]} (${b.score.toLocaleString("es-ES", { maximumFractionDigits: 1 })}× la media)` : null,
  };
}
