import type { SQLiteDatabase } from 'expo-sqlite';
import { barcodeVariants } from '../../domain/foods/barcode';
import { newId, ValidationError } from './common';

export interface Food {
  id: string;
  source: 'local_ar' | 'off' | 'user';
  barcode: string | null;
  name: string;
  brand: string | null;
  carbsPer100g: number;
  sugarsPer100g: number | null;
  fiberPer100g: number | null;
  servingG: number | null;
  servingLabel: string | null;
  giLevel: 'low' | 'medium' | 'high' | null;
  isFavorite: boolean;
  useCount: number;
}

interface Row {
  id: string;
  source: Food['source'];
  barcode: string | null;
  name: string;
  brand: string | null;
  carbs_per_100g: number;
  sugars_per_100g: number | null;
  fiber_per_100g: number | null;
  serving_g: number | null;
  serving_label: string | null;
  gi_level: Food['giLevel'];
  is_favorite: number;
  use_count: number;
}
const map = (r: Row): Food => ({
  id: r.id, source: r.source, barcode: r.barcode, name: r.name, brand: r.brand, carbsPer100g: r.carbs_per_100g,
  sugarsPer100g: r.sugars_per_100g, fiberPer100g: r.fiber_per_100g, servingG: r.serving_g,
  servingLabel: r.serving_label, giLevel: r.gi_level, isFavorite: r.is_favorite === 1, useCount: r.use_count,
});

/** Sin tildes y en minúscula, para buscar "nioquis" o "noquis" igual. */
export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Todos los alimentos, ordenados: favoritos, más usados, y alfabético.
 * La base es chica (cientos), así que se filtra en memoria (soporta tildes).
 */
export async function listFoods(db: SQLiteDatabase): Promise<Food[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT * FROM foods WHERE deleted_at IS NULL
     ORDER BY is_favorite DESC, use_count DESC, name COLLATE NOCASE`,
  );
  return rows.map(map);
}

export function filterFoods(foods: Food[], query: string): Food[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return foods;
  return foods.filter((f) => {
    const hay = normalize(`${f.name} ${f.brand ?? ''}`);
    return words.every((w) => hay.includes(w));
  });
}

export async function toggleFavoriteFood(db: SQLiteDatabase, id: string, fav: boolean) {
  await db.runAsync('UPDATE foods SET is_favorite = ?, updated_at = ? WHERE id = ?', fav ? 1 : 0, Date.now(), id);
}

export interface NewFood {
  /** 'off' si los datos vinieron de Open Food Facts (y la persona los confirmó). */
  source?: 'user' | 'off';
  barcode?: string | null;
  name: string;
  brand?: string | null;
  carbsPer100g: number;
  sugarsPer100g?: number | null;
  fiberPer100g?: number | null;
  servingG?: number | null;
  servingLabel?: string | null;
  kcalPer100g?: number | null;
  proteinPer100g?: number | null;
  fatPer100g?: number | null;
}

export async function createUserFood(db: SQLiteDatabase, f: NewFood): Promise<string> {
  if (!f.name.trim()) throw new ValidationError('Poné un nombre');
  if (!(f.carbsPer100g >= 0 && f.carbsPer100g <= 100)) {
    throw new ValidationError('Los carbohidratos cada 100 g tienen que estar entre 0 y 100');
  }
  for (const [label, v] of [['azúcares', f.sugarsPer100g], ['fibra', f.fiberPer100g]] as const) {
    if (v != null && !(v >= 0 && v <= 100)) throw new ValidationError(`Los ${label} tienen que estar entre 0 y 100`);
  }
  if (f.sugarsPer100g != null && f.sugarsPer100g > f.carbsPer100g) {
    throw new ValidationError('Los azúcares no pueden ser más que los carbohidratos');
  }
  if (f.servingG != null && !(f.servingG > 0 && f.servingG <= 2000)) {
    throw new ValidationError('La porción tiene que estar entre 1 y 2000 g');
  }
  const id = newId();
  const now = Date.now();
  const source = f.source ?? 'user';
  const barcode = f.barcode?.trim() || null;
  if (barcode) {
    // Un código, un producto: si ya había uno guardado con ese código, lo reemplaza.
    const old = await findFoodByBarcode(db, barcode);
    if (old) await db.runAsync('UPDATE foods SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, old.id);
  }
  await db.runAsync(
    `INSERT INTO foods (id, source, barcode, name, brand, carbs_per_100g, sugars_per_100g, fiber_per_100g,
       kcal_per_100g, protein_per_100g, fat_per_100g, serving_g, serving_label, fetched_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, source, barcode, f.name.trim(), f.brand?.trim() || null, f.carbsPer100g, f.sugarsPer100g ?? null,
    f.fiberPer100g ?? null, f.kcalPer100g ?? null, f.proteinPer100g ?? null, f.fatPer100g ?? null,
    f.servingG ?? null, f.servingLabel?.trim() || null, source === 'off' ? now : null, now, now,
  );
  return id;
}

/** Busca un producto ya guardado por su código de barras (funciona sin internet). */
export async function findFoodByBarcode(db: SQLiteDatabase, code: string): Promise<Food | null> {
  const variants = barcodeVariants(code.trim());
  const marks = variants.map(() => '?').join(', ');
  const row = await db.getFirstAsync<Row>(
    `SELECT * FROM foods WHERE deleted_at IS NULL AND barcode IN (${marks})
     ORDER BY updated_at DESC LIMIT 1`,
    ...variants,
  );
  return row ? map(row) : null;
}

export async function getFood(db: SQLiteDatabase, id: string): Promise<Food | null> {
  const row = await db.getFirstAsync<Row>('SELECT * FROM foods WHERE id = ? AND deleted_at IS NULL', id);
  return row ? map(row) : null;
}
