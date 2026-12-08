import { migrate } from '../../data/db/migrations';
import { openTestDb } from '../../data/__tests__/nodeSqliteAdapter';
import { addInsulinDose } from '../../data/repositories/insulin';
import { saveBasalReminder } from '../../data/repositories/reminders';
import { afterDoseSaved, afterGlucoseSaved, syncBasalReminders } from './notifications';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));

// Celular de mentira: guarda en memoria lo que se agenda.
const mockScheduled = new Map<string, { content: { data: Record<string, unknown> }; trigger: { date: number; delivery?: string } }>();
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
