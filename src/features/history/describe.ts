import type { Href } from 'expo-router';
import { formatCarbs, formatGlucose, formatNumber, glucoseUnitLabel, type GlucoseContext, type SegmentLabel } from '../../domain';
import type { HistoryEntry } from '../../data/repositories/meals';
import { CONTEXT_LABELS, SEGMENT_LABELS, siteLabel } from '../../i18n/es';

/** Texto de una línea del historial ("120 mg/dL · Antes de comer"). El ícono va aparte (entryIcon). */
export function describeEntry(
  h: HistoryEntry, unit: 'mg_dl' | 'mmol_l', carbUnit: 'grams' | 'portions', gpp: number,
): string {
  if (h.kind === 'glucose') {
    return `${formatGlucose(h.value, unit)} ${glucoseUnitLabel(unit)} · ${CONTEXT_LABELS[h.detail as GlucoseContext] ?? ''}`;
  }
  if (h.kind === 'meal') {
    return `${SEGMENT_LABELS[h.detail as SegmentLabel] ?? 'Comida'} · ${formatCarbs(h.value, carbUnit, gpp)}`;
  }
  const [kind, site] = (h.detail ?? '').split('|');
  return `${formatNumber(h.value, 1)} U ${kind === 'basal' ? 'basal' : 'rápida'}${site ? ` · ${siteLabel(site)}` : ''}`;
}

/** Ícono de cada tipo de registro (nombres de Material Community Icons). */
export function entryIcon(h: Pick<HistoryEntry, 'kind'>): 'water' | 'silverware-fork-knife' | 'needle' {
  return h.kind === 'glucose' ? 'water' : h.kind === 'meal' ? 'silverware-fork-knife' : 'needle';
}

/** Ruta para corregir o borrar un registro. */
export const editHref = (h: Pick<HistoryEntry, 'kind' | 'id'>) =>
  `/registro/editar?tipo=${h.kind}&id=${encodeURIComponent(h.id)}` as Href;
