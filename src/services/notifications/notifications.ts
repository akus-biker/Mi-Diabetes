import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';
import {
  planAfterGlucose, planAfterRapidDose, planBasalReminders,
  type FollowUpPlan, type PendingNotification, type PlannedKind, type PlannedNotification,
} from '../../domain';
import { listBasalTimesSince } from '../../data/repositories/insulin';
import { getFollowUpSettings, listBasalReminders } from '../../data/repositories/reminders';

/**
 * Notificaciones locales (sin internet ni servidor).
 * La lógica de CUÁNDO avisar está en src/domain/reminders (con tests);
 * acá solo se agenda/cancela en el celular. Si algo de esto falla, nunca
 * impide guardar un registro: se avisa por consola y listo.
 */

export const CHANNEL_ID = 'recordatorios';
const KINDS: PlannedKind[] = ['basal', 'post_bolus', 'hypo_recheck'];

let configured = false;

/** Se llama una vez al abrir la app. */
export async function configureNotifications() {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Recordatorios',
      description: 'Basal, control después del bolo y control después de una hipo',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 300, 200, 300],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }
}

export type PermissionState = 'granted' | 'denied' | 'undetermined';

export async function getPermission(): Promise<PermissionState> {
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestPermission(): Promise<PermissionState> {
  const current = await getPermission();
  if (current !== 'undetermined') return current;
  const p = await Notifications.requestPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

/** Android 12+: permiso de "alarmas exactas", para que los avisos suenen a horario. */
export async function getExactAlarmGranted(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    return (await Notifications.getExactAlarmPermissionsAsync()).granted;
  } catch {
    return true;
  }
}

export async function openExactAlarmSettings(): Promise<boolean> {
  try {
    return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

async function listPending(): Promise<PendingNotification[]> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  const out: PendingNotification[] = [];
  for (const n of all) {
    const data = n.content.data as { kind?: string; fireAt?: number } | undefined;
    if (data && KINDS.includes(data.kind as PlannedKind) && typeof data.fireAt === 'number') {
      out.push({ id: n.identifier, kind: data.kind as PlannedKind, fireAt: data.fireAt });
    }
  }
  return out;
}

async function schedule(n: PlannedNotification) {
  await Notifications.scheduleNotificationAsync({
    identifier: n.id,
    content: {
      title: n.title,
      body: n.body,
      sound: 'default',
      data: { url: n.url, kind: n.kind, fireAt: n.fireAt },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: n.fireAt,
      channelId: CHANNEL_ID,
      // El control de una hipo tiene que sonar sí o sí a horario, aunque el celular ahorre batería.
      delivery: n.kind === 'hypo_recheck' ? 'alarmClock' : 'bestEffort',
    },
  });
}

async function apply(plan: FollowUpPlan) {
  for (const id of plan.cancel) await Notifications.cancelScheduledNotificationAsync(id);
  for (const n of plan.schedule) await schedule(n);
}

async function safely(what: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    console.warn(`[notificaciones] ${what}:`, e);
  }
}

/**
 * Re-agenda todos los avisos de basal de las próximas 2 semanas.
 * Se llama al abrir la app, al cambiar los recordatorios y al registrar una basal.
 */
export function syncBasalReminders(db: SQLiteDatabase, nowMs = Date.now()) {
  return safely('basal', async () => {
    const [reminders, taken, pending] = await Promise.all([
      listBasalReminders(db),
      listBasalTimesSince(db, nowMs - 24 * 3600_000),
      listPending(),
    ]);
    for (const p of pending.filter((x) => x.kind === 'basal')) {
      await Notifications.cancelScheduledNotificationAsync(p.id);
    }
    if (reminders.some((r) => r.enabled) && (await getPermission()) !== 'granted') return;
    for (const n of planBasalReminders(reminders, taken, nowMs)) await schedule(n);
  });
}

/** Después de registrar insulina (de la calculadora o a mano). */
export function afterDoseSaved(
  db: SQLiteDatabase,
  dose: { id: string; ts: number; kind: 'rapid' | 'basal' },
) {
  if (dose.kind === 'basal') return syncBasalReminders(db);
  return safely('post-bolo', async () => {
    const [settings, pending] = await Promise.all([getFollowUpSettings(db), listPending()]);
    await apply(planAfterRapidDose(dose, settings, pending, Date.now()));
  });
}

/** Después de registrar una glucemia (en cualquier pantalla). */
export function afterGlucoseSaved(
  db: SQLiteDatabase,
  reading: { id: string; ts: number; valueMgdl: number },
  hypoThresholdMgdl: number,
) {
  return safely('glucemia', async () => {
    const [settings, pending] = await Promise.all([getFollowUpSettings(db), listPending()]);
    await apply(planAfterGlucose(reading, hypoThresholdMgdl, settings, pending, Date.now()));
  });
}

/** Para probar desde Ajustes que las notificaciones llegan. */
export async function sendTestNotification() {
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Mi Diabetes', body: 'Así te van a llegar los recordatorios. ✅', sound: 'default' },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 5,
      channelId: CHANNEL_ID,
    },
  });
}
