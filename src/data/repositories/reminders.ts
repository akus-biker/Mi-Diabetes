import type { SQLiteDatabase } from 'expo-sqlite';
import {
  DEFAULT_GREETING, validateBasalReminder, validateFollowUps, validateNoGlucose,
  type GreetingSettings,
  type BasalReminder, type FollowUpSettings, type NoGlucoseSettings, type PreMealReminder,
} from '../../domain';
import { newId, ValidationError } from './common';

/**
 * Tabla `reminders`:
 * - type 'basal': time_of_day_min + days_mask; offset_min = segundo aviso si no la registraste (o null).
 * - type 'pre_meal': time_of_day_min + days_mask (sin segundo aviso).
 * - type 'post_bolus' / 'hypo_recheck': una fila cada uno; offset_min = minutos después.
 * - type 'no_glucose': una fila; hours_without_log = horas sin medir para avisar.
 * - type 'greeting': una fila; time_of_day_min = hora del saludo diario de la mascota.
 */
interface Row {
  id: string;
  type: string;
  enabled: number;
  time_of_day_min: number | null;
  days_mask: number;
  offset_min: number | null;
  hours_without_log: number | null;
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

export async function listPreMealReminders(db: SQLiteDatabase): Promise<PreMealReminder[]> {
  const rows = await db.getAllAsync<Row>(
    "SELECT * FROM reminders WHERE type = 'pre_meal' ORDER BY time_of_day_min",
  );
  return rows.map((r) => ({
    id: r.id, enabled: r.enabled === 1, timeOfDayMin: r.time_of_day_min ?? 0, daysMask: r.days_mask,
  }));
}

/** Crea (sin id) o actualiza (con id) un recordatorio "antes de comer". Devuelve el id. */
export async function savePreMealReminder(
  db: SQLiteDatabase,
  r: Omit<PreMealReminder, 'id'> & { id?: string },
): Promise<string> {
  const err = validateBasalReminder({ ...r, nagAfterMin: null });
  if (err) throw new ValidationError(err);
  const now = Date.now();
  if (r.id) {
    await db.runAsync(
      `UPDATE reminders SET enabled = ?, time_of_day_min = ?, days_mask = ?, updated_at = ?
       WHERE id = ? AND type = 'pre_meal'`,
      r.enabled ? 1 : 0, r.timeOfDayMin, r.daysMask, now, r.id,
    );
    return r.id;
  }
  const id = newId();
  await db.runAsync(
    `INSERT INTO reminders (id, type, enabled, time_of_day_min, days_mask, created_at, updated_at)
     VALUES (?, 'pre_meal', ?, ?, ?, ?, ?)`,
    id, r.enabled ? 1 : 0, r.timeOfDayMin, r.daysMask, now, now,
  );
  return id;
}

export async function deletePreMealReminder(db: SQLiteDatabase, id: string) {
  await db.runAsync("DELETE FROM reminders WHERE id = ? AND type = 'pre_meal'", id);
}

/** Aviso "hace X horas que no medís". Si nunca se configuró: activado, 6 horas. */
export async function getNoGlucoseSettings(db: SQLiteDatabase): Promise<NoGlucoseSettings> {
  const r = await db.getFirstAsync<Row>("SELECT * FROM reminders WHERE type = 'no_glucose'");
  return { enabled: r ? r.enabled === 1 : true, hours: r?.hours_without_log ?? 6 };
}

export async function saveNoGlucoseSettings(db: SQLiteDatabase, s: NoGlucoseSettings) {
  const err = validateNoGlucose(s);
  if (err) throw new ValidationError(err);
  const now = Date.now();
  const r = await db.runAsync(
    "UPDATE reminders SET enabled = ?, hours_without_log = ?, updated_at = ? WHERE type = 'no_glucose'",
    s.enabled ? 1 : 0, s.hours, now,
  );
  if (r.changes === 0) {
    await db.runAsync(
      `INSERT INTO reminders (id, type, enabled, hours_without_log, created_at, updated_at)
       VALUES (?, 'no_glucose', ?, ?, ?, ?)`,
      newId(), s.enabled ? 1 : 0, s.hours, now, now,
    );
  }
}

/** Saludo diario de la mascota. Si nunca se configuró: activado, 8:30. */
export async function getGreetingSettings(db: SQLiteDatabase): Promise<GreetingSettings> {
  const r = await db.getFirstAsync<Row>("SELECT * FROM reminders WHERE type = 'greeting'");
  if (!r) return { ...DEFAULT_GREETING };
  return { enabled: r.enabled === 1, timeOfDayMin: r.time_of_day_min ?? DEFAULT_GREETING.timeOfDayMin };
}

export async function saveGreetingSettings(db: SQLiteDatabase, s: GreetingSettings) {
  if (!(Number.isInteger(s.timeOfDayMin) && s.timeOfDayMin >= 0 && s.timeOfDayMin < 1440)) {
    throw new ValidationError('Horario inválido');
  }
  const now = Date.now();
  const r = await db.runAsync(
    "UPDATE reminders SET enabled = ?, time_of_day_min = ?, updated_at = ? WHERE type = 'greeting'",
    s.enabled ? 1 : 0, s.timeOfDayMin, now,
  );
  if (r.changes === 0) {
    await db.runAsync(
      `INSERT INTO reminders (id, type, enabled, time_of_day_min, created_at, updated_at)
       VALUES (?, 'greeting', ?, ?, ?, ?)`,
      newId(), s.enabled ? 1 : 0, s.timeOfDayMin, now, now,
    );
  }
}
