// Helpers de formato SIN JSX (Reel/Carrusel/Post/Historia), para poder
// usarlos desde código de servidor puro: el generador de planes, la
// analítica, la sincronización y la función en segundo plano de Netlify,
// que no sabe empaquetar componentes de React. Los iconos y etiquetas
// visuales siguen en components/ContentFormatIcons.tsx, que reexporta esto.

// El "formato" real de la pieza viene en productionNotes.format cuando el
// contenido se importó con ese dato; si no está disponible, se cae al
// mediaType (Vídeo/Imagen) para no dejar la pieza sin etiqueta.
export const FORMAT_LABELS: Record<string, string> = {
  REEL: "Vídeo",
  CARRUSEL: "Carrusel",
  POST: "Post",
  STORY: "Historia",
};

export function getFormatKey(item: { mediaType: string; productionNotes: string | null; format?: string | null }): string {
  // Formato elegido en el Planificador: manda sobre lo importado del plan.
  if (item.format && FORMAT_LABELS[item.format]) return item.format;
  if (item.productionNotes) {
    try {
      const parsed = JSON.parse(item.productionNotes) as { format?: string | null };
      if (parsed.format && FORMAT_LABELS[parsed.format]) {
        return parsed.format;
      }
    } catch {
      // productionNotes no es JSON válido; seguimos con el fallback de abajo.
    }
  }
  return item.mediaType === "VIDEO" ? "REEL" : "POST";
}

// Si la pieza trae stories de apoyo ese mismo día (productionNotes.stories),
// se anota junto al formato (ej. "Reel + Stories") para no tener que abrir
// el detalle solo para saber si ese día también toca story.
export function hasStories(productionNotes: string | null): boolean {
  if (!productionNotes) return false;
  try {
    const parsed = JSON.parse(productionNotes) as { stories?: unknown[] };
    return Array.isArray(parsed.stories) && parsed.stories.length > 0;
  } catch {
    return false;
  }
}

// Equivalente de getFormatKey para una publicación real importada de
// Instagram (tabla ig_media), que trae su tipo de la API en vez de
// productionNotes.
export function igFormatKey(m: { productType: string | null; mediaType: string | null }): string {
  if (m.productType === "STORY") return "STORY";
  if (m.productType === "REELS" || m.mediaType === "VIDEO") return "REEL";
  if (m.mediaType === "CAROUSEL_ALBUM") return "CARRUSEL";
  return "POST";
}

export function igTitle(m: { caption: string | null; contentItemTitle?: string | null }): string {
  if (m.contentItemTitle) return m.contentItemTitle;
  const firstLine = (m.caption ?? "").split("\n").find((l) => l.trim()) ?? "";
  return firstLine.trim() || "Sin texto";
}
