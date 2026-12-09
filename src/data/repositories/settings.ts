import type { SQLiteDatabase } from 'expo-sqlite';
import { DEFAULT_AREAS, MASCOT_NAMES, ZONE_AREAS, type CarbUnit, type MascotKind, type GlucoseUnit, type InsulinKind, type ZoneArea } from '../../domain';

export interface AppSettings {
  glucoseUnit: GlucoseUnit;
  carbUnit: CarbUnit;
  gramsPerPortion: number;
  useNetCarbs: boolean;
  hypoThreshold: number;
  hyperThreshold: number;
  hypoMessage: string;
  theme: 'system' | 'dark' | 'light';
  disclaimerAcceptedAt: number | null;
  /** Zonas del cuerpo que usás para cada insulina (la rotación sugiere solo entre esas). */
  zoneAreas: Record<InsulinKind, ZoneArea[]>;
  mascot: MascotSettings;
}

export interface MascotSettings {
  enabled: boolean;
  kind: MascotKind;
  /** true = los recordatorios suenan con el sonido de la mascota; false = sonido del celular. */
  sound: boolean;
}

interface Row {
  glucose_unit: GlucoseUnit;
  carb_unit: CarbUnit;
  grams_per_portion: number;
  use_net_carbs: number;
  hypo_threshold: number;
  hyper_threshold: number;
  hypo_message: string;
  theme: AppSettings['theme'];
  disclaimer_accepted_at: number | null;
  rapid_zones: string | null;
  basal_zones: string | null;
  mascot_enabled?: number;
  mascot_kind?: string;
  mascot_sound?: number;
}

function parseAreas(json: string | null, fallback: ZoneArea[]): ZoneArea[] {
  if (!json) return fallback;
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? ZONE_AREAS.filter((a) => v.includes(a)) : fallback;
  } catch {
    return fallback;
  }
}

export async function getSettings(db: SQLiteDatabase): Promise<AppSettings> {
  const r = await db.getFirstAsync<Row>('SELECT * FROM app_settings WHERE id = 1');
  if (!r) throw new Error('Faltan los ajustes');
  return {
    glucoseUnit: r.glucose_unit,
    carbUnit: r.carb_unit,
    gramsPerPortion: r.grams_per_portion,
    useNetCarbs: r.use_net_carbs === 1,
    hypoThreshold: r.hypo_threshold,
    hyperThreshold: r.hyper_threshold,
    hypoMessage: r.hypo_message,
    theme: r.theme,
    disclaimerAcceptedAt: r.disclaimer_accepted_at,
    zoneAreas: {
      rapid: parseAreas(r.rapid_zones, DEFAULT_AREAS.rapid),
      basal: parseAreas(r.basal_zones, DEFAULT_AREAS.basal),
    },
    mascot: {
      enabled: r.mascot_enabled !== 0,
      kind: r.mascot_kind && r.mascot_kind in MASCOT_NAMES ? (r.mascot_kind as MascotKind) : 'gota',
      sound: r.mascot_sound !== 0,
    },
  };
}

export async function saveSettings(db: SQLiteDatabase, s: Omit<AppSettings, 'disclaimerAcceptedAt' | 'zoneAreas' | 'mascot'>) {
  if (!(s.gramsPerPortion > 0 && s.gramsPerPortion <= 50)) throw new Error('Gramos por porción inválidos');
  if (!(s.hypoThreshold >= 50 && s.hypoThreshold <= 90)) throw new Error('El umbral de hipo tiene que estar entre 50 y 90');
  if (!(s.hyperThreshold >= 160 && s.hyperThreshold <= 400)) throw new Error('El umbral de hiper tiene que estar entre 160 y 400');
  await db.runAsync(
    `UPDATE app_settings SET glucose_unit = ?, carb_unit = ?, grams_per_portion = ?, use_net_carbs = ?,
       hypo_threshold = ?, hyper_threshold = ?, hypo_message = ?, theme = ? WHERE id = 1`,
    s.glucoseUnit, s.carbUnit, s.gramsPerPortion, s.useNetCarbs ? 1 : 0,
    s.hypoThreshold, s.hyperThreshold, s.hypoMessage, s.theme,
  );
}

export async function acceptDisclaimer(db: SQLiteDatabase) {
  await db.runAsync('UPDATE app_settings SET disclaimer_accepted_at = ? WHERE id = 1', Date.now());
}

export async function saveZoneAreas(db: SQLiteDatabase, areas: Record<InsulinKind, ZoneArea[]>) {
  for (const k of ['rapid', 'basal'] as const) {
    if (areas[k].length === 0) throw new Error('Elegí al menos una zona para cada insulina');
    if (areas[k].some((a) => !ZONE_AREAS.includes(a))) throw new Error('Zona inválida');
  }
  await db.runAsync(
    'UPDATE app_settings SET rapid_zones = ?, basal_zones = ? WHERE id = 1',
    JSON.stringify(areas.rapid), JSON.stringify(areas.basal),
  );
}

export async function saveMascotSettings(db: SQLiteDatabase, m: MascotSettings) {
  if (!(m.kind in MASCOT_NAMES)) throw new Error('Mascota desconocida');
  await db.runAsync(
    'UPDATE app_settings SET mascot_enabled = ?, mascot_kind = ?, mascot_sound = ? WHERE id = 1',
    m.enabled ? 1 : 0, m.kind, m.sound ? 1 : 0,
  );
}
