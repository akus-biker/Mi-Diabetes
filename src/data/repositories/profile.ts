import type { SQLiteDatabase } from 'expo-sqlite';
import {
  type IobModel, type SegmentLabel, type TherapyProfile, type TherapySegment,
  validateIcr, validateInsulinDuration, validateIsf, validateMaxBolus, validatePeak,
  validatePenIncrement, validateRange, validateTarget, worst, type ValidationResult,
} from '../../domain';
import { newId, ValidationError } from './common';

export type StoredProfile = TherapyProfile & { id: string; createdAt: number };

interface ProfileRow {
  id: string;
  target_mgdl: number;
  range_low_mgdl: number;
  range_high_mgdl: number;
  insulin_duration_min: number;
  iob_model: IobModel;
  iob_peak_min: number;
  rapid_insulin_name: string;
  basal_insulin_name: string;
  pen_increment_u: number;
  max_bolus_u: number;
  created_at: number;
}
interface SegmentRow {
  label: SegmentLabel;
  start_minute: number | null;
  icr_g_per_u: number;
  isf_mgdl_per_u: number;
}

export async function getActiveProfile(db: SQLiteDatabase): Promise<StoredProfile | null> {
  const p = await db.getFirstAsync<ProfileRow>('SELECT * FROM therapy_profiles WHERE is_active = 1 LIMIT 1');
  if (!p) return null;
  const segs = await db.getAllAsync<SegmentRow>(
    'SELECT label, start_minute, icr_g_per_u, isf_mgdl_per_u FROM therapy_segments WHERE profile_id = ?',
    p.id,
  );
  return {
    id: p.id,
    createdAt: p.created_at,
    targetMgdl: p.target_mgdl,
    rangeLowMgdl: p.range_low_mgdl,
    rangeHighMgdl: p.range_high_mgdl,
    insulinDurationMin: p.insulin_duration_min,
    iobModel: p.iob_model,
    iobPeakMin: p.iob_peak_min,
    rapidInsulinName: p.rapid_insulin_name,
    basalInsulinName: p.basal_insulin_name,
    penIncrementU: p.pen_increment_u,
    maxBolusU: p.max_bolus_u,
    segments: segs.map<TherapySegment>((s) => ({
      label: s.label,
      startMinute: s.start_minute,
      icrGPerU: s.icr_g_per_u,
      isfMgdlPerU: s.isf_mgdl_per_u,
    })),
  };
}

/** Valida todo el perfil. Devuelve la validación más grave. */
export function validateProfile(p: TherapyProfile): ValidationResult {
  const checks: ValidationResult[] = [
    validateTarget(p.targetMgdl),
    validateRange(p.rangeLowMgdl, p.rangeHighMgdl),
    validateInsulinDuration(p.insulinDurationMin),
    validatePenIncrement(p.penIncrementU),
    validateMaxBolus(p.maxBolusU),
  ];
  if (p.iobModel === 'exponential') checks.push(validatePeak(p.iobPeakMin, p.insulinDurationMin));
  if (p.targetMgdl < p.rangeLowMgdl || p.targetMgdl > p.rangeHighMgdl) {
    checks.push({ level: 'reject', message: 'El objetivo tiene que estar dentro del rango objetivo.' });
  }
  const timed = p.segments.filter((s) => s.startMinute !== null);
  if (timed.length === 0) checks.push({ level: 'reject', message: 'Cargá al menos una franja con horario.' });
  const starts = new Set(timed.map((s) => s.startMinute));
  if (starts.size !== timed.length) checks.push({ level: 'reject', message: 'Dos franjas no pueden empezar a la misma hora.' });
  for (const s of p.segments) {
    const icr = validateIcr(s.icrGPerU);
    const isf = validateIsf(s.isfMgdlPerU);
    checks.push(
      icr.level === 'ok' ? icr : { ...icr, message: `${s.label}: ${icr.message}` },
      isf.level === 'ok' ? isf : { ...isf, message: `${s.label}: ${isf.message}` },
    );
  }
  return worst(...checks);
}

/**
 * Guarda una NUEVA versión del perfil y la deja activa. La anterior queda en el
 * historial (los cálculos viejos siguen apuntando a la versión que usaron).
 */
export async function saveProfile(db: SQLiteDatabase, p: TherapyProfile): Promise<string> {
  const v = validateProfile(p);
  if (v.level === 'reject') throw new ValidationError(v.message ?? 'Perfil inválido');
  const id = newId();
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE therapy_profiles SET is_active = 0 WHERE is_active = 1');
    await db.runAsync(
      `INSERT INTO therapy_profiles (id, is_active, target_mgdl, range_low_mgdl, range_high_mgdl,
         insulin_duration_min, iob_model, iob_peak_min, rapid_insulin_name, basal_insulin_name,
         pen_increment_u, max_bolus_u, created_at)
       VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, p.targetMgdl, p.rangeLowMgdl, p.rangeHighMgdl, p.insulinDurationMin, p.iobModel,
      p.iobPeakMin, p.rapidInsulinName, p.basalInsulinName, p.penIncrementU, p.maxBolusU, Date.now(),
    );
    for (const s of p.segments) {
      await db.runAsync(
        `INSERT INTO therapy_segments (id, profile_id, label, start_minute, icr_g_per_u, isf_mgdl_per_u)
         VALUES (?, ?, ?, ?, ?, ?)`,
        newId(), id, s.label, s.startMinute, s.icrGPerU, s.isfMgdlPerU,
      );
    }
  });
  return id;
}
