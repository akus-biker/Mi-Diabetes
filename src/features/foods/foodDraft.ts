/**
 * Pasa datos entre pantallas de alimentos sin meterlos en la URL:
 * - el borrador que llega al formulario (desde el escáner o Open Food Facts),
 * - el alimento elegido para sumarlo a la comida en "Voy a comer".
 * Vive solo en memoria.
 */

export interface FoodDraft {
  origin: 'off' | 'barcode_unknown' | 'barcode_offline' | 'off_no_carbs';
  barcode: string;
  name?: string | null;
  brand?: string | null;
  /** Valores cada 100 g (de Open Food Facts). */
  carbsPer100g?: number | null;
  sugarsPer100g?: number | null;
  fiberPer100g?: number | null;
  kcalPer100g?: number | null;
  proteinPer100g?: number | null;
  fatPer100g?: number | null;
  servingG?: number | null;
  servingLabel?: string | null;
  warnings?: string[];
}

let draft: FoodDraft | null = null;
let picked: string | null = null;

export const foodDraft = {
  set(d: FoodDraft) { draft = d; },
  /** Lo devuelve una sola vez. */
  take(): FoodDraft | null { const d = draft; draft = null; return d; },
};

export const pickedFood = {
  set(id: string) { picked = id; },
  take(): string | null { const id = picked; picked = null; return id; },
};
