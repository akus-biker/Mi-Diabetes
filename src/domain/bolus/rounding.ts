/**
 * Redondea al incremento de la lapicera, AL MÁS CERCANO (decisión de Leonel).
 * Los empates suben (3,75 con 0,5 → 4).
 */
export function roundToIncrement(value: number, increment: number): number {
  if (!(increment > 0)) throw new RangeError('El incremento de la lapicera debe ser mayor a 0');
  if (!Number.isFinite(value)) throw new RangeError('Valor inválido');
  // El 1e-9 evita que 7.4999999 (error de coma flotante) baje cuando era 7.5.
  const steps = Math.round(value / increment + 1e-9);
  return Number((steps * increment).toFixed(4));
}
