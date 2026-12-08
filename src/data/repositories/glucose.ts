import type { SQLiteDatabase } from 'expo-sqlite';
import { type GlucoseContext, validateEventTime, validateGlucose } from '../../domain';
import { newId, tzOffsetMin, ValidationError } from './common';

export interface GlucoseReading {
  id: string;
  ts: number;
  valueMgdl: number;
  context: GlucoseContext;
  note: string | null;
}

export interface NewGlucoseReading {
  ts: number;
  valueMgdl: number;
  context: GlucoseContext;
  note?: string | null;
  tagIds?: string[];
  /** true si el usuario ya confirmó un valor "raro" (ej. 450). */
  confirmed?: boolean;
}

export async function addGlucoseReading(db: SQLiteDatabase, r: NewGlucoseReading): Promise<string> {
  const v = validateGlucose(r.valueMgdl);
  if (v.level === 'reject' || (v.level === 'confirm' && !r.confirmed)) {
    throw new ValidationError(v.message ?? 'Glucemia inválida');
  }
  const t = validateEventTime(r.ts, Date.now());
  if (t.level === 'reject') throw new ValidationError(t.message!);
  const id = newId();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO glucose_readings (id, ts, tz_offset_min, value_mgdl, context, source, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'manual', ?, ?, ?)`,
    id, r.ts, tzOffsetMin(r.ts), Math.round(r.valueMgdl), r.context, r.note ?? null, now, now,
  );
  for (const tagId of r.tagIds ?? []) {
    await db.runAsync('INSERT INTO glucose_reading_tags (reading_id, tag_id) VALUES (?, ?)', id, tagId);
  }
  return id;
}

interface Row {
  id: string;
  ts: number;
  value_mgdl: number;
  context: GlucoseContext;
  note: string | null;
}
const map = (r: Row): GlucoseReading => ({
  id: r.id, ts: r.ts, valueMgdl: r.value_mgdl, context: r.context, note: r.note,
});

export async function getLatestGlucose(db: SQLiteDatabase): Promise<GlucoseReading | null> {
  const r = await db.getFirstAsync<Row>(
    'SELECT id, ts, value_mgdl, context, note FROM glucose_readings WHERE deleted_at IS NULL ORDER BY ts DESC LIMIT 1',
  );
  return r ? map(r) : null;
}

export async function listGlucoseSince(db: SQLiteDatabase, sinceMs: number): Promise<GlucoseReading[]> {
  const rows = await db.getAllAsync<Row>(
    'SELECT id, ts, value_mgdl, context, note FROM glucose_readings WHERE deleted_at IS NULL AND ts >= ? ORDER BY ts DESC',
    sinceMs,
  );
  return rows.map(map);
}

export async function listTags(db: SQLiteDatabase): Promise<{ id: string; name: string }[]> {
  return db.getAllAsync('SELECT id, name FROM tags ORDER BY name');
}

export async function getGlucoseReading(db: SQLiteDatabase, id: string): Promise<GlucoseReading | null> {
  const r = await db.getFirstAsync<Row>(
    'SELECT id, ts, value_mgdl, context, note FROM glucose_readings WHERE id = ? AND deleted_at IS NULL',
    id,
  );
  return r ? map(r) : null;
}

export interface GlucoseEdit {
  ts: number;
  valueMgdl: number;
  context: GlucoseContext;
  note: string | null;
  confirmed?: boolean;
}

/** Corrige una glucemia ya cargada (valor, hora, momento o nota). */
export async function updateGlucoseReading(db: SQLiteDatabase, id: string, e: GlucoseEdit) {
  const v = validateGlucose(e.valueMgdl);
  if (v.level === 'reject' || (v.level === 'confirm' && !e.confirmed)) {
    throw new ValidationError(v.message ?? 'Glucemia inválida');
  }
  const t = validateEventTime(e.ts, Date.now());
  if (t.level === 'reject') throw new ValidationError(t.message!);
  const r = await db.runAsync(
    `UPDATE glucose_readings SET ts = ?, tz_offset_min = ?, value_mgdl = ?, context = ?, note = ?, updated_at = ?
     WHERE id = ? AND deleted_at IS NULL`,
    e.ts, tzOffsetMin(e.ts), Math.round(e.valueMgdl), e.context, e.note, Date.now(), id,
  );
  if (r.changes === 0) throw new ValidationError('Ese registro ya no existe');
}

/** Borra una glucemia (queda marcada como borrada, no se pierde del todo). */
export async function deleteGlucoseReading(db: SQLiteDatabase, id: string) {
  await db.runAsync('UPDATE glucose_readings SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL', Date.now(), id);
}
