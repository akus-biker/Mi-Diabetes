import type { SQLiteDatabase } from 'expo-sqlite';
import type { GlucoseContext, InsulinKind, StatsDose, StatsMeal, StatsReading } from '../../domain';

export interface ReportData {
  readings: StatsReading[];
  doses: StatsDose[];
  meals: StatsMeal[];
}

/** Glucemias, dosis y comidas (no borradas) entre `from` (incluido) y `to` (excluido). */
export async function loadReportData(db: SQLiteDatabase, from: number, to: number): Promise<ReportData> {
  const readings = await db.getAllAsync<{ ts: number; tz: number; v: number; context: GlucoseContext }>(
    `SELECT ts, tz_offset_min AS tz, value_mgdl AS v, context FROM glucose_readings
     WHERE deleted_at IS NULL AND ts >= ? AND ts < ? ORDER BY ts`,
    from, to,
  );
  // La parte de corrección sale del cálculo de bolo que originó la dosis (si lo hubo).
  const doses = await db.getAllAsync<{
    ts: number; tz: number; kind: InsulinKind; units: number; purpose: string; corr: number | null;
  }>(
    `SELECT d.ts, d.tz_offset_min AS tz, d.kind, d.units, d.purpose, b.correction_applied_u AS corr
     FROM insulin_doses d LEFT JOIN bolus_calculations b ON b.id = d.bolus_calculation_id
     WHERE d.deleted_at IS NULL AND d.ts >= ? AND d.ts < ? ORDER BY d.ts`,
    from, to,
  );
  const meals = await db.getAllAsync<{ ts: number; tz: number; carbs: number }>(
    `SELECT ts, tz_offset_min AS tz, total_carbs_g AS carbs FROM meals
     WHERE deleted_at IS NULL AND ts >= ? AND ts < ? ORDER BY ts`,
    from, to,
  );
  return {
    readings: readings.map((r) => ({ ts: r.ts, tzOffsetMin: r.tz, valueMgdl: r.v, context: r.context })),
    doses: doses.map((d) => ({
      ts: d.ts, tzOffsetMin: d.tz, kind: d.kind, units: d.units, purpose: d.purpose, correctionU: d.corr,
    })),
    meals: meals.map((m) => ({ ts: m.ts, tzOffsetMin: m.tz, carbsG: m.carbs })),
  };
}
