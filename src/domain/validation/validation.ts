/**
 * Validación de rangos para evitar errores de tipeo (docs/arquitectura.md §3.3).
 * - ok: se guarda directo.
 * - confirm: es posible pero raro → se pide confirmación.
 * - reject: imposible → no se guarda.
 */
export type ValidationLevel = 'ok' | 'confirm' | 'reject';

export interface ValidationResult {
  level: ValidationLevel;
  message?: string;
}

const ok: ValidationResult = { level: 'ok' };

function isNum(x: number) {
  return typeof x === 'number' && Number.isFinite(x);
}

export function validateGlucose(mgdl: number): ValidationResult {
  if (!isNum(mgdl) || mgdl < 20 || mgdl > 600) {
    return { level: 'reject', message: 'La glucemia tiene que estar entre 20 y 600 mg/dL.' };
  }
  if (mgdl < 40 || mgdl > 400) {
    return { level: 'confirm', message: `¿Seguro que la glucemia es ${Math.round(mgdl)} mg/dL?` };
  }
  return ok;
}

export function validateMealCarbs(grams: number): ValidationResult {
  if (!isNum(grams) || grams < 0 || grams > 400) {
    return { level: 'reject', message: 'Los carbohidratos de una comida tienen que estar entre 0 y 400 g.' };
  }
  if (grams > 200) return { level: 'confirm', message: `¿Seguro que son ${Math.round(grams)} g de carbohidratos?` };
  return ok;
}

export function validateIcr(icr: number): ValidationResult {
  if (!isNum(icr) || icr < 1 || icr > 100) {
    return { level: 'reject', message: 'El ratio tiene que estar entre 1 y 100 gramos por unidad. Ojo: es cuántos GRAMOS cubre 1 unidad (ej. 10), no cuántas unidades por gramo.' };
  }
  if (icr < 2 || icr > 50) return { level: 'confirm', message: `Ratio poco habitual (${icr} g por unidad). Recordá que es cuántos gramos de carbos cubre 1 unidad. ¿Es correcto?` };
  return ok;
}

export function validateIsf(isf: number): ValidationResult {
  if (!isNum(isf) || isf < 5 || isf > 400) {
    return { level: 'reject', message: 'La sensibilidad (FSI) tiene que estar entre 5 y 400 mg/dL por unidad.' };
  }
  if (isf < 10 || isf > 200) return { level: 'confirm', message: `Sensibilidad poco habitual (${isf} mg/dL por unidad). Recordá que es cuánto te baja la glucemia 1 unidad. ¿Es correcta?` };
  return ok;
}

export function validateTarget(mgdl: number): ValidationResult {
  if (!isNum(mgdl) || mgdl < 70 || mgdl > 250) {
    return { level: 'reject', message: 'El objetivo tiene que estar entre 70 y 250 mg/dL.' };
  }
  if (mgdl < 90 || mgdl > 160) return { level: 'confirm', message: `Objetivo poco habitual (${mgdl} mg/dL). ¿Es correcto?` };
  return ok;
}

export function validateRange(low: number, high: number): ValidationResult {
  if (!isNum(low) || !isNum(high) || low < 50 || high > 300 || low >= high) {
    return { level: 'reject', message: 'El rango objetivo es inválido (mínimo entre 50 y el máximo, máximo hasta 300).' };
  }
  return ok;
}

export function validateInsulinDuration(min: number): ValidationResult {
  if (!isNum(min) || min < 120 || min > 480) {
    return { level: 'reject', message: 'La duración de la insulina activa tiene que estar entre 2 y 8 horas.' };
  }
  if (min < 180 || min > 360) return { level: 'confirm', message: 'Duración poco habitual. ¿Es correcta?' };
  return ok;
}

export function validatePeak(peakMin: number, durationMin: number): ValidationResult {
  if (!isNum(peakMin) || peakMin <= 0 || peakMin >= durationMin / 2) {
    return { level: 'reject', message: 'El pico de acción tiene que ser mayor a 0 y menor que la mitad de la duración.' };
  }
  return ok;
}

export function validateMaxBolus(u: number): ValidationResult {
  if (!isNum(u) || u <= 0 || u > 50) {
    return { level: 'reject', message: 'La dosis máxima tiene que estar entre 0 y 50 U.' };
  }
  if (u > 25) return { level: 'confirm', message: `Dosis máxima alta (${u} U). ¿Es correcta?` };
  return ok;
}

export function validatePenIncrement(u: number): ValidationResult {
  if (u !== 0.5 && u !== 1) return { level: 'reject', message: 'La lapicera tiene que ser de 0,5 o 1 unidad.' };
  return ok;
}

/** Dosis registrada a mano (no la de la calculadora, que tiene su propio tope). */
export function validateDoseUnits(u: number): ValidationResult {
  if (!isNum(u) || u <= 0 || u > 100) {
    return { level: 'reject', message: 'La dosis tiene que estar entre 0 y 100 U.' };
  }
  return ok;
}

/** No se aceptan eventos con hora futura (más de 5 min de tolerancia). */
export function validateEventTime(ts: number, nowMs: number): ValidationResult {
  if (!isNum(ts) || ts > nowMs + 5 * 60_000) {
    return { level: 'reject', message: 'La fecha y hora no pueden ser futuras.' };
  }
  return ok;
}

/** Combina varias validaciones: gana la más grave. */
export function worst(...results: ValidationResult[]): ValidationResult {
  return (
    results.find((r) => r.level === 'reject') ??
    results.find((r) => r.level === 'confirm') ??
    ok
  );
}

/**
 * Convierte una indicación del tipo "X unidades cada Y gramos" al ratio que usa la app
 * (gramos que cubre 1 unidad). Ej.: 1,5 U cada 15 g → 10. null si los datos no sirven.
 */
export function icrFromUnitsAndGrams(units: number, grams: number): number | null {
  if (!isNum(units) || !isNum(grams) || units <= 0 || grams <= 0) return null;
  return Math.round((grams / units) * 10) / 10;
}
