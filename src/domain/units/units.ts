/** Factor de conversión de glucosa: 1 mmol/L = 18,0182 mg/dL. */
export const MGDL_PER_MMOL = 18.0182;

export type GlucoseUnit = 'mg_dl' | 'mmol_l';
export type CarbUnit = 'grams' | 'portions';

export function mgdlToMmol(mgdl: number): number {
  return Math.round((mgdl / MGDL_PER_MMOL) * 10) / 10;
}

/** Se guarda siempre en mg/dL entero. */
export function mmolToMgdl(mmol: number): number {
  return Math.round(mmol * MGDL_PER_MMOL);
}

export function toMgdl(value: number, unit: GlucoseUnit): number {
  return unit === 'mg_dl' ? Math.round(value) : mmolToMgdl(value);
}

export function formatGlucose(mgdl: number, unit: GlucoseUnit): string {
  return unit === 'mg_dl'
    ? `${Math.round(mgdl)}`
    : mgdlToMmol(mgdl).toFixed(1).replace('.', ',');
}

export function glucoseUnitLabel(unit: GlucoseUnit): string {
  return unit === 'mg_dl' ? 'mg/dL' : 'mmol/L';
}

export function gramsToPortions(grams: number, gramsPerPortion: number): number {
  if (!(gramsPerPortion > 0)) throw new RangeError('Gramos por porción inválidos');
  return Math.round((grams / gramsPerPortion) * 10) / 10;
}

export function portionsToGrams(portions: number, gramsPerPortion: number): number {
  if (!(gramsPerPortion > 0)) throw new RangeError('Gramos por porción inválidos');
  return Math.round(portions * gramsPerPortion * 10) / 10;
}

export function formatCarbs(grams: number, unit: CarbUnit, gramsPerPortion: number): string {
  if (unit === 'grams') return `${formatNumber(grams)} g`;
  return `${formatNumber(gramsToPortions(grams, gramsPerPortion))} porc.`;
}

/** Número con coma decimal (es-AR), sin ceros sobrantes. */
export function formatNumber(x: number, decimals = 1): string {
  const f = Math.pow(10, decimals);
  return (Math.round(x * f) / f).toString().replace('.', ',');
}

/** Acepta "3,5" o "3.5". Devuelve null si no es un número. */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '' || !/^-?\d*\.?\d+$/.test(t)) return null;
  return Number(t);
}

/** Sensibilidad (FSI) para mostrar: se guarda en mg/dL por U. */
export function formatIsf(isfMgdl: number, unit: GlucoseUnit): string {
  return unit === 'mg_dl'
    ? `${formatNumber(isfMgdl)} mg/dL/U`
    : `${formatNumber(isfMgdl / MGDL_PER_MMOL, 1)} mmol/L/U`;
}

/** FSI tipeado en la unidad del usuario → mg/dL por U (con 1 decimal). */
export function isfToMgdl(value: number, unit: GlucoseUnit): number {
  return unit === 'mg_dl' ? value : Math.round(value * MGDL_PER_MMOL * 10) / 10;
}

/** mg/dL → número para mostrar/editar en la unidad del usuario. */
export function glucoseForInput(mgdl: number, unit: GlucoseUnit): string {
  return formatGlucose(mgdl, unit);
}
