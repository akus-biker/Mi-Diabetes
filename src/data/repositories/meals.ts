import type { SQLiteDatabase } from 'expo-sqlite';
import {
  isValidSite, type BolusResult, type GlucoseContext, type SegmentLabel,
  validateEventTime, validateGlucose, validateMealCarbs,
} from '../../domain';
import { newId, tzOffsetMin, ValidationError } from './common';

export interface MealItemDraft {
  foodId: string | null;
  name: string;
  grams: number | null;
  carbsG: number;
  fiberG: number;
}

export interface RepeatableMeal {
  key: string;
  mealType: SegmentLabel;
  items: MealItemDraft[];
  totalCarbsG: number;
  timesEaten: number;
  lastTs: number;
}

interface ItemRow {
  meal_id: string;
  meal_type: SegmentLabel;
  ts: number;
  food_id: string | null;
  name_snapshot: string;
  grams: number | null;
  carbs_g: number;
  fiber_g: number;
}

/** Comidas que más se repiten (últimos 60 días), para cargarlas con un toque. */
export async function listRepeatableMeals(db: SQLiteDatabase, limit = 6): Promise<RepeatableMeal[]> {
  const since = Date.now() - 60 * 24 * 3600_000;
  const rows = await db.getAllAsync<ItemRow>(
    `SELECT m.id AS meal_id, m.meal_type, m.ts, i.food_id, i.name_snapshot, i.grams, i.carbs_g, i.fiber_g
     FROM meals m JOIN meal_items i ON i.meal_id = m.id
     WHERE m.deleted_at IS NULL AND m.ts >= ? ORDER BY m.ts DESC`,
    since,
  );
  const meals = new Map<string, { mealType: SegmentLabel; ts: number; items: MealItemDraft[] }>();
  for (const r of rows) {
    const m = meals.get(r.meal_id) ?? { mealType: r.meal_type, ts: r.ts, items: [] };
    m.items.push({ foodId: r.food_id, name: r.name_snapshot, grams: r.grams, carbsG: r.carbs_g, fiberG: r.fiber_g });
    meals.set(r.meal_id, m);
  }
  const groups = new Map<string, RepeatableMeal>();
  for (const m of meals.values()) {
    const key = m.items
      .map((i) => `${i.foodId ?? i.name}:${i.grams ?? i.carbsG}`)
      .sort()
      .join('|');
    const g = groups.get(key);
    if (g) {
      g.timesEaten += 1;
    } else {
      groups.set(key, {
        key,
        mealType: m.mealType,
        items: m.items,
        totalCarbsG: Math.round(m.items.reduce((a, i) => a + i.carbsG, 0) * 10) / 10,
        timesEaten: 1,
        lastTs: m.ts,
      });
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.timesEaten - a.timesEaten || b.lastTs - a.lastTs)
    .slice(0, limit);
}

export async function getLastMealTs(db: SQLiteDatabase): Promise<number | null> {
  const r = await db.getFirstAsync<{ ts: number }>(
    'SELECT ts FROM meals WHERE deleted_at IS NULL ORDER BY ts DESC LIMIT 1',
  );
  return r?.ts ?? null;
}

export interface BolusCalculationSnapshot {
  profileId: string;
  segmentLabel: SegmentLabel;
  carbsG: number;
  glucoseMgdl: number | null;
  icrUsed: number;
  isfUsed: number;
  targetUsed: number;
  result: BolusResult;
}

export interface RegisterMealInput {
  ts: number;
  mealType: SegmentLabel;
  items: MealItemDraft[];
  totalCarbsG: number;
  /** Glucemia: una ya guardada (id) o una nueva para guardar ahora. */
  glucose: { existingId: string } | { valueMgdl: number; context: GlucoseContext; confirmed?: boolean } | null;
  calculation: BolusCalculationSnapshot;
  /** Lo que realmente te pusiste (puede diferir de lo sugerido). 0 = sin insulina. */
  unitsApplied: number;
  maxBolusU: number;
  rapidInsulinName: string;
  carbsConfirmed?: boolean;
  /** Zona donde te aplicaste (código de subzona). */
  siteZone?: string | null;
}

/**
 * Guarda TODO lo del flujo "Voy a comer" en una sola transacción:
 * comida + ítems, glucemia (si es nueva), el cálculo con su desglose y la dosis.
 * Si algo falla, no se guarda nada.
 */
export async function registerMealWithBolus(db: SQLiteDatabase, input: RegisterMealInput) {
  const now = Date.now();
  const c = input.calculation;
  if (!c.result.canConfirm) throw new ValidationError('Este bolo no se puede confirmar');
  const carbsV = validateMealCarbs(input.totalCarbsG);
  if (carbsV.level === 'reject' || (carbsV.level === 'confirm' && !input.carbsConfirmed)) {
    throw new ValidationError(carbsV.message ?? 'Carbohidratos inválidos');
  }
  if (validateEventTime(input.ts, now).level === 'reject') throw new ValidationError('La hora no puede ser futura');
  const u = input.unitsApplied;
  if (!(u >= 0) || !Number.isFinite(u)) throw new ValidationError('Dosis inválida');
  if (u > input.maxBolusU) {
    throw new ValidationError(`La dosis supera tu máximo de ${input.maxBolusU} U`);
  }
  if (input.siteZone && !isValidSite(input.siteZone)) throw new ValidationError('Zona de aplicación inválida');
  if (input.glucose && 'valueMgdl' in input.glucose) {
    const gv = validateGlucose(input.glucose.valueMgdl);
    if (gv.level === 'reject' || (gv.level === 'confirm' && !input.glucose.confirmed)) {
      throw new ValidationError(gv.message ?? 'Glucemia inválida');
    }
  }

  const tz = tzOffsetMin(input.ts);
  const mealId = newId();
  const calcId = newId();
  let glucoseId: string | null = null;
  let doseId: string | null = null;

  await db.withTransactionAsync(async () => {
    if (input.glucose && 'existingId' in input.glucose) {
      glucoseId = input.glucose.existingId;
    } else if (input.glucose) {
      glucoseId = newId();
      await db.runAsync(
        `INSERT INTO glucose_readings (id, ts, tz_offset_min, value_mgdl, context, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'manual', ?, ?)`,
        glucoseId, input.ts, tz, Math.round(input.glucose.valueMgdl), input.glucose.context, now, now,
      );
    }

    await db.runAsync(
      `INSERT INTO meals (id, ts, tz_offset_min, meal_type, total_carbs_g, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      mealId, input.ts, tz, input.mealType, input.totalCarbsG, now, now,
    );
    for (const it of input.items) {
      await db.runAsync(
        `INSERT INTO meal_items (id, meal_id, food_id, name_snapshot, grams, carbs_g, fiber_g)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        newId(), mealId, it.foodId, it.name, it.grams, it.carbsG, it.fiberG,
      );
      if (it.foodId) {
        await db.runAsync(
          'UPDATE foods SET use_count = use_count + 1, last_used_at = ? WHERE id = ?',
          now, it.foodId,
        );
      }
    }

    if (u > 0) {
      doseId = newId();
      const purpose = c.result.correctionAppliedU > 0
        ? (c.result.mealBolusU > 0 ? 'meal_and_correction' : 'correction')
        : 'meal';
      await db.runAsync(
        `INSERT INTO insulin_doses (id, ts, tz_offset_min, kind, insulin_name, units, purpose, site_zone,
           bolus_calculation_id, created_at, updated_at)
         VALUES (?, ?, ?, 'rapid', ?, ?, ?, ?, ?, ?, ?)`,
        doseId, input.ts, tz, input.rapidInsulinName || null, u, purpose, input.siteZone ?? null, calcId, now, now,
      );
    }

    const r = c.result;
    await db.runAsync(
      `INSERT INTO bolus_calculations (id, ts, profile_id, meal_id, glucose_reading_id, segment_label,
         carbs_g, glucose_mgdl, icr_used, isf_used, target_used, iob_used_u, meal_bolus_u,
         correction_raw_u, correction_applied_u, total_raw_u, total_rounded_u, exceeded_max,
         warnings, status, insulin_dose_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`,
      calcId, input.ts, c.profileId, mealId, glucoseId, c.segmentLabel, c.carbsG, c.glucoseMgdl,
      c.icrUsed, c.isfUsed, c.targetUsed, r.iobUsedU, r.mealBolusU, r.correctionRawU,
      r.correctionAppliedU, r.totalRawU, r.totalRoundedU, r.exceededMax ? 1 : 0,
      JSON.stringify(r.warnings), doseId,
    );
  });
  return { mealId, calcId, doseId, glucoseId };
}

export interface HistoryEntry {
  kind: 'glucose' | 'meal' | 'dose';
  id: string;
  ts: number;
  value: number;
  detail: string | null;
}

/** Últimos eventos mezclados (glucemias, comidas y dosis) para la pantalla de inicio. */
export async function listRecentHistory(db: SQLiteDatabase, limit = 15): Promise<HistoryEntry[]> {
  return db.getAllAsync<HistoryEntry>(
    `SELECT * FROM (
       SELECT 'glucose' AS kind, id, ts, value_mgdl AS value, context AS detail FROM glucose_readings WHERE deleted_at IS NULL
       UNION ALL
       SELECT 'meal', id, ts, total_carbs_g, meal_type FROM meals WHERE deleted_at IS NULL
       UNION ALL
       SELECT 'dose', id, ts, units, kind || '|' || COALESCE(site_zone, '') FROM insulin_doses WHERE deleted_at IS NULL
     ) ORDER BY ts DESC LIMIT ?`,
    limit,
  );
}
