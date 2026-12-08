import type { DoseForIob, IobParams } from '../types';

const MS_PER_MIN = 60_000;

/**
 * Fracción de una dosis que sigue activa a los `t` minutos.
 * Devuelve 1 en t = 0 y 0 desde t >= duración.
 */
export function iobFraction(t: number, params: IobParams): number {
  const td = params.durationMin;
  if (!(td > 0)) throw new RangeError('La duración de la insulina debe ser mayor a 0');
  if (t < 0) throw new RangeError('Tiempo negativo: dosis con hora futura');
  if (t >= td) return 0;
  if (t === 0) return 1;

  if (params.model === 'linear') {
    return 1 - t / td;
  }

  // Modelo exponencial con pico de acción (el mismo que usan Loop / OpenAPS).
  const tp = params.peakMin;
  if (!(tp > 0) || tp >= td / 2) {
    throw new RangeError('El pico de acción debe ser mayor a 0 y menor que la mitad de la duración');
  }
  const tau = (tp * (1 - tp / td)) / (1 - (2 * tp) / td);
  const a = (2 * tau) / td;
  const S = 1 / (1 - a + (1 + a) * Math.exp(-td / tau));
  const frac =
    1 - S * (1 - a) * ((t * t / (tau * td * (1 - a)) - t / tau - 1) * Math.exp(-t / tau) + 1);
  // Por errores de coma flotante puede quedar un -0.0000001 cerca del final.
  return Math.min(1, Math.max(0, frac));
}

/**
 * Insulina activa (U) al momento `nowMs`, sumando las dosis RÁPIDAS no borradas.
 * La basal no cuenta. Las dosis con hora futura no se cuentan (se rechazan al guardar).
 */
export function calculateIob(doses: DoseForIob[], nowMs: number, params: IobParams): number {
  let total = 0;
  for (const d of doses) {
    if (d.kind !== 'rapid' || d.deleted) continue;
    if (!(d.units > 0)) continue;
    const t = (nowMs - d.ts) / MS_PER_MIN;
    if (t < 0) continue;
    total += d.units * iobFraction(t, params);
  }
  return round2(total);
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}
