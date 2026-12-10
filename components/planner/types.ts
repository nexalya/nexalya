import type { PlannerFormat, PlannerMedia } from "@/lib/planner";

// Lo que la página del Planificador pasa al navegador: SIN el token de
// Instagram del cliente ni ningún otro dato sensible.

export interface PlannerAccount {
  clientId: string;
  name: string;
  handle: string | null;
  avatarUrl: string | null;
  connected: boolean;
  /** Página de Facebook conectada (null = no hay): lo publicado sale también allí. */
  facebookPage: string | null;
}

export interface PlannerItem {
  id: string;
  title: string;
  caption: string;
  format: PlannerFormat;
  media: PlannerMedia[];
  scheduledAt: string;
  status: string;
  autoPublish: boolean;
  shareToFeed: boolean;
  /** Etiqueta «Info de IA»: null = automático (reels sí). */
  aiLabel: boolean | null;
  pubState: string | null;
  errorMessage: string | null;
  permalink: string | null;
  /** PENDING = esperando el OK · APPROVED · CHANGES = pidió cambios · null = no requiere */
  approval: string | null;
  approvalNote: string | null;
  figmaUrl: string | null;
  /** Publicar también en la página de Facebook: null = sí si hay página conectada. */
  fbPublish: boolean | null;
  /** Texto propio para Facebook (null = el mismo que Instagram). */
  fbCaption: string | null;
  /** WORKING / PUBLISHED / FAILED en Facebook (null = aún no). */
  fbState: string | null;
  fbError: string | null;
  fbPermalink: string | null;
}
