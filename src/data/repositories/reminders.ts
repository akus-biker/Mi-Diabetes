import type { SQLiteDatabase } from 'expo-sqlite';
import {
  validateBasalReminder, validateFollowUps, type BasalReminder, type FollowUpSettings,
} from '../../domain';
import { newId, ValidationError } from './common';

/**
 * Tabla `reminders`:
 * - type 'basal': time_of_day_min + days_mask; offset_min = segundo aviso si no la registraste (o null).
 * - type 'post_bolus' / 'hypo_recheck': una fila cada uno; offset_min = minutos después.
 */
interface Row {
  id: string;
  type: string;
  enabled: number;
  time_of_day_min: number | null;
  days_mask: number;
  offset_min: number | null;
}

export async function listBasalReminders(db: SQLiteDatabase): Promise<BasalReminder[]> {
  const rows = await db.getAllAsync<Row>(
    "SELECT * FROM reminders WHERE type = 'basal' ORDER BY time_of_day_min",
  );
  return rows.map((r) => ({
    id: r.id,
    enabled: r.enabled === 1,
    timeOfDayMin: r.time_of_day_min ?? 0,
    daysMask: r.days_mask,
    nagAfterMin: r.offset_min,
  }));
}

/** Crea (sin id) o actualiza (con id) un recordatorio de basal. Devuelve el id. */
export async function saveBasalReminder(
  db: SQLiteDatabase,
  r: Omit<BasalReminder, 'id'> & { id?: string },
): Promise<string> {
  const err = validateBasalReminder(r);
  if (err) throw new ValidationError(err);
  const now = Date.now();
  if (r.id) {
    await db.runAsync(
      `UPDATE reminders SET enabled = ?, time_of_day_min = ?, days_mask = ?, offset_min = ?, updated_at = ?
       WHERE id = ? AND type = 'basal'`,
      r.enabled ? 1 : 0, r.timeOfDayMin, r.daysMask, r.nagAfterMin, now, r.id,
    );
    return r.id;
  }
  const id = newId();
  await db.runAsync(
    `INSERT INTO reminders (id, type, enabled, time_of_day_min, days_mask, offset_min, created_at, updated_at)
     VALUES (?, 'basal', ?, ?, ?, ?, ?, ?)`,
    id, r.enabled ? 1 : 0, r.timeOfDayMin, r.daysMask, r.nagAfterMin, now, now,
  );
  return id;
}

export async function deleteBasalReminder(db: SQLiteDatabase, id: string) {
  await db.runAsync("DELETE FROM reminders WHERE id = ? AND type = 'basal'", id);
}

export async function getFollowUpSettings(db: SQLiteDatabase): Promise<FollowUpSettings> {
  const rows = await db.getAllAsync<Row>(
    "SELECT * FROM reminders WHERE type IN ('post_bolus', 'hypo_recheck')",
  );
  const pb = rows.find((r) => r.type === 'post_bolus');
  const hy = rows.find((r) => r.type === 'hypo_recheck');
  return {
    postBolusEnabled: pb ? pb.enabled === 1 : true,
    postBolusMin: pb?.offset_min ?? 120,
    hypoEnabled: hy ? hy.enabled === 1 : true,
    hypoMin: hy?.offset_min ?? 15,
  };
}

export async function saveFollowUpSettings(db: SQLiteDatabase, s: FollowUpSettings) {
  const err = validateFollowUps(s);
  if (err) throw new ValidationError(err);
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    for (const [type, enabled, offset] of [
      ['post_bolus', s.postBolusEnabled, s.postBolusMin],
      ['hypo_recheck', s.hypoEnabled, s.hypoMin],
    ] as const) {
      const r = await db.runAsync(
        'UPDATE reminders SET enabled = ?, offset_min = ?, updated_at = ? WHERE type = ?',
        enabled ? 1 : 0, offset, now, type,
      );
      if (r.changes === 0) {
        await db.runAsync(
          `INSERT INTO reminders (id, type, enabled, offset_min, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
          newId(), type, enabled ? 1 : 0, offset, now, now,
        );
      }
    }
  });
}
