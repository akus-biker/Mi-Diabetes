import type { GlucoseContext, InsulinKind } from '../types';

/**
 * Estadísticas de glucemia, insulina y carbos para los reportes y el PDF.
 * Todo en mg/dL, gramos y unidades. Los "días" se cuentan en la hora local
 * del momento del registro (tz_offset_min), así sirve aunque viajes.
 */

export interface StatsReading {
  ts: number;
  tzOffsetMin: number;
  valueMgdl: number;
  context?: GlucoseContext;
}

export interface StatsLimits {
  /** Por debajo de esto es hipo (ej. 70). */
  hypo: number;
  /** Por encima de esto es hiper (ej. 250). */
  hyper: number;
  /** Rango objetivo (ej. 70–180). */
  low: number;
  high: number;
}

export interface GlucoseStats {
  count: number;
  daysWithData: number;
  mean: number;
  /** Desvío estándar (mg/dL). */
  sd: number;
  /** Coeficiente de variación (%): desvío / promedio. */
  cv: number;
  min: number;
  max: number;
  /** % de mediciones debajo del rango, en rango y arriba del rango (suman 100). */
  pctLow: number;
  pctInRange: number;
  pctHigh: number;
  /** Cantidad de mediciones en hipo (< umbral de hipo) y en hiper (> umbral de hiper). */
  hypoCount: number;
  hyperCount: number;
}

const DAY_MS = 24 * 3600_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** Día local del registro, como 'AAAA-MM-DD'. */
export function localDayKey(ts: number, tzOffsetMin: number): string {
  const d = new Date(ts + tzOffsetMin * 60_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Mes local del registro, como 'AAAA-MM'. */
export function localMonthKey(ts: number, tzOffsetMin: number): string {
  return localDayKey(ts, tzOffsetMin).slice(0, 7);
}

/** Hora local del registro, como 'HH:MM'. */
export function localTime(ts: number, tzOffsetMin: number): string {
  const d = new Date(ts + tzOffsetMin * 60_000);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Días entre dos claves 'AAAA-MM-DD' (b − a). */
export function daysBetweenKeys(a: string, b: string): number {
  const toMs = (k: string) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
  return Math.round((toMs(b) - toMs(a)) / DAY_MS);
}

const round1 = (x: number) => Math.round(x * 10) / 10;

export function computeGlucoseStats(readings: StatsReading[], limits: StatsLimits): GlucoseStats | null {
  const n = readings.length;
  if (n === 0) return null;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  let low = 0;
  let high = 0;
  let hypo = 0;
  let hyper = 0;
  const days = new Set<string>();
  for (const r of readings) {
    const v = r.valueMgdl;
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
    if (v < limits.low) low++;
    else if (v > limits.high) high++;
    if (v < limits.hypo) hypo++;
    if (v > limits.hyper) hyper++;
    days.add(localDayKey(r.ts, r.tzOffsetMin));
  }
  const mean = sum / n;
  const variance = n > 1 ? readings.reduce((a, r) => a + (r.valueMgdl - mean) ** 2, 0) / (n - 1) : 0;
  const sd = Math.sqrt(variance);
  const pctLow = Math.round((low / n) * 100);
  const pctHigh = Math.round((high / n) * 100);
  return {
    count: n,
    daysWithData: days.size,
    mean: Math.round(mean),
    sd: Math.round(sd),
    cv: mean > 0 ? Math.round((sd / mean) * 100) : 0,
    min,
    max,
    pctLow,
    pctHigh,
    pctInRange: Math.max(0, 100 - pctLow - pctHigh),
    hypoCount: hypo,
    hyperCount: hyper,
  };
}

/** Mínimo de días que tienen que abarcar los datos para estimar la HbA1c. */
export const A1C_MIN_SPAN_DAYS = 30;
/** Mínimo de días distintos con al menos una medición. */
export const A1C_MIN_DAYS_WITH_DATA = 14;
/** Ventana que se usa para la HbA1c estimada (la HbA1c refleja ~3 meses). */
export const A1C_WINDOW_DAYS = 90;

export type A1cEstimate =
  | { value: number; meanMgdl: number; spanDays: number; count: number }
  | { value: null; reason: string };

/** Fórmula ADAG (Nathan 2008): HbA1c % = (promedio mg/dL + 46,7) / 28,7. */
export function adagA1c(meanMgdl: number): number {
  return round1((meanMgdl + 46.7) / 28.7);
}

/**
 * HbA1c estimada con la fórmula ADAG. Solo si los datos abarcan 30 días o más
 * y hay mediciones en al menos 14 días distintos; si no, devuelve el motivo.
 */
export function estimateA1c(readings: StatsReading[]): A1cEstimate {
  if (readings.length === 0) return { value: null, reason: 'Todavía no hay mediciones.' };
  const keys = readings.map((r) => localDayKey(r.ts, r.tzOffsetMin)).sort();
  const spanDays = daysBetweenKeys(keys[0], keys[keys.length - 1]) + 1;
  const distinct = new Set(keys).size;
  if (spanDays < A1C_MIN_SPAN_DAYS) {
    return {
      value: null,
      reason: `Necesita al menos ${A1C_MIN_SPAN_DAYS} días de mediciones (tenés ${spanDays}).`,
    };
  }
  if (distinct < A1C_MIN_DAYS_WITH_DATA) {
    return {
      value: null,
      reason: `Necesita mediciones en al menos ${A1C_MIN_DAYS_WITH_DATA} días distintos (tenés ${distinct}).`,
    };
  }
  const mean = readings.reduce((a, r) => a + r.valueMgdl, 0) / readings.length;
  return { value: adagA1c(mean), meanMgdl: Math.round(mean), spanDays, count: readings.length };
}

export interface Bucket {
  key: string;
  count: number;
  mean: number | null;
  min: number | null;
  max: number | null;
}

/**
 * Agrupa por día ('day') o por mes ('month'), en el orden de `keys`.
 * Las claves sin datos quedan con count 0 (para que el gráfico muestre el hueco).
 */
export function bucketReadings(readings: StatsReading[], keys: string[], by: 'day' | 'month'): Bucket[] {
  const acc = new Map<string, number[]>();
  for (const r of readings) {
    const k = by === 'day' ? localDayKey(r.ts, r.tzOffsetMin) : localMonthKey(r.ts, r.tzOffsetMin);
    const list = acc.get(k);
    if (list) list.push(r.valueMgdl);
    else acc.set(k, [r.valueMgdl]);
  }
  return keys.map((key) => {
    const v = acc.get(key);
    if (!v || v.length === 0) return { key, count: 0, mean: null, min: null, max: null };
    return {
      key,
      count: v.length,
      mean: Math.round(v.reduce((a, x) => a + x, 0) / v.length),
      min: Math.min(...v),
      max: Math.max(...v),
    };
  });
}

export const CONTEXT_ORDER: GlucoseContext[] = ['fasting', 'before_meal', 'after_meal', 'bedtime', 'night', 'other'];

/** Promedio por momento del día (ayunas, antes de comer, etc.). Solo los que tienen datos. */
export function averageByContext(readings: StatsReading[]): { context: GlucoseContext; mean: number; count: number }[] {
  const acc = new Map<GlucoseContext, number[]>();
  for (const r of readings) {
    const c = r.context ?? 'other';
    const list = acc.get(c);
    if (list) list.push(r.valueMgdl);
    else acc.set(c, [r.valueMgdl]);
  }
  return CONTEXT_ORDER.filter((c) => acc.has(c)).map((c) => {
    const v = acc.get(c)!;
    return { context: c, mean: Math.round(v.reduce((a, x) => a + x, 0) / v.length), count: v.length };
  });
}

export interface StatsDose {
  ts: number;
  tzOffsetMin: number;
  kind: InsulinKind;
  units: number;
  purpose: string;
  /** Parte de corrección del bolo según la calculadora (null si no pasó por la calculadora). */
  correctionU: number | null;
}

export interface InsulinSummary {
  rapidTotalU: number;
  basalTotalU: number;
  /** Promedios por día, contando solo los días con alguna dosis registrada. */
  rapidPerDayU: number;
  basalPerDayU: number;
  daysWithDoses: number;
  /** Cantidad de dosis que incluyeron corrección y unidades aproximadas de corrección. */
  correctionCount: number;
  correctionU: number;
}

export function summarizeInsulin(doses: StatsDose[]): InsulinSummary {
  let rapid = 0;
  let basal = 0;
  let corrections = 0;
  let correctionU = 0;
  const days = new Set<string>();
  for (const d of doses) {
    days.add(localDayKey(d.ts, d.tzOffsetMin));
    if (d.kind === 'basal') {
      basal += d.units;
      continue;
    }
    rapid += d.units;
    if (d.purpose === 'correction') {
      corrections++;
      correctionU += d.units;
    } else if (d.purpose === 'meal_and_correction') {
      corrections++;
      // Si te pusiste menos de lo sugerido, no contamos más corrección que lo aplicado.
      correctionU += Math.min(d.correctionU ?? 0, d.units);
    }
  }
  const nDays = days.size;
  return {
    rapidTotalU: round1(rapid),
    basalTotalU: round1(basal),
    rapidPerDayU: nDays ? round1(rapid / nDays) : 0,
    basalPerDayU: nDays ? round1(basal / nDays) : 0,
    daysWithDoses: nDays,
    correctionCount: corrections,
    correctionU: round1(correctionU),
  };
}

export interface StatsMeal {
  ts: number;
  tzOffsetMin: number;
  carbsG: number;
}

export function summarizeCarbs(meals: StatsMeal[]): { totalG: number; perDayG: number; mealCount: number; daysWithMeals: number } {
  const days = new Set(meals.map((m) => localDayKey(m.ts, m.tzOffsetMin)));
  const total = meals.reduce((a, m) => a + m.carbsG, 0);
  return {
    totalG: Math.round(total),
    perDayG: days.size ? Math.round(total / days.size) : 0,
    mealCount: meals.length,
    daysWithMeals: days.size,
  };
}

export interface LogbookDay {
  key: string;
  readings: { time: string; valueMgdl: number; context: GlucoseContext | undefined }[];
  carbsG: number;
  rapidU: number;
  basalU: number;
}

/** Registro día por día (para el PDF), del día más reciente al más viejo. */
export function buildLogbook(readings: StatsReading[], meals: StatsMeal[], doses: StatsDose[]): LogbookDay[] {
  const days = new Map<string, LogbookDay>();
  const get = (k: string) => {
    let d = days.get(k);
    if (!d) {
      d = { key: k, readings: [], carbsG: 0, rapidU: 0, basalU: 0 };
      days.set(k, d);
    }
    return d;
  };
  for (const r of [...readings].sort((a, b) => a.ts - b.ts)) {
    get(localDayKey(r.ts, r.tzOffsetMin)).readings.push({
      time: localTime(r.ts, r.tzOffsetMin), valueMgdl: r.valueMgdl, context: r.context,
    });
  }
  for (const m of meals) get(localDayKey(m.ts, m.tzOffsetMin)).carbsG += m.carbsG;
  for (const d of doses) {
    const day = get(localDayKey(d.ts, d.tzOffsetMin));
    if (d.kind === 'basal') day.basalU += d.units;
    else day.rapidU += d.units;
  }
  return [...days.values()]
    .map((d) => ({ ...d, carbsG: Math.round(d.carbsG), rapidU: round1(d.rapidU), basalU: round1(d.basalU) }))
    .sort((a, b) => (a.key < b.key ? 1 : -1));
}
