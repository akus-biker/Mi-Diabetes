import { migrate } from '../../data/db/migrations';
import { openTestDb } from '../../data/__tests__/nodeSqliteAdapter';
import { addInsulinDose } from '../../data/repositories/insulin';
import { saveBasalReminder, saveGreetingSettings, savePreMealReminder } from '../../data/repositories/reminders';
import { addGlucoseReading } from '../../data/repositories/glucose';
import {
  afterDoseSaved, afterGlucoseSaved, afterMealSaved, afterRecordChanged, setMascotForNotifications, syncBasalReminders,
  syncScheduledReminders,
} from './notifications';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));

// Celular de mentira: guarda en memoria lo que se agenda.
const mockScheduled = new Map<string, {
  content: { title: string; sound: string; data: Record<string, unknown> };
  trigger: { date: number; delivery?: string; channelId?: string };
}>();
let mockGranted = true;
jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval' },
  AndroidImportance: { HIGH: 4 },
  AndroidNotificationVisibility: { PUBLIC: 1 },
  getPermissionsAsync: async () => ({ granted: mockGranted, canAskAgain: true }),
  scheduleNotificationAsync: jest.fn(async (req: { identifier: string; content: never; trigger: never }) => {
    mockScheduled.set(req.identifier, { content: req.content, trigger: req.trigger });
    return req.identifier;
  }),
  cancelScheduledNotificationAsync: async (id: string) => {
    mockScheduled.delete(id);
  },
  getAllScheduledNotificationsAsync: async () =>
    [...mockScheduled.entries()].map(([identifier, v]) => ({ identifier, content: v.content, trigger: v.trigger })),
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));

const MIN = 60_000;

async function setup() {
  mockScheduled.clear();
  mockGranted = true;
  const db = openTestDb();
  await migrate(db);
  // El saludo diario de la mascota se prueba aparte (acá solo molestaría en las cuentas).
  await saveGreetingSettings(db, { enabled: false, timeOfDayMin: 510 });
  return db;
}

const kinds = () => [...mockScheduled.values()].map((v) => v.content.data.kind).sort();

describe('servicio de notificaciones', () => {
  it('un bolo agenda el control a las 2 h; un segundo bolo lo reemplaza', async () => {
    const db = await setup();
    const t = Date.now();
    await afterDoseSaved(db, { id: 'd1', ts: t, kind: 'rapid' });
    expect([...mockScheduled.keys()]).toEqual(['post_bolus:d1']);
    expect(mockScheduled.get('post_bolus:d1')!.trigger.date).toBe(t + 120 * MIN);
    await afterDoseSaved(db, { id: 'd2', ts: t + MIN, kind: 'rapid' });
    expect([...mockScheduled.keys()]).toEqual(['post_bolus:d2']);
  });

  it('una hipo agenda el control a los 15 min como alarma (suena a horario)', async () => {
    const db = await setup();
    await afterGlucoseSaved(db, { id: 'g1', ts: Date.now(), valueMgdl: 55 }, 70);
    const n = mockScheduled.get('hypo_recheck:g1')!;
    expect(n.trigger.delivery).toBe('alarmClock');
    // Volvió a medir y está bien: se cancela el aviso.
    await afterGlucoseSaved(db, { id: 'g2', ts: Date.now(), valueMgdl: 95 }, 70);
    expect(mockScheduled.size).toBe(0);
  });

  it('agenda los avisos de basal y, al registrar la basal, saltea el de hoy', async () => {
    const db = await setup();
    const in2h = new Date(Date.now() + 2 * 60 * MIN);
    await saveBasalReminder(db, {
      enabled: true, timeOfDayMin: in2h.getHours() * 60 + in2h.getMinutes(), daysMask: 127, nagAfterMin: null,
    });
    await syncBasalReminders(db);
    const firstBefore = Math.min(...[...mockScheduled.values()].map((v) => v.trigger.date));
    expect(kinds().every((k) => k === 'basal')).toBe(true);
    expect(mockScheduled.size).toBe(15);

    const id = await addInsulinDose(db, { ts: Date.now(), kind: 'basal', units: 20 });
    await afterDoseSaved(db, { id, ts: Date.now(), kind: 'basal' });
    const firstAfter = Math.min(...[...mockScheduled.values()].map((v) => v.trigger.date));
    expect(firstAfter - firstBefore).toBe(24 * 60 * MIN);
  });

  it('sin permiso no agenda la basal (y no rompe)', async () => {
    const db = await setup();
    mockGranted = false;
    await saveBasalReminder(db, { enabled: true, timeOfDayMin: 0, daysMask: 127, nagAfterMin: null });
    await syncBasalReminders(db);
    expect(mockScheduled.size).toBe(0);
  });

  it('si el celular falla al agendar, no tira error (el registro ya quedó guardado)', async () => {
    const db = await setup();
    const Notifications = jest.requireMock('expo-notifications');
    Notifications.scheduleNotificationAsync.mockImplementationOnce(async () => { throw new Error('boom'); });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(afterDoseSaved(db, { id: 'd', ts: Date.now(), kind: 'rapid' })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('avisos nuevos: antes de comer y horas sin medir', () => {
  it('agenda "antes de comer" y lo saltea hoy si ya registraste la comida', async () => {
    const db = await setup();
    const in2h = new Date(Date.now() + 2 * 60 * MIN);
    await savePreMealReminder(db, { enabled: true, timeOfDayMin: in2h.getHours() * 60 + in2h.getMinutes(), daysMask: 127 });
    await syncScheduledReminders(db);
    expect(kinds().every((k) => k === 'pre_meal')).toBe(true);
    const before = mockScheduled.size;
    await db.runAsync(
      `INSERT INTO meals (id, ts, tz_offset_min, meal_type, total_carbs_g, created_at, updated_at) VALUES ('m', ?, 0, 'almuerzo', 50, 0, 0)`,
      Date.now(),
    );
    await afterMealSaved(db);
    expect(mockScheduled.size).toBe(before - 1);
  });

  it('cargar una glucemia agenda el aviso de horas sin medir (6 h por defecto, nunca de noche)', async () => {
    const db = await setup();
    const id = await addGlucoseReading(db, { ts: Date.now(), valueMgdl: 110, context: 'other' });
    await afterGlucoseSaved(db, { id, ts: Date.now(), valueMgdl: 110 }, 70);
    const n = mockScheduled.get('no_glucose')!;
    expect(n).toBeDefined();
    const h = new Date(n.trigger.date).getHours();
    expect(h >= 7 && h < 23).toBe(true);
    expect(n.trigger.date - Date.now()).toBeGreaterThanOrEqual(6 * 60 * MIN - 1000);
  });

  it('borrar una dosis rápida cancela su control post-bolo', async () => {
    const db = await setup();
    await afterDoseSaved(db, { id: 'd1', ts: Date.now(), kind: 'rapid' });
    expect(mockScheduled.has('post_bolus:d1')).toBe(true);
    await afterRecordChanged(db, { kind: 'dose', id: 'd1', deleted: true });
    expect(mockScheduled.has('post_bolus:d1')).toBe(false);
  });
});

describe('mascota en los recordatorios', () => {
  afterEach(() => setMascotForNotifications({ enabled: true, kind: 'gota', sound: true }));

  it('firma el título, usa su sonido y la alerta de hipo tiene su canal insistente', async () => {
    const db = await setup();
    setMascotForNotifications({ enabled: true, kind: 'medi', sound: true });
    await afterGlucoseSaved(db, { id: 'g1', ts: Date.now(), valueMgdl: 55 }, 70);
    const n = mockScheduled.get('hypo_recheck:g1')!;
    expect(n.content.title).toBe('⚠️ Medi: volvé a medir');
    expect(n.trigger.channelId).toBe('mascota_alerta');
    expect(n.content.sound).toBe('mascota_alerta.wav');
    expect(n.trigger.delivery).toBe('alarmClock');
  });

  it('con "sonido del celular" o la mascota apagada usa el canal de siempre', async () => {
    const db = await setup();
    setMascotForNotifications({ enabled: true, kind: 'gota', sound: false });
    await afterDoseSaved(db, { id: 'd1', ts: Date.now(), kind: 'rapid' });
    expect(mockScheduled.get('post_bolus:d1')!.trigger.channelId).toBe('recordatorios');
    expect(mockScheduled.get('post_bolus:d1')!.content.title).toBe('Gota: ¿medimos cómo vas?');
    setMascotForNotifications({ enabled: false, kind: 'gota', sound: true });
    await afterDoseSaved(db, { id: 'd2', ts: Date.now(), kind: 'rapid' });
    expect(mockScheduled.get('post_bolus:d2')!.content.title).toBe('🩸 Control después del bolo');
  });

  it('agenda el saludo diario solo con la mascota activada', async () => {
    const db = await setup();
    await saveGreetingSettings(db, { enabled: true, timeOfDayMin: 510 });
    setMascotForNotifications({ enabled: true, kind: 'pluma', sound: true });
    await syncScheduledReminders(db);
    const greetings = [...mockScheduled.values()].filter((v) => v.content.data.kind === 'greeting');
    expect(greetings.length).toBeGreaterThanOrEqual(14);
    expect(greetings[0].content.title).toBe('Pluma te saluda');
    setMascotForNotifications({ enabled: false, kind: 'pluma', sound: true });
    await syncScheduledReminders(db);
    expect([...mockScheduled.values()].some((v) => v.content.data.kind === 'greeting')).toBe(false);
  });
});
