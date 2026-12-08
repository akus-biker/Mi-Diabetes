import type { InsulinKind } from '../types';

/**
 * Zonas de aplicación. No están en la base: son una lista fija.
 * Cada zona del cuerpo (ej. abdomen izquierdo) tiene dos subzonas (arriba y abajo),
 * y lo que se guarda en cada dosis es el código de la subzona (ej. `abdomen_izq_sup`).
 */
export type ZoneArea = 'abdomen' | 'muslo' | 'brazo' | 'gluteo';
export type ZoneSide = 'izq' | 'der';
export type ZonePart = 'sup' | 'inf';

export const ZONE_AREAS: ZoneArea[] = ['abdomen', 'muslo', 'brazo', 'gluteo'];
const SIDES: ZoneSide[] = ['izq', 'der'];
const PARTS: ZonePart[] = ['sup', 'inf'];

export interface InjectionSite {
  code: string;
  area: ZoneArea;
  side: ZoneSide;
  part: ZonePart;
}

/** Todas las subzonas, en el orden en que la rotación las recorre si nunca se usaron. */
export const INJECTION_SITES: InjectionSite[] = ZONE_AREAS.flatMap((area) =>
  PARTS.flatMap((part) => SIDES.map((side) => ({ code: `${area}_${side}_${part}`, area, side, part }))),
);

const BY_CODE = new Map(INJECTION_SITES.map((s) => [s.code, s]));

export function getSite(code: string | null | undefined): InjectionSite | null {
  return code ? BY_CODE.get(code) ?? null : null;
}

export const isValidSite = (code: string) => BY_CODE.has(code);

/** Zonas que se usan por defecto para cada insulina (se pueden cambiar en Ajustes). */
export const DEFAULT_AREAS: Record<InsulinKind, ZoneArea[]> = {
  rapid: ['abdomen', 'muslo', 'brazo', 'gluteo'],
  basal: ['abdomen', 'muslo', 'brazo', 'gluteo'],
};

export interface SiteUse {
  site: string;
  ts: number;
}

/**
 * Sugiere dónde aplicar: entre las subzonas de las zonas permitidas, la que se usó hace más
 * tiempo (o una que nunca se usó). Mira TODAS las dosis (rápida y basal), porque lo que
 * importa es no repetir el mismo lugar de la piel.
 * Devuelve null si no hay ninguna zona permitida.
 */
export function suggestSite(history: SiteUse[], allowedAreas: ZoneArea[]): string | null {
  const candidates = INJECTION_SITES.filter((s) => allowedAreas.includes(s.area));
  if (candidates.length === 0) return null;
  const last = lastUseBySite(history);
  let best: InjectionSite | null = null;
  let bestTs = Infinity;
  for (const c of candidates) {
    const ts = last.get(c.code) ?? -Infinity;
    if (ts < bestTs) {
      best = c;
      bestTs = ts;
    }
  }
  return best!.code;
}

/** Último uso de cada subzona. */
export function lastUseBySite(history: SiteUse[]): Map<string, number> {
  const last = new Map<string, number>();
  for (const h of history) {
    if (!isValidSite(h.site)) continue;
    const prev = last.get(h.site);
    if (prev === undefined || h.ts > prev) last.set(h.site, h.ts);
  }
  return last;
}

/** Si la subzona elegida se usó hace menos de `minHours`, devuelve cuándo (para avisar). */
export function recentlyUsed(history: SiteUse[], site: string, nowMs: number, minHours = 72): number | null {
  const ts = lastUseBySite(history).get(site);
  if (ts === undefined) return null;
  return nowMs - ts < minHours * 3600_000 ? ts : null;
}
