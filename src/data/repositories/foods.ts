import type { SQLiteDatabase } from 'expo-sqlite';
import { newId, ValidationError } from './common';

export interface Food {
  id: string;
  source: 'local_ar' | 'off' | 'user';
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
  id: r.id, source: r.source, name: r.name, brand: r.brand, carbsPer100g: r.carbs_per_100g,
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
  name: string;
  brand?: string | null;
  carbsPer100g: number;
  sugarsPer100g?: number | null;
  fiberPer100g?: number | null;
  servingG?: number | null;
  servingLabel?: string | null;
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
  await db.runAsync(
    `INSERT INTO foods (id, source, name, brand, carbs_per_100g, sugars_per_100g, fiber_per_100g,
       serving_g, serving_label, created_at, updated_at)
     VALUES (?, 'user', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, f.name.trim(), f.brand?.trim() || null, f.carbsPer100g, f.sugarsPer100g ?? null,
    f.fiberPer100g ?? null, f.servingG ?? null, f.servingLabel?.trim() || null, now, now,
  );
  return id;
}
