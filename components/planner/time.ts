// Fechas del Planificador siempre en hora de Madrid (igual que el resto de
// Nexalya), venga de donde venga el navegador.

const TZ = "Europe/Madrid";

const partsFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function madridParts(iso: string | Date) {
  const parts = Object.fromEntries(
    partsFmt.formatToParts(typeof iso === "string" ? new Date(iso) : iso).map((p) => [p.type, p.value])
  );
  return {
    y: Number(parts.year),
    m: Number(parts.month),
    d: Number(parts.day),
    hh: Number(parts.hour),
    mm: Number(parts.minute),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-11-16" del día en Madrid */
export function dayKey(iso: string | Date): string {
  const p = madridParts(iso);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/** "18:30" en Madrid */
export function timeKey(iso: string | Date): string {
  const p = madridParts(iso);
  return `${pad(p.hh)}:${pad(p.mm)}`;
}

/** Fecha y hora de Madrid ("2026-11-16", "18:30") → ISO UTC */
export function madridToIso(date: string, time: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const p = madridParts(new Date(guess));
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm);
  return new Date(guess - (asUtc - guess)).toISOString();
}

/** Suma días a una clave "YYYY-MM-DD" (aritmética de calendario pura). */
export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 0 = lunes … 6 = domingo */
export function weekday(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function monthTitle(y: number, m: number): string {
  const s = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 15))
  );
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function longDay(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  const s = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d))
  );
  return s.charAt(0).toUpperCase() + s.slice(1);
}
