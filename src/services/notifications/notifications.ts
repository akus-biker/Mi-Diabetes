import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';
import {
  MASCOT_NAMES, mascotTitle, planAfterGlucose, planAfterRapidDose, planBasalReminders, planGreetings, planNoGlucoseAlert,
  planPreMealReminders, selectSegment,
  type FollowUpPlan, type PendingNotification, type PlannedKind, type PlannedNotification, type SegmentLabel,
} from '../../domain';
import { getLatestGlucose, listGlucoseSince } from '../../data/repositories/glucose';
import { getSettings, type MascotSettings } from '../../data/repositories/settings';
import { listBasalTimesSince } from '../../data/repositories/insulin';
import { listMealTimesSince } from '../../data/repositories/meals';
import { getActiveProfile } from '../../data/repositories/profile';
import {
  getFollowUpSettings, getGreetingSettings, getNoGlucoseSettings, listBasalReminders, listPreMealReminders,
} from '../../data/repositories/reminders';

/**
 * Notificaciones locales (sin internet ni servidor).
 * La lógica de CUÁNDO avisar está en src/domain/reminders (con tests);
 * acá solo se agenda/cancela en el celular. Si algo de esto falla, nunca
 * impide guardar un registro: se avisa por consola y listo.
 */

export const CHANNEL_ID = 'recordatorios';
/** Canales con el sonido de la mascota (Android no deja cambiar el sonido de un canal ya creado). */
export const MASCOT_CHANNEL_ID = 'mascota';
export const MASCOT_ALERT_CHANNEL_ID = 'mascota_alerta';
const KINDS: PlannedKind[] = ['basal', 'post_bolus', 'hypo_recheck', 'pre_meal', 'no_glucose', 'greeting'];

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
      description: 'Basal, antes de comer, controles de glucemia y aviso de horas sin medir',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 300, 200, 300],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
    await Notifications.setNotificationChannelAsync(MASCOT_CHANNEL_ID, {
      name: 'Recordatorios de la mascota',
      description: 'Los mismos recordatorios, con el sonido de la mascota',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'mascota.wav',
      vibrationPattern: [0, 120, 80, 120, 80, 200],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
    await Notifications.setNotificationChannelAsync(MASCOT_ALERT_CHANNEL_ID, {
      name: 'Alertas de la mascota',
      description: 'Volver a medir después de una hipo, con un sonido más insistente',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'mascota_alerta.wav',
      vibrationPattern: [0, 400, 200, 400, 200, 400],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }
}

/** Ajustes de la mascota, guardados en memoria para no leer la base en cada aviso. */
let mascot: MascotSettings | null = null;
export function setMascotForNotifications(m: MascotSettings) {
  mascot = m;
}
async function currentMascot(db?: SQLiteDatabase): Promise<MascotSettings | null> {
  if (!mascot && db) {
    try {
      mascot = (await getSettings(db)).mascot;
    } catch {
      return null;
    }
  }
  return mascot;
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

function channelFor(kind: PlannedKind | null, m: MascotSettings | null) {
  if (!m?.enabled || !m.sound) return { channelId: CHANNEL_ID, sound: 'default' };
  return kind === 'hypo_recheck'
    ? { channelId: MASCOT_ALERT_CHANNEL_ID, sound: 'mascota_alerta.wav' }
    : { channelId: MASCOT_CHANNEL_ID, sound: 'mascota.wav' };
}

async function schedule(n: PlannedNotification) {
  const m = mascot;
  const { channelId, sound } = channelFor(n.kind, m);
  // La mascota "firma" el título; el texto (lo importante) queda igual.
  const title = m?.enabled ? mascotTitle(n.kind, n.title, MASCOT_NAMES[m.kind]) : n.title;
  await Notifications.scheduleNotificationAsync({
    identifier: n.id,
    content: {
      title,
      body: n.body,
      sound,
      data: { url: n.url, kind: n.kind, fireAt: n.fireAt },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: n.fireAt,
      channelId,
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

const MEAL_NAMES: Partial<Record<SegmentLabel, string>> = {
  desayuno: 'el desayuno', almuerzo: 'el almuerzo', merienda: 'la merienda', cena: 'la cena',
};

/**
 * Re-agenda los avisos que dependen del calendario: basal y "antes de comer" (2 semanas)
 * y el de "hace X horas que no medís". Se llama al abrir la app, al cambiar los
 * recordatorios y cada vez que se guarda, corrige o borra un registro.
 */
export function syncScheduledReminders(db: SQLiteDatabase, nowMs = Date.now()) {
  return safely('recordatorios', async () => {
    const since = nowMs - 24 * 3600_000;
    const [basal, preMeal, noGlucose, basalTaken, meals, last, profile, pending, greeting, recentGlucose, m] = await Promise.all([
      listBasalReminders(db),
      listPreMealReminders(db),
      getNoGlucoseSettings(db),
      listBasalTimesSince(db, since),
      listMealTimesSince(db, since),
      getLatestGlucose(db),
      getActiveProfile(db),
      listPending(),
      getGreetingSettings(db),
      listGlucoseSince(db, since),
      currentMascot(db),
    ]);
    const CALENDAR: PlannedKind[] = ['basal', 'pre_meal', 'no_glucose', 'greeting'];
    for (const p of pending.filter((x) => CALENDAR.includes(x.kind))) {
      await Notifications.cancelScheduledNotificationAsync(p.id);
    }
    if ((await getPermission()) !== 'granted') return;
    const mealName = (minute: number) => {
      if (!profile) return null;
      try {
        return MEAL_NAMES[selectSegment(profile.segments, minute).label] ?? null;
      } catch {
        return null;
      }
    };
    const plan = [
      ...planBasalReminders(basal, basalTaken, nowMs),
      ...planPreMealReminders(preMeal, meals, nowMs, mealName),
    ];
    const ng = planNoGlucoseAlert(last?.ts ?? null, noGlucose, nowMs);
    if (ng) plan.push(ng);
    if (m?.enabled) {
      plan.push(...planGreetings(greeting, recentGlucose.map((g) => g.ts), nowMs, MASCOT_NAMES[m.kind]));
    }
    for (const n of plan) await schedule(n);
  });
}

/** Nombre viejo, se mantiene por compatibilidad. */
export const syncBasalReminders = syncScheduledReminders;

/** Después de registrar insulina (de la calculadora o a mano). */
export function afterDoseSaved(
  db: SQLiteDatabase,
  dose: { id: string; ts: number; kind: 'rapid' | 'basal' },
) {
  if (dose.kind === 'basal') return syncScheduledReminders(db);
  return safely('post-bolo', async () => {
    await currentMascot(db);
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
    await currentMascot(db);
    const [settings, pending] = await Promise.all([getFollowUpSettings(db), listPending()]);
    await apply(planAfterGlucose(reading, hypoThresholdMgdl, settings, pending, Date.now()));
    await syncScheduledReminders(db);
  });
}

/** Después de registrar una comida: si ya comiste, no hace falta el aviso "antes de comer". */
export function afterMealSaved(db: SQLiteDatabase) {
  return syncScheduledReminders(db);
}

/**
 * Después de corregir o borrar un registro. Si se borró una dosis rápida,
 * también se cancela su control post-bolo.
 */
export function afterRecordChanged(db: SQLiteDatabase, change: { kind: 'glucose' | 'meal' | 'dose'; id: string; deleted: boolean }) {
  return safely('corrección', async () => {
    if (change.kind === 'dose' && change.deleted) {
      await Notifications.cancelScheduledNotificationAsync(`post_bolus:${change.id}`);
    }
    if (change.kind === 'glucose' && change.deleted) {
      await Notifications.cancelScheduledNotificationAsync(`hypo_recheck:${change.id}`);
    }
    await syncScheduledReminders(db);
  });
}

/** Para probar desde Ajustes que las notificaciones llegan. */
export async function sendTestNotification(kind: PlannedKind | null = null) {
  const m = mascot;
  const { channelId, sound } = channelFor(kind, m);
  const title = m?.enabled ? `${MASCOT_NAMES[m.kind]} te saluda` : 'Mi Diabetes';
  const body = kind === 'hypo_recheck'
    ? 'Así suena el aviso de volver a medir después de una hipo.'
    : 'Así te van a llegar los recordatorios. ✅';
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 5,
      channelId,
    },
  });
}
