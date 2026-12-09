import type { SQLiteDatabase } from 'expo-sqlite';
import { FOODS_AR } from '../seed/foodsAr';
import { FOODS_AR_2 } from '../seed/foodsAr2';
import { newId } from '../repositories/common';

/**
 * Migraciones en orden. Cada una corre UNA vez, dentro de una transacción
 * junto con el cambio de `user_version`. Nunca se edita una migración ya publicada:
 * los cambios nuevos van en una migración nueva.
 */
const MIGRATIONS: ((db: SQLiteDatabase) => Promise<void>)[] = [
  // v1: esquema del MVP (docs/arquitectura.md §4)
  async (db) => {
    await db.execAsync(`
      CREATE TABLE app_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        glucose_unit TEXT NOT NULL DEFAULT 'mg_dl',
        carb_unit TEXT NOT NULL DEFAULT 'grams',
        grams_per_portion REAL NOT NULL DEFAULT 15,
        use_net_carbs INTEGER NOT NULL DEFAULT 0,
        hypo_threshold INTEGER NOT NULL DEFAULT 70,
        hyper_threshold INTEGER NOT NULL DEFAULT 250,
        hypo_message TEXT NOT NULL,
        lock_enabled INTEGER NOT NULL DEFAULT 0,
        theme TEXT NOT NULL DEFAULT 'system',
        disclaimer_accepted_at INTEGER
      );

      CREATE TABLE therapy_profiles (
        id TEXT PRIMARY KEY NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 0,
        target_mgdl INTEGER NOT NULL,
        range_low_mgdl INTEGER NOT NULL,
        range_high_mgdl INTEGER NOT NULL,
        insulin_duration_min INTEGER NOT NULL,
        iob_model TEXT NOT NULL,
        iob_peak_min INTEGER NOT NULL,
        rapid_insulin_name TEXT NOT NULL DEFAULT '',
        basal_insulin_name TEXT NOT NULL DEFAULT '',
        pen_increment_u REAL NOT NULL,
        max_bolus_u REAL NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE therapy_segments (
        id TEXT PRIMARY KEY NOT NULL,
        profile_id TEXT NOT NULL REFERENCES therapy_profiles(id),
        label TEXT NOT NULL,
        start_minute INTEGER,
        icr_g_per_u REAL NOT NULL,
        isf_mgdl_per_u REAL NOT NULL
      );
      CREATE INDEX idx_segments_profile ON therapy_segments(profile_id);

      CREATE TABLE glucose_readings (
        id TEXT PRIMARY KEY NOT NULL,
        ts INTEGER NOT NULL,
        tz_offset_min INTEGER NOT NULL,
        value_mgdl INTEGER NOT NULL,
        context TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'manual',
        note TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );
      CREATE INDEX idx_glucose_ts ON glucose_readings(ts);

      CREATE TABLE tags (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL UNIQUE
      );
      CREATE TABLE glucose_reading_tags (
        reading_id TEXT NOT NULL REFERENCES glucose_readings(id),
        tag_id TEXT NOT NULL REFERENCES tags(id),
        PRIMARY KEY (reading_id, tag_id)
      );

      CREATE TABLE foods (
        id TEXT PRIMARY KEY NOT NULL,
        source TEXT NOT NULL,
        barcode TEXT,
        name TEXT NOT NULL,
        brand TEXT,
        carbs_per_100g REAL NOT NULL,
        sugars_per_100g REAL,
        fiber_per_100g REAL,
        kcal_per_100g REAL,
        protein_per_100g REAL,
        fat_per_100g REAL,
        serving_g REAL,
        serving_label TEXT,
        gi_level TEXT,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        use_count INTEGER NOT NULL DEFAULT 0,
        last_used_at INTEGER,
        fetched_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );
      CREATE INDEX idx_foods_barcode ON foods(barcode);
      CREATE INDEX idx_foods_name ON foods(name);

      CREATE TABLE meals (
        id TEXT PRIMARY KEY NOT NULL,
        ts INTEGER NOT NULL,
        tz_offset_min INTEGER NOT NULL,
        meal_type TEXT NOT NULL,
        total_carbs_g REAL NOT NULL,
        favorite_name TEXT,
        repeated_from_meal_id TEXT,
        note TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );
      CREATE INDEX idx_meals_ts ON meals(ts);

      CREATE TABLE meal_items (
        id TEXT PRIMARY KEY NOT NULL,
        meal_id TEXT NOT NULL REFERENCES meals(id),
        food_id TEXT REFERENCES foods(id),
        name_snapshot TEXT NOT NULL,
        grams REAL,
        carbs_g REAL NOT NULL,
        fiber_g REAL NOT NULL DEFAULT 0
      );
      CREATE INDEX idx_meal_items_meal ON meal_items(meal_id);

      CREATE TABLE insulin_doses (
        id TEXT PRIMARY KEY NOT NULL,
        ts INTEGER NOT NULL,
        tz_offset_min INTEGER NOT NULL,
        kind TEXT NOT NULL,
        insulin_name TEXT,
        units REAL NOT NULL,
        purpose TEXT NOT NULL,
        site_zone TEXT,
        bolus_calculation_id TEXT,
        note TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );
      CREATE INDEX idx_doses_ts ON insulin_doses(ts);

      CREATE TABLE bolus_calculations (
        id TEXT PRIMARY KEY NOT NULL,
        ts INTEGER NOT NULL,
        profile_id TEXT NOT NULL REFERENCES therapy_profiles(id),
        meal_id TEXT REFERENCES meals(id),
        glucose_reading_id TEXT REFERENCES glucose_readings(id),
        segment_label TEXT NOT NULL,
        carbs_g REAL NOT NULL,
        glucose_mgdl INTEGER,
        icr_used REAL NOT NULL,
        isf_used REAL NOT NULL,
        target_used INTEGER NOT NULL,
        iob_used_u REAL NOT NULL,
        meal_bolus_u REAL NOT NULL,
        correction_raw_u REAL NOT NULL,
        correction_applied_u REAL NOT NULL,
        total_raw_u REAL NOT NULL,
        total_rounded_u REAL NOT NULL,
        exceeded_max INTEGER NOT NULL,
        warnings TEXT NOT NULL,
        status TEXT NOT NULL,
        insulin_dose_id TEXT REFERENCES insulin_doses(id)
      );
    `);

    await db.runAsync(
      'INSERT INTO app_settings (id, hypo_message) VALUES (1, ?)',
      DEFAULT_HYPO_MESSAGE,
    );
    for (const name of ['ejercicio', 'enfermedad', 'estrés']) {
      await db.runAsync('INSERT INTO tags (id, name) VALUES (?, ?)', `tag-${name}`, name);
    }
    const now = Date.now();
    for (const f of FOODS_AR) {
      await db.runAsync(
        `INSERT INTO foods (id, source, name, carbs_per_100g, sugars_per_100g, fiber_per_100g,
           serving_g, serving_label, gi_level, created_at, updated_at)
         VALUES (?, 'local_ar', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        f.id, f.name, f.carbsPer100g, f.sugarsPer100g, f.fiberPer100g, f.servingG, f.servingLabel,
        f.giLevel, now, now,
      );
    }
  },

  // v2 (paso 3): recordatorios y zonas preferidas para cada insulina
  async (db) => {
    await db.execAsync(`
      CREATE TABLE reminders (
        id TEXT PRIMARY KEY NOT NULL,
        type TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        time_of_day_min INTEGER,
        days_mask INTEGER NOT NULL DEFAULT 127,
        offset_min INTEGER,
        hours_without_log INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX idx_reminders_type ON reminders(type);
      CREATE INDEX idx_doses_site ON insulin_doses(site_zone, ts);

      ALTER TABLE app_settings ADD COLUMN rapid_zones TEXT;
      ALTER TABLE app_settings ADD COLUMN basal_zones TEXT;
    `);
    const now = Date.now();
    // Los controles post-bolo (2 h) y post-hipo (15 min) vienen activados.
    await db.runAsync(
      `INSERT INTO reminders (id, type, enabled, offset_min, created_at, updated_at)
       VALUES (?, 'post_bolus', 1, 120, ?, ?), (?, 'hypo_recheck', 1, 15, ?, ?)`,
      newId(), now, now, newId(), now, now,
    );
  },

  // v3: más comidas argentinas en la base local. OR IGNORE por si alguna ya existe.
  async (db) => {
    const now = Date.now();
    for (const f of FOODS_AR_2) {
      await db.runAsync(
        `INSERT OR IGNORE INTO foods (id, source, name, carbs_per_100g, sugars_per_100g, fiber_per_100g,
           serving_g, serving_label, gi_level, created_at, updated_at)
         VALUES (?, 'local_ar', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        f.id, f.name, f.carbsPer100g, f.sugarsPer100g, f.fiberPer100g, f.servingG, f.servingLabel,
        f.giLevel, now, now,
      );
    }
  },

  // v4: la mascota (activada, cuál es y si los recordatorios usan su sonido).
  async (db) => {
    const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings)');
    const has = (c: string) => cols.some((x) => x.name === c);
    if (!has('mascot_enabled')) await db.execAsync('ALTER TABLE app_settings ADD COLUMN mascot_enabled INTEGER NOT NULL DEFAULT 1');
    if (!has('mascot_kind')) await db.execAsync("ALTER TABLE app_settings ADD COLUMN mascot_kind TEXT NOT NULL DEFAULT 'gota'");
    if (!has('mascot_sound')) await db.execAsync('ALTER TABLE app_settings ADD COLUMN mascot_sound INTEGER NOT NULL DEFAULT 1');
  },
];

export const DEFAULT_HYPO_MESSAGE =
  'Regla 15/15: tomá 15 g de azúcar rápida (medio vaso de jugo o gaseosa común, o 3 caramelos). ' +
  'Esperá 15 minutos y volvé a medir. Si seguís por debajo de 70, repetí.';

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function migrate(db: SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (!row) throw new Error('No se pudo leer la versión de la base');
  const current = row.user_version;
  if (current > SCHEMA_VERSION) {
    throw new Error('La base es de una versión más nueva de la app');
  }
  for (let v = current; v < SCHEMA_VERSION; v++) {
    await db.withTransactionAsync(async () => {
      await MIGRATIONS[v](db);
      await db.execAsync(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
