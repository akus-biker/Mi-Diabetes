/** Mismo día que `ts`, pero a la hora `minuteOfDay` (hora local). */
export function withTimeOfDay(ts: number, minuteOfDay: number): number {
  const d = new Date(ts);
  d.setHours(Math.floor(minuteOfDay / 60), minuteOfDay % 60, 0, 0);
  return d.getTime();
}

/** Corre `ts` n días (hora local, respeta cambios de horario). */
export function shiftDays(ts: number, n: number): number {
  const d = new Date(ts);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** "Hoy", "Ayer" o "martes 8/12". */
export function dayLabel(ts: number, nowMs = Date.now()): string {
  const a = new Date(ts);
  a.setHours(0, 0, 0, 0);
  const b = new Date(nowMs);
  b.setHours(0, 0, 0, 0);
  const diff = Math.round((b.getTime() - a.getTime()) / 86_400_000);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Ayer';
  return `${DAYS[a.getDay()]} ${a.getDate()}/${a.getMonth() + 1}`;
}
