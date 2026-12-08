import type { SQLiteDatabase } from 'expo-sqlite';
import { getOrCreateDbKey, isHexKey } from '../../services/security/dbKey';
import { migrate } from './migrations';

export const DATABASE_NAME = 'mi-diabetes.db';

/**
 * Se ejecuta al abrir la app, antes de mostrar cualquier pantalla.
 * 1. Clave de cifrado (SQLCipher) — tiene que ir antes que cualquier otra consulta.
 * 2. Ajustes de conexión.
 * 3. Migraciones.
 */
export async function initDatabase(db: SQLiteDatabase): Promise<void> {
  const key = await getOrCreateDbKey();
  if (!isHexKey(key)) throw new Error('Clave de base inválida');
  // Formato "raw key" de SQLCipher. La clave es hex validado, no texto del usuario.
  await db.execAsync(`PRAGMA key = "x'${key}'"`);
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrate(db);
}
