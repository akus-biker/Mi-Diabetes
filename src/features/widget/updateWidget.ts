import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { GlucoseWidget, WIDGET_NAME } from './GlucoseWidget';
import { loadWidgetModel } from './widgetData';

/** Redibuja el widget con la última glucemia. Se llama desde la app cada vez que cambian los datos. */
export async function updateGlucoseWidget(db: SQLiteDatabase): Promise<void> {
  if (Platform.OS !== 'android') return;
  const model = await loadWidgetModel(db);
  await requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: () => GlucoseWidget(model) });
}
