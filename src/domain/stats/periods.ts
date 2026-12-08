/**
 * Períodos de calendario para los reportes: semana (lunes a domingo), mes y año.
 * Se calculan en la hora local del celular. `offset` 0 = el período actual,
 * 1 = el anterior, etc.
 */

export type PeriodKind = 'week' | 'month' | 'year';

export interface Period {
  kind: PeriodKind;
  from: number;
  /** Exclusivo. */
  to: number;
  label: string;
  /** Claves de las columnas del gráfico: días ('AAAA-MM-DD') o meses ('AAAA-MM'). */
  bucketKeys: string[];
  bucketBy: 'day' | 'month';
}

export const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
export const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function dayKeys(from: Date, to: Date): string[] {
  const keys: string[] = [];
  for (let d = new Date(from); d < to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    keys.push(dayKey(d));
  }
  return keys;
}

export function getPeriod(kind: PeriodKind, offset: number, now = Date.now()): Period {
  const n = new Date(now);
  if (kind === 'week') {
    const sinceMonday = (n.getDay() + 6) % 7;
    const from = new Date(n.getFullYear(), n.getMonth(), n.getDate() - sinceMonday - offset * 7);
    const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);
    const last = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1);
    const label = from.getMonth() === last.getMonth()
      ? `${from.getDate()} al ${last.getDate()} de ${MONTHS[last.getMonth()]} ${last.getFullYear()}`
      : `${from.getDate()} de ${MONTHS_SHORT[from.getMonth()]} al ${last.getDate()} de ${MONTHS_SHORT[last.getMonth()]} ${last.getFullYear()}`;
    return { kind, from: from.getTime(), to: to.getTime(), label, bucketKeys: dayKeys(from, to), bucketBy: 'day' };
  }
  if (kind === 'month') {
    const from = new Date(n.getFullYear(), n.getMonth() - offset, 1);
    const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
    return {
      kind, from: from.getTime(), to: to.getTime(),
      label: `${cap(MONTHS[from.getMonth()])} ${from.getFullYear()}`,
      bucketKeys: dayKeys(from, to), bucketBy: 'day',
    };
  }
  const year = n.getFullYear() - offset;
  return {
    kind,
    from: new Date(year, 0, 1).getTime(),
    to: new Date(year + 1, 0, 1).getTime(),
    label: String(year),
    bucketKeys: MONTHS.map((_, i) => `${year}-${pad(i + 1)}`),
    bucketBy: 'month',
  };
}

/** Últimos `days` días hasta ahora (para el PDF del médico). */
export function lastDays(days: number, now = Date.now()): { from: number; to: number; label: string } {
  const n = new Date(now);
  const from = new Date(n.getFullYear(), n.getMonth(), n.getDate() - (days - 1));
  const fmt = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  return { from: from.getTime(), to: now + 1, label: `${fmt(from)} al ${fmt(n)}` };
}

/** Etiqueta corta de una columna del gráfico: '8' para un día, 'dic' para un mes. */
export function bucketLabel(key: string): string {
  if (key.length === 7) return MONTHS_SHORT[+key.slice(5, 7) - 1];
  return String(+key.slice(8, 10));
}

/** 'AAAA-MM-DD' → 'lun 8/12'. */
export function formatDayKey(key: string): string {
  const d = new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));
  const wd = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d.getDay()];
  return `${wd} ${d.getDate()}/${d.getMonth() + 1}`;
}
