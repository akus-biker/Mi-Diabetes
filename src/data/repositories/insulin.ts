import type { SQLiteDatabase } from 'expo-sqlite';
import {
  isValidSite, validateDoseUnits, validateEventTime,
  type DoseForIob, type InsulinKind, type SiteUse,
} from '../../domain';
import { newId, tzOffsetMin, ValidationError } from './common';

export type DosePurpose = 'meal' | 'correction' | 'meal_and_correction' | 'basal';

export interface InsulinDose extends DoseForIob {
  id: string;
  purpose: string;
  insulinName: string | null;
  siteZone: string | null;
  note: string | null;
}

interface Row {
  id: string;
  ts: number;
  units: number;
  kind: InsulinKind;
  purpose: string;
  insulin_name: string | null;
  site_zone: string | null;
  note: string | null;
}

const map = (r: Row): InsulinDose => ({
  id: r.id, ts: r.ts, units: r.units, kind: r.kind, purpose: r.purpose,
  insulinName: r.insulin_name, siteZone: r.site_zone, note: r.note,
});

/** Dosis no borradas desde `sinceMs` (para la IOB y el historial). */
export async function listDosesSince(db: SQLiteDatabase, sinceMs: number): Promise<InsulinDose[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT id, ts, units, kind, purpose, insulin_name, site_zone, note FROM insulin_doses
     WHERE deleted_at IS NULL AND ts >= ? ORDER BY ts DESC`,
    sinceMs,
  );
  return rows.map(map);
}

export interface NewInsulinDose {
  ts: number;
  kind: InsulinKind;
  units: number;
  /** Para basal se ignora (siempre 'basal'). */
  purpose?: Exclude<DosePurpose, 'basal'>;
  insulinName?: string | null;
  siteZone?: string | null;
  note?: string | null;
}

/** Registro manual de una dosis (basal, o rápida fuera de la calculadora). */
export async function addInsulinDose(db: SQLiteDatabase, d: NewInsulinDose): Promise<string> {
  const v = validateDoseUnits(d.units);
  if (v.level === 'reject') throw new ValidationError(v.message!);
  const t = validateEventTime(d.ts, Date.now());
  if (t.level === 'reject') throw new ValidationError(t.message!);
  if (d.kind !== 'rapid' && d.kind !== 'basal') throw new ValidationError('Tipo de insulina inválido');
  if (d.siteZone && !isValidSite(d.siteZone)) throw new ValidationError('Zona de aplicación inválida');
  const purpose: DosePurpose = d.kind === 'basal' ? 'basal' : d.purpose ?? 'correction';
  const id = newId();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO insulin_doses (id, ts, tz_offset_min, kind, insulin_name, units, purpose, site_zone,
       note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, d.ts, tzOffsetMin(d.ts), d.kind, d.insulinName || null, d.units, purpose, d.siteZone ?? null,
    d.note ?? null, now, now,
  );
  return id;
}

/** Dónde te aplicaste en los últimos `days` días (para la rotación de zonas). */
export async function listSiteHistory(db: SQLiteDatabase, days = 30, nowMs = Date.now()): Promise<SiteUse[]> {
  return db.getAllAsync<SiteUse>(
    `SELECT site_zone AS site, ts FROM insulin_doses
     WHERE deleted_at IS NULL AND site_zone IS NOT NULL AND ts >= ? ORDER BY ts DESC`,
    nowMs - days * 24 * 3600_000,
  );
}

/** Momentos de las dosis basales recientes (para no recordar la basal si ya la registraste). */
export async function listBasalTimesSince(db: SQLiteDatabase, sinceMs: number): Promise<number[]> {
  const rows = await db.getAllAsync<{ ts: number }>(
    `SELECT ts FROM insulin_doses WHERE deleted_at IS NULL AND kind = 'basal' AND ts >= ?`,
    sinceMs,
  );
  return rows.map((r) => r.ts);
}
