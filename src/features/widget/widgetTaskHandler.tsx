import * as SQLite from 'expo-sqlite';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { DATABASE_NAME } from '../../data/db/init';
import { getOrCreateDbKey, isHexKey } from '../../services/security/dbKey';
import { GlucoseWidget, WIDGET_NAME } from './GlucoseWidget';
import { loadWidgetModel } from './widgetData';
import { SETUP_MODEL, type WidgetModel } from './widgetModel';

/**
 * Corre en segundo plano (sin abrir la app) cuando Android pide dibujar el widget:
 * al agregarlo, al cambiarle el tamaño y cada 30 minutos.
 * Abre la base cifrada solo para leer; no migra ni escribe nada.
 */
async function readModelInBackground(): Promise<WidgetModel> {
  let db: SQLite.SQLiteDatabase | null = null;
  try {
    const key = await getOrCreateDbKey();
    if (!isHexKey(key)) return SETUP_MODEL;
    db = await SQLite.openDatabaseAsync(DATABASE_NAME);
    await db.execAsync(`PRAGMA key = "x'${key}'"`);
    return await loadWidgetModel(db);
  } catch {
    return SETUP_MODEL;
  } finally {
    await db?.closeAsync().catch(() => {});
  }
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps): Promise<void> {
  if (props.widgetInfo.widgetName !== WIDGET_NAME) return;
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(GlucoseWidget(await readModelInBackground()));
      break;
    default:
      // Los toques abren la app (OPEN_APP / OPEN_URI): no hay nada que hacer acá.
      break;
  }
}
