import type { SQLiteDatabase } from 'expo-sqlite';
import { SCHEMA_VERSION } from '../db/migrations';

/**
 * Backup completo de la base: todas las tablas, fila por fila, en un objeto JSON.
 * Es genérico (lee las tablas que haya), así sigue andando cuando se agregan tablas nuevas.
 *
 * Al restaurar se MEZCLA con lo que ya hay en el celular, sin duplicar (cada registro tiene id):
 * - Registros con `updated_at` (glucemias, comidas, dosis, alimentos, recordatorios):
 *   gana la versión más nueva.
 * - Tratamiento (perfil) y ajustes: quedan los del backup.
 * - El resto (ítems de comidas, cálculos de bolo, etiquetas): se agregan los que falten.
 */

export const BACKUP_FORMAT = 'mi-diabetes-backup';

export interface BackupPayload {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  createdAt: number;
  tables: Record<string, Record<string, unknown>[]>;
}

export interface ImportSummary {
  /** Filas nuevas o actualizadas por tabla. */
  changed: Record<string, number>;
  totalChanged: number;
}

/** Recordatorios que existen una sola vez (no por id): el del backup reemplaza al del celular. */
const SINGLETON_REMINDERS = ['post_bolus', 'hypo_recheck', 'no_glucose', 'greeting'];

/** Tablas que el backup pisa enteras con la versión guardada. */
const REPLACE_TABLES = new Set(['app_settings', 'therapy_profiles', 'therapy_segments']);

const quoteIdent = (name: string) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Nombre inválido en el backup: ${name}`);
  return `"${name}"`;
};

async function listTables(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
  );
  return rows.map((r) => r.name);
}

async function tableColumns(db: SQLiteDatabase, table: string): Promise<{ name: string; pk: number }[]> {
  return db.getAllAsync<{ name: string; pk: number }>(`PRAGMA table_info(${quoteIdent(table)})`);
}

export async function exportBackup(db: SQLiteDatabase, now = Date.now()): Promise<BackupPayload> {
  const tables: BackupPayload['tables'] = {};
  for (const t of await listTables(db)) {
    tables[t] = await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${quoteIdent(t)}`);
  }
  return { format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, createdAt: now, tables };
}

/** Revisa que el contenido sea un backup de esta app y que se pueda leer con esta versión. */
export function validateBackup(data: unknown): BackupPayload {
  const b = data as Partial<BackupPayload> | null;
  if (!b || typeof b !== 'object' || b.format !== BACKUP_FORMAT || typeof b.tables !== 'object' || !b.tables) {
    throw new Error('Este archivo no es un backup de Mi Diabetes.');
  }
  if (typeof b.schemaVersion !== 'number' || b.schemaVersion > SCHEMA_VERSION) {
    throw new Error('El backup es de una versión más nueva de la app. Actualizá la app y probá de nuevo.');
  }
  for (const rows of Object.values(b.tables)) {
    if (!Array.isArray(rows)) throw new Error('El backup está dañado.');
  }
  return b as BackupPayload;
}

const isValue = (v: unknown): v is string | number | null =>
  v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));

export async function importBackup(db: SQLiteDatabase, payload: BackupPayload): Promise<ImportSummary> {
  const b = validateBackup(payload);
  const existing = new Set(await listTables(db));
  const changed: Record<string, number> = {};

  await db.withTransactionAsync(async () => {
    // Las referencias entre tablas se chequean al final, así el orden no importa.
    await db.execAsync('PRAGMA defer_foreign_keys = ON');

    // Si el backup trae un tratamiento activo, ese pasa a ser el activo.
    const backupHasActive = (b.tables.therapy_profiles ?? []).some((p) => p.is_active === 1);
    if (backupHasActive && existing.has('therapy_profiles')) {
      await db.runAsync('UPDATE therapy_profiles SET is_active = 0');
    }

    if (existing.has('reminders')) {
      for (const r of b.tables.reminders ?? []) {
        if (typeof r.type === 'string' && SINGLETON_REMINDERS.includes(r.type) && typeof r.id === 'string') {
          await db.runAsync('DELETE FROM reminders WHERE type = ? AND id != ?', r.type, r.id);
        }
      }
    }

    for (const [table, rows] of Object.entries(b.tables)) {
      // Tablas que esta versión no conoce: se ignoran.
      if (!existing.has(table) || rows.length === 0) continue;
      const cols = await tableColumns(db, table);
      const colNames = new Set(cols.map((c) => c.name));
      const hasId = colNames.has('id');
      const hasUpdated = colNames.has('updated_at');
      const replace = REPLACE_TABLES.has(table);
      let n = 0;

      for (const row of rows) {
        if (!row || typeof row !== 'object') throw new Error('El backup está dañado.');
        // Solo columnas que existen hoy (un backup viejo puede no tener las nuevas).
        const keys = Object.keys(row).filter((k) => colNames.has(k) && isValue(row[k]));
        if (keys.length === 0) continue;
        const values = keys.map((k) => row[k] as string | number | null);
        const cols = keys.map(quoteIdent).join(', ');
        const qs = keys.map(() => '?').join(', ');

        if (replace) {
          await db.runAsync(`INSERT OR REPLACE INTO ${quoteIdent(table)} (${cols}) VALUES (${qs})`, ...values);
          n++;
          continue;
        }
        if (hasId && hasUpdated && row.id != null) {
          const cur = await db.getFirstAsync<{ updated_at: number }>(
            `SELECT updated_at FROM ${quoteIdent(table)} WHERE id = ?`, row.id as string,
          );
          if (cur && !(Number(row.updated_at) > cur.updated_at)) continue;
          await db.runAsync(`INSERT OR REPLACE INTO ${quoteIdent(table)} (${cols}) VALUES (${qs})`, ...values);
          n++;
          continue;
        }
        const r = await db.runAsync(`INSERT OR IGNORE INTO ${quoteIdent(table)} (${cols}) VALUES (${qs})`, ...values);
        n += r.changes;
      }
      if (n > 0) changed[table] = n;
    }

    // Por las dudas: nunca dejar dos tratamientos activos.
    if (existing.has('therapy_profiles')) {
      const active = await db.getAllAsync<{ id: string }>(
        'SELECT id FROM therapy_profiles WHERE is_active = 1 ORDER BY created_at DESC',
      );
      if (active.length > 1) {
        await db.runAsync('UPDATE therapy_profiles SET is_active = 0 WHERE id != ?', active[0].id);
      }
    }
  });

  return { changed, totalChanged: Object.values(changed).reduce((a, x) => a + x, 0) };
}
