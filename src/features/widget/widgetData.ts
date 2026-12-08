import type { SQLiteDatabase } from 'expo-sqlite';
import { getLatestGlucose } from '../../data/repositories/glucose';
import { getActiveProfile } from '../../data/repositories/profile';
import { getSettings } from '../../data/repositories/settings';
import { buildWidgetModel, SETUP_MODEL, type WidgetModel } from './widgetModel';

/** Lee de la base lo que muestra el widget. Si algo falta (app sin configurar), pide abrir la app. */
export async function loadWidgetModel(db: SQLiteDatabase, now = Date.now()): Promise<WidgetModel> {
  try {
    const [settings, profile, reading] = await Promise.all([getSettings(db), getActiveProfile(db), getLatestGlucose(db)]);
    if (!settings.disclaimerAcceptedAt || !profile) return SETUP_MODEL;
    return buildWidgetModel(
      {
        reading,
        unit: settings.glucoseUnit,
        hypoThreshold: settings.hypoThreshold,
        hyperThreshold: settings.hyperThreshold,
        rangeLowMgdl: profile.rangeLowMgdl,
        rangeHighMgdl: profile.rangeHighMgdl,
      },
      now,
    );
  } catch {
    return SETUP_MODEL;
  }
}
