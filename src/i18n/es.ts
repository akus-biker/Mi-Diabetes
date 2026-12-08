import { getSite, type GlucoseContext, type InsulinKind, type SegmentLabel, type ZoneArea, type ZonePart, type ZoneSide } from '../domain';

export const SEGMENT_LABELS: Record<SegmentLabel, string> = {
  desayuno: 'Desayuno',
  almuerzo: 'Almuerzo',
  merienda: 'Merienda',
  cena: 'Cena',
  noche: 'Noche',
  colacion: 'Colación',
};

export const CONTEXT_LABELS: Record<GlucoseContext, string> = {
  fasting: 'Ayunas',
  before_meal: 'Antes de comer',
  after_meal: 'Después de comer',
  bedtime: 'Al acostarme',
  night: 'Madrugada',
  other: 'Otro',
};

export const MEAL_TYPES: SegmentLabel[] = ['desayuno', 'almuerzo', 'merienda', 'cena', 'colacion'];

export const DISCLAIMER =
  'Mi Diabetes es una herramienta de apoyo para registrar y hacer cuentas. ' +
  'NO reemplaza la indicación de tu médico ni de tu equipo de salud. ' +
  'Los valores de tu tratamiento (ratio, sensibilidad, objetivo, dosis máxima) los cargás vos, ' +
  'según lo que te indicó tu médico: la app nunca los sugiere ni los inventa. ' +
  'La calculadora sugiere un bolo; la decisión de aplicarlo es siempre tuya. ' +
  'Ante cualquier duda, síntoma o valor que no coincida con cómo te sentís, consultá a tu médico.';

export function timeAgo(ts: number, now = Date.now()): string {
  const min = Math.round((now - ts) / 60_000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h ${min % 60 ? `${min % 60} min` : ''}`.trim();
  const d = Math.floor(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const AREA_LABELS: Record<ZoneArea, string> = {
  abdomen: 'Abdomen',
  muslo: 'Muslos',
  brazo: 'Brazos',
  gluteo: 'Glúteos',
};

export const SIDE_LABELS: Record<ZoneSide, string> = { izq: 'Izquierda', der: 'Derecha' };
export const PART_LABELS: Record<ZonePart, string> = { sup: 'arriba', inf: 'abajo' };

/** "Abdomen, izquierda arriba" */
export function siteLabel(code: string | null | undefined): string {
  const s = getSite(code);
  if (!s) return '';
  return `${AREA_LABELS[s.area]}, ${SIDE_LABELS[s.side].toLowerCase()} ${PART_LABELS[s.part]}`;
}

export const KIND_LABELS: Record<InsulinKind, string> = { rapid: 'Rápida', basal: 'Basal' };
