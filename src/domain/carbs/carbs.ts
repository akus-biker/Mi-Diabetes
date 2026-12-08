export interface FoodNutrition {
  carbsPer100g: number;
  fiberPer100g?: number | null;
}

export interface ItemCarbs {
  carbsG: number;
  fiberG: number;
}

/** Carbohidratos de una cantidad en gramos de un alimento. */
export function carbsForGrams(food: FoodNutrition, grams: number): ItemCarbs {
  if (!(grams >= 0) || !Number.isFinite(grams)) throw new RangeError('Cantidad inválida');
  if (!(food.carbsPer100g >= 0)) throw new RangeError('Carbohidratos por 100 g inválidos');
  const carbs = (food.carbsPer100g * grams) / 100;
  const fiber = ((food.fiberPer100g ?? 0) * grams) / 100;
  return { carbsG: round1(carbs), fiberG: round1(Math.min(fiber, carbs)) };
}

/** Carbohidratos que cuentan: totales, o netos (− fibra) si está activado. */
export function countedCarbs(item: ItemCarbs, useNetCarbs: boolean): number {
  return round1(useNetCarbs ? Math.max(0, item.carbsG - item.fiberG) : item.carbsG);
}

export function sumMealCarbs(items: ItemCarbs[], useNetCarbs: boolean): number {
  return round1(items.reduce((acc, i) => acc + countedCarbs(i, useNetCarbs), 0));
}

/** Aviso de mucho azúcar: más de 15 g cada 100 g (criterio simple, configurable más adelante). */
export function isHighSugar(sugarsPer100g: number | null | undefined): boolean {
  return (sugarsPer100g ?? 0) > 15;
}

function round1(x: number) {
  return Math.round(x * 10) / 10;
}
