import { calculateBolus, computeGlucoseStats, summarizeInsulin } from '../../domain';
import { exportBackup, importBackup, validateBackup } from '../backup/backupData';
import { migrate } from '../db/migrations';
import { addGlucoseReading, listGlucoseSince } from '../repositories/glucose';
import { addInsulinDose, listDosesSince } from '../repositories/insulin';
import { registerMealWithBolus } from '../repositories/meals';
import { getActiveProfile, saveProfile } from '../repositories/profile';
import { getFollowUpSettings, listBasalReminders, saveBasalReminder, saveFollowUpSettings } from '../repositories/reminders';
import { loadReportData } from '../repositories/reports';
import { getSettings } from '../repositories/settings';
import { needsPassword, parseBackup, serializeBackup, WrongPasswordError } from '../../services/backup/backupFile';
import { openTestDb } from './nodeSqliteAdapter';

jest.mock('expo-crypto', () => {
  const c = require('crypto');
  class MockKey {
    raw: Buffer;
    constructor(raw: Buffer) { this.raw = raw; }
    static async import(b: Uint8Array) { return new MockKey(Buffer.from(b)); }
  }
  class MockSealed {
    buf: Buffer;
    constructor(buf: Buffer) { this.buf = buf; }
    static fromCombined(b: Uint8Array) { return new MockSealed(Buffer.from(b)); }
    async combined() { return new Uint8Array(this.buf); }
  }
  return {
    randomUUID: () => c.randomUUID(),
    getRandomBytes: (n: number) => new Uint8Array(c.randomBytes(n)),
    AESEncryptionKey: MockKey,
    AESSealedData: MockSealed,
    aesEncryptAsync: async (plain: Uint8Array, key: MockKey) => {
      const iv = c.randomBytes(12);
      const ci = c.createCipheriv('aes-256-gcm', key.raw, iv);
      const ct = Buffer.concat([ci.update(Buffer.from(plain)), ci.final()]);
      return new MockSealed(Buffer.concat([iv, ct, ci.getAuthTag()]));
    },
    aesDecryptAsync: async (s: MockSealed, key: MockKey) => {
      const iv = s.buf.subarray(0, 12);
      const tag = s.buf.subarray(s.buf.length - 16);
      const d = c.createDecipheriv('aes-256-gcm', key.raw, iv);
      d.setAuthTag(tag);
      return new Uint8Array(Buffer.concat([d.update(s.buf.subarray(12, s.buf.length - 16)), d.final()]));
    },
  };
});

const H = 3600_000;
const profile = {
  targetMgdl: 110, rangeLowMgdl: 70, rangeHighMgdl: 180, insulinDurationMin: 240,
  iobModel: 'exponential' as const, iobPeakMin: 75, rapidInsulinName: 'Lispro', basalInsulinName: 'Glargina',
  penIncrementU: 0.5, maxBolusU: 12,
  segments: [
    { label: 'desayuno' as const, startMinute: 360, icrGPerU: 10, isfMgdlPerU: 40 },
    { label: 'almuerzo' as const, startMinute: 660, icrGPerU: 12, isfMgdlPerU: 45 },
    { label: 'merienda' as const, startMinute: 960, icrGPerU: 12, isfMgdlPerU: 45 },
    { label: 'cena' as const, startMinute: 1170, icrGPerU: 11, isfMgdlPerU: 45 },
    { label: 'noche' as const, startMinute: 1380, icrGPerU: 15, isfMgdlPerU: 60 },
    { label: 'colacion' as const, startMinute: null, icrGPerU: 15, isfMgdlPerU: 50 },
  ],
};

async function setup() {
  const db = openTestDb();
  await db.execAsync('PRAGMA foreign_keys = ON');
  await migrate(db);
  return db;
}

/** Un celular con datos: tratamiento, glucemias, un bolo con corrección, basal y recordatorios. */
async function phoneWithData() {
  const db = await setup();
  const profileId = await saveProfile(db, profile);
  const now = Date.now();
  await addGlucoseReading(db, { ts: now - 5 * H, valueMgdl: 60, context: 'fasting' });
  await addGlucoseReading(db, { ts: now - 4 * H, valueMgdl: 150, context: 'other', note: 'café ☕ con azúcar' });
  await addInsulinDose(db, { ts: now - 3 * H, kind: 'basal', units: 20, siteZone: 'muslo_izq_sup' });
  const result = calculateBolus({
    carbsG: 60, glucoseMgdl: 200, iobU: 0, icrGPerU: 12, isfMgdlPerU: 45, targetMgdl: 110,
    penIncrementU: 0.5, maxBolusU: 12, hypoThresholdMgdl: 70,
  });
  await registerMealWithBolus(db, {
    ts: now - 2 * H, mealType: 'almuerzo',
    items: [{ foodId: 'ar-pan-frances', name: 'Pan francés', grams: 100, carbsG: 60, fiberG: 2 }],
    totalCarbsG: 60,
    glucose: { valueMgdl: 200, context: 'before_meal' },
    calculation: { profileId, segmentLabel: 'almuerzo', carbsG: 60, glucoseMgdl: 200, icrUsed: 12, isfUsed: 45, targetUsed: 110, result },
    unitsApplied: result.totalRoundedU, maxBolusU: 12, rapidInsulinName: 'Lispro',
  });
  await saveBasalReminder(db, { enabled: true, timeOfDayMin: 22 * 60, daysMask: 127, nagAfterMin: 30 });
  await saveFollowUpSettings(db, { postBolusEnabled: false, postBolusMin: 90, hypoEnabled: true, hypoMin: 20 });
  await db.runAsync('UPDATE app_settings SET hypo_threshold = 65, disclaimer_accepted_at = ? WHERE id = 1', now);
  return { db, result };
}

describe('reportes: datos desde la base', () => {
  it('trae glucemias, dosis con su parte de corrección y comidas del período', async () => {
    const { db, result } = await phoneWithData();
    const data = await loadReportData(db, Date.now() - 24 * H, Date.now() + 1);
    expect(data.readings.map((r) => r.valueMgdl)).toEqual([60, 150, 200]);
    expect(data.meals).toHaveLength(1);
    const s = computeGlucoseStats(data.readings, { hypo: 70, hyper: 250, low: 70, high: 180 })!;
    expect(s.hypoCount).toBe(1);
    const ins = summarizeInsulin(data.doses);
    expect(ins.basalTotalU).toBe(20);
    expect(ins.correctionCount).toBe(1);
    expect(ins.correctionU).toBe(result.correctionAppliedU);
    // Fuera del período no trae nada
    expect((await loadReportData(db, 0, Date.now() - 24 * H)).readings).toEqual([]);
  });

  it('no cuenta registros borrados', async () => {
    const { db } = await phoneWithData();
    await db.runAsync('UPDATE glucose_readings SET deleted_at = ? WHERE value_mgdl = 60', Date.now());
    const data = await loadReportData(db, 0, Date.now() + 1);
    expect(data.readings.map((r) => r.valueMgdl)).toEqual([150, 200]);
  });
});

describe('backup', () => {
  it('restaurar en un celular nuevo deja todo igual (tratamiento, ajustes, registros y recordatorios)', async () => {
    const { db: oldPhone } = await phoneWithData();
    const text = await serializeBackup(await exportBackup(oldPhone));

    // Celular nuevo: ya aceptó el aviso y cargó un tratamiento distinto antes de restaurar.
    const newPhone = await setup();
    await saveProfile(newPhone, { ...profile, maxBolusU: 8 });
    const summary = await importBackup(newPhone, await parseBackup(text));
    expect(summary.totalChanged).toBeGreaterThan(0);

    expect((await getActiveProfile(newPhone))?.maxBolusU).toBe(12);
    const active = await newPhone.getAllAsync('SELECT id FROM therapy_profiles WHERE is_active = 1');
    expect(active).toHaveLength(1);
    expect((await getSettings(newPhone)).hypoThreshold).toBe(65);
    expect((await listGlucoseSince(newPhone, 0)).map((g) => g.valueMgdl).sort()).toEqual([150, 200, 60]);
    expect((await listGlucoseSince(newPhone, 0)).find((g) => g.valueMgdl === 150)?.note).toBe('café ☕ con azúcar');
    expect(await listDosesSince(newPhone, 0)).toHaveLength(2);
    const calcs = await newPhone.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM bolus_calculations');
    expect(calcs?.n).toBe(1);
    expect(await listBasalReminders(newPhone)).toHaveLength(1);
    expect(await getFollowUpSettings(newPhone)).toEqual({ postBolusEnabled: false, postBolusMin: 90, hypoEnabled: true, hypoMin: 20 });
    const reminders = await newPhone.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM reminders');
    expect(reminders?.n).toBe(3); // sin duplicar los avisos post-bolo y post-hipo
  });

  it('restaurar dos veces no duplica nada', async () => {
    const { db } = await phoneWithData();
    const payload = await exportBackup(db);
    const count = async () => (await db.getFirstAsync<{ n: number }>(
      'SELECT (SELECT COUNT(*) FROM glucose_readings) + (SELECT COUNT(*) FROM meals) + (SELECT COUNT(*) FROM meal_items) + (SELECT COUNT(*) FROM foods) AS n',
    ))!.n;
    const before = await count();
    await importBackup(db, payload);
    await importBackup(db, payload);
    expect(await count()).toBe(before);
  });

  it('suma lo nuevo y conserva lo que cargaste después del backup', async () => {
    const { db } = await phoneWithData();
    const payload = await exportBackup(db);
    await addGlucoseReading(db, { ts: Date.now() - H, valueMgdl: 111, context: 'other' });
    // Un registro editado después del backup no vuelve a la versión vieja
    await db.runAsync("UPDATE glucose_readings SET value_mgdl = 155, updated_at = ? WHERE value_mgdl = 150", Date.now() + 1000);
    await importBackup(db, payload);
    const vals = (await listGlucoseSince(db, 0)).map((g) => g.valueMgdl).sort();
    expect(vals).toEqual([111, 155, 200, 60]);
  });

  it('con contraseña: se lee solo con la contraseña correcta', async () => {
    const { db } = await phoneWithData();
    const text = await serializeBackup(await exportBackup(db), 'clave-segura');
    expect(needsPassword(text)).toBe(true);
    expect(text).not.toContain('Lispro');
    expect(text).not.toContain('café');
    await expect(parseBackup(text, 'otra-clave')).rejects.toBeInstanceOf(WrongPasswordError);
    await expect(parseBackup(text)).rejects.toBeInstanceOf(WrongPasswordError);
    const payload = await parseBackup(text, 'clave-segura');
    expect(payload.tables.glucose_readings).toHaveLength(3);
  });

  it('rechaza contraseñas cortas, archivos que no son backup y backups de una versión más nueva', async () => {
    const { db } = await phoneWithData();
    const payload = await exportBackup(db);
    await expect(serializeBackup(payload, '123')).rejects.toThrow(/al menos 6/);
    await expect(parseBackup('{"hola": 1}')).rejects.toThrow(/no es un backup/);
    await expect(parseBackup('no es json')).rejects.toThrow(/no es un backup/);
    expect(() => validateBackup({ ...payload, schemaVersion: 999 })).toThrow(/versión más nueva/);
  });

  it('un backup con datos rotos no cambia nada (todo o nada)', async () => {
    const { db } = await phoneWithData();
    const payload = await exportBackup(db);
    const fresh = await setup();
    payload.tables.meal_items = [...payload.tables.meal_items, { id: 'x', meal_id: 'no-existe', name_snapshot: 'x', carbs_g: 1, fiber_g: 0 }];
    await expect(importBackup(fresh, payload)).rejects.toThrow();
    const n = await fresh.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM glucose_readings');
    expect(n?.n).toBe(0);
  });
});
