import type { GlucoseContext, SegmentLabel } from '../types';

/**
 * Sugiere el "momento" de una medición según la hora y si comiste hace poco.
 * Ej.: 13 h sin comidas recientes → "antes de comer".
 */
export function suggestGlucoseContext(
  minute: number,
  minutesSinceLastMeal: number | null,
): GlucoseContext {
  if (minutesSinceLastMeal !== null && minutesSinceLastMeal >= 0 && minutesSinceLastMeal <= 180) {
    return 'after_meal';
  }
  const h = minute / 60;
  if (h < 5) return 'night';
  if (h < 10) return 'fasting';
  if (h >= 22) return 'bedtime';
  return 'before_meal';
}

/** El tipo de comida sugerido es la franja de la hora (la noche se toma como cena). */
export function suggestMealType(segmentAtTime: SegmentLabel): SegmentLabel {
  return segmentAtTime === 'noche' ? 'cena' : segmentAtTime;
}
