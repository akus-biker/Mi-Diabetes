/**
 * Traduce la respuesta de Open Food Facts (API v2) a nuestro formato de alimento.
 * Es una base colaborativa: los datos pueden estar mal o incompletos, por eso siempre
 * se muestran al usuario para que los compare con la etiqueta antes de guardar.
 */

export interface OffFood {
  barcode: string;
  name: string | null;
  brand: string | null;
  carbsPer100g: number | null;
  sugarsPer100g: number | null;
  fiberPer100g: number | null;
  kcalPer100g: number | null;
  proteinPer100g: number | null;
  fatPer100g: number | null;
  servingG: number | null;
  servingLabel: string | null;
  /** Avisos para mostrar (por ejemplo, "sin carbohidratos cargados"). */
  warnings: string[];
}

export const OFF_FIELDS = [
  'code', 'product_name', 'product_name_es', 'generic_name_es', 'brands', 'nutriments',
  'serving_size', 'serving_quantity', 'serving_quantity_unit',
].join(',');

export function offProductUrl(barcode: string): string {
  return `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OFF_FIELDS}`;
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Entre 0 y 100, redondeado a 1 decimal; si no, null. */
function per100(v: unknown): number | null {
  const n = num(v);
  if (n === null || n < 0 || n > 100) return null;
  return Math.round(n * 10) / 10;
}

function text(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/**
 * Devuelve null si el producto no existe en Open Food Facts.
 * `json` es el cuerpo de la respuesta tal cual vino.
 */
export function mapOffProduct(barcode: string, json: unknown): OffFood | null {
  if (!json || typeof json !== 'object') return null;
  const body = json as { status?: unknown; product?: Record<string, unknown> };
  if (body.status !== 1 && body.status !== '1') return null;
  const p = body.product;
  if (!p || typeof p !== 'object') return null;
  const n = (p.nutriments ?? {}) as Record<string, unknown>;

  const warnings: string[] = [];
  const carbs = per100(n.carbohydrates_100g);
  let sugars = per100(n.sugars_100g);
  const fiber = per100(n.fiber_100g);
  let kcal = num(n['energy-kcal_100g']);
  if (kcal === null) {
    const kj = num(n.energy_100g);
    if (kj !== null) kcal = Math.round(kj / 4.184);
  }

  if (carbs === null) warnings.push('No tiene los carbohidratos cargados.');
  if (carbs !== null && sugars !== null && sugars > carbs) {
    warnings.push('Los azúcares figuran como más que los carbohidratos: revisalo con la etiqueta.');
    sugars = null;
  }

  // Porción: solo si viene en gramos (o ml, que para bebidas es casi lo mismo).
  let servingG: number | null = null;
  const sq = num(p.serving_quantity);
  const unit = text(p.serving_quantity_unit)?.toLowerCase() ?? 'g';
  if (sq !== null && sq > 0 && sq <= 2000 && (unit === 'g' || unit === 'ml')) {
    servingG = Math.round(sq * 10) / 10;
  }
  const servingSize = text(p.serving_size);

  const brand = text(p.brands)?.split(',')[0]?.trim() || null;
  const name = text(p.product_name_es) ?? text(p.product_name) ?? text(p.generic_name_es);

  if (carbs === 0 && fiber === null && sugars === null && (kcal ?? 0) > 50) {
    // Muchos productos tienen 0 por error de carga. Que lo revise.
    warnings.push('Dice 0 g de carbohidratos: confirmalo con la etiqueta.');
  }

  return {
    barcode,
    name,
    brand,
    carbsPer100g: carbs,
    sugarsPer100g: sugars,
    fiberPer100g: fiber,
    kcalPer100g: kcal === null || kcal < 0 || kcal > 1000 ? null : Math.round(kcal),
    proteinPer100g: per100(n.proteins_100g),
    fatPer100g: per100(n.fat_100g),
    servingG,
    servingLabel: servingG ? (servingSize ?? `1 porción (${servingG} g)`) : null,
    warnings,
  };
}
