import type { SegmentLabel, TherapySegment } from '../types';

export const MINUTES_PER_DAY = 1440;

/** Minuto del día (0–1439) en hora local. */
export function minuteOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/**
 * Elige la franja horaria (con sus ICR/FSI) para un minuto del día.
 *
 * - Las franjas con horario arrancan en `startMinute` y duran hasta que empieza la siguiente.
 * - Antes de la primera franja del día se usa la última (la "noche" cruza la medianoche).
 * - Si se pide una franja a mano (ej. colación), se usa esa sin mirar la hora.
 */
export function selectSegment(
  segments: TherapySegment[],
  minute: number,
  override?: SegmentLabel,
): TherapySegment {
  if (!Number.isInteger(minute) || minute < 0 || minute >= MINUTES_PER_DAY) {
    throw new RangeError(`Minuto del día inválido: ${minute}`);
  }
  if (override) {
    const chosen = segments.find((s) => s.label === override);
    if (!chosen) throw new Error(`No hay valores cargados para la franja "${override}"`);
    return chosen;
  }
  const timed = segments
    .filter((s): s is TherapySegment & { startMinute: number } => s.startMinute !== null)
    .sort((a, b) => a.startMinute - b.startMinute);
  if (timed.length === 0) throw new Error('No hay franjas horarias cargadas');

  let current = timed[timed.length - 1]; // antes de la primera: sigue la última (cruza medianoche)
  for (const s of timed) {
    if (s.startMinute <= minute) current = s;
  }
  return current;
}

/** "HH:MM" → minutos. Devuelve null si el formato es inválido. */
export function parseHHMM(text: string): number | null {
  const m = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function formatHHMM(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
