import type { SQLiteDatabase } from 'expo-sqlite';
import type { DoseForIob, InsulinKind } from '../../domain';

export interface InsulinDose extends DoseForIob {
  id: string;
  purpose: string;
  insulinName: string | null;
}

interface Row {
  id: string;
  ts: number;
  units: number;
  kind: InsulinKind;
  purpose: string;
  insulin_name: string | null;
}

/** Dosis no borradas desde `sinceMs` (para la IOB y el historial). */
export async function listDosesSince(db: SQLiteDatabase, sinceMs: number): Promise<InsulinDose[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT id, ts, units, kind, purpose, insulin_name FROM insulin_doses
     WHERE deleted_at IS NULL AND ts >= ? ORDER BY ts DESC`,
    sinceMs,
  );
  return rows.map((r) => ({
    id: r.id, ts: r.ts, units: r.units, kind: r.kind, purpose: r.purpose, insulinName: r.insulin_name,
  }));
}
