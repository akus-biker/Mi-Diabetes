import { calculateBolus, suggestSite } from '../../domain';
import { migrate, SCHEMA_VERSION } from '../db/migrations';
import { addInsulinDose, listBasalTimesSince, listDosesSince, listSiteHistory } from '../repositories/insulin';
import { listRecentHistory, registerMealWithBolus } from '../repositories/meals';
import { saveProfile } from '../repositories/profile';
import {
  deleteBasalReminder, getFollowUpSettings, listBasalReminders, saveBasalReminder, saveFollowUpSettings,
} from '../repositories/reminders';
import { getSettings, saveZoneAreas } from '../repositories/settings';
import { openTestDb } from './nodeSqliteAdapter';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));

const H = 3600_000;

async function setup() {
  const db = openTestDb();
  await migrate(db);
  return db;
}

describe('paso 3: migración', () => {
  it('crea la tabla de recordatorios con los controles post-bolo (2 h) y post-hipo (15 min) activados', async () => {
    const db = await setup();
    expect(await getFollowUpSettings(db)).toEqual({ postBolusEnabled: true, postBolusMin: 120, hypoEnabled: true, hypoMin: 15 });
    expect(await listBasalReminders(db)).toEqual([]);
    const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    expect(v?.user_version).toBe(SCHEMA_VERSION);
  });

  it('una base del paso 2 (v1) con datos se actualiza sin perder nada', async () => {
    // Simula una base del paso 2: migra todo y deshace lo que agrega la v2.
    const db = await setup();
    await db.execAsync('DROP TABLE reminders');
    await db.execAsync('DROP INDEX idx_doses_site');
    await db.execAsync('ALTER TABLE app_settings DROP COLUMN rapid_zones');
    await db.execAsync('ALTER TABLE app_settings DROP COLUMN basal_zones');
    await db.execAsync('PRAGMA user_version = 1');
    const before = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM foods');
    await addInsulinDose(db, { ts: Date.now() - H, kind: 'basal', units: 20 });
    await migrate(db);
    const after = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM foods');
    expect(after?.n).toBe(before?.n);
    expect(await listDosesSince(db, 0)).toHaveLength(1);
    expect(await getFollowUpSettings(db)).toMatchObject({ postBolusMin: 120, hypoMin: 15 });
    expect((await getSettings(db)).zoneAreas.basal).toEqual(['abdomen', 'muslo', 'brazo', 'gluteo']);
  });
});

describe('paso 3: registro de insulina a mano', () => {
  it('guarda una basal con su zona y aparece en el historial', async () => {
    const db = await setup();
    await addInsulinDose(db, { ts: Date.now(), kind: 'basal', units: 22, siteZone: 'muslo_izq_sup', insulinName: 'Glargina' });
    const [d] = await listDosesSince(db, Date.now() - H);
    expect(d).toMatchObject({ kind: 'basal', units: 22, purpose: 'basal', siteZone: 'muslo_izq_sup', insulinName: 'Glargina' });
    const hist = await listRecentHistory(db);
    expect(hist[0].detail).toBe('basal|muslo_izq_sup');
  });

  it('la basal NO suma insulina activa (la IOB solo cuenta rápida)', async () => {
    const db = await setup();
    await addInsulinDose(db, { ts: Date.now(), kind: 'basal', units: 22 });
    const { calculateIob } = jest.requireActual('../../domain');
    const doses = await listDosesSince(db, Date.now() - 4 * H);
    expect(calculateIob(doses, Date.now(), { model: 'linear', durationMin: 240, peakMin: 75 })).toBe(0);
  });

  it('una rápida suelta sí suma insulina activa y por defecto es corrección', async () => {
    const db = await setup();
    await addInsulinDose(db, { ts: Date.now(), kind: 'rapid', units: 2 });
    const [d] = await listDosesSince(db, Date.now() - H);
    expect(d.purpose).toBe('correction');
  });

  it('rechaza dosis imposibles, horas futuras y zonas inventadas', async () => {
    const db = await setup();
    await expect(addInsulinDose(db, { ts: Date.now(), kind: 'rapid', units: 0 })).rejects.toThrow();
    await expect(addInsulinDose(db, { ts: Date.now(), kind: 'rapid', units: 150 })).rejects.toThrow();
    await expect(addInsulinDose(db, { ts: Date.now() + 2 * H, kind: 'basal', units: 20 })).rejects.toThrow(/futura/);
    await expect(addInsulinDose(db, { ts: Date.now(), kind: 'basal', units: 20, siteZone: 'nariz' })).rejects.toThrow(/Zona/);
    expect(await listDosesSince(db, 0)).toHaveLength(0);
  });

  it('la rotación usa el historial real: después de usar una zona, sugiere otra', async () => {
    const db = await setup();
    const now = Date.now();
    await addInsulinDose(db, { ts: now - 2 * H, kind: 'rapid', units: 3, siteZone: 'abdomen_izq_sup' });
    await addInsulinDose(db, { ts: now - H, kind: 'basal', units: 20, siteZone: 'abdomen_der_sup' });
    const hist = await listSiteHistory(db);
    expect(hist).toHaveLength(2);
    expect(suggestSite(hist, ['abdomen'])).toBe('abdomen_izq_inf');
  });

  it('el historial de zonas ignora dosis borradas y viejas', async () => {
    const db = await setup();
    const id = await addInsulinDose(db, { ts: Date.now(), kind: 'rapid', units: 3, siteZone: 'brazo_izq_sup' });
    await db.runAsync('UPDATE insulin_doses SET deleted_at = ? WHERE id = ?', Date.now(), id);
    await addInsulinDose(db, { ts: Date.now() - 40 * 24 * H, kind: 'rapid', units: 3, siteZone: 'brazo_der_sup' });
    expect(await listSiteHistory(db)).toEqual([]);
  });

  it('lista los horarios de basal recientes', async () => {
    const db = await setup();
    const t = Date.now() - 3 * H;
    await addInsulinDose(db, { ts: t, kind: 'basal', units: 20 });
    await addInsulinDose(db, { ts: t, kind: 'rapid', units: 2 });
    expect(await listBasalTimesSince(db, Date.now() - 24 * H)).toEqual([t]);
  });

  it('el bolo de "Voy a comer" guarda la zona', async () => {
    const db = await setup();
    const profileId = await saveProfile(db, {
      targetMgdl: 110, rangeLowMgdl: 70, rangeHighMgdl: 180, insulinDurationMin: 240, iobModel: 'linear', iobPeakMin: 75,
      rapidInsulinName: 'Lispro', basalInsulinName: 'Glargina', penIncrementU: 0.5, maxBolusU: 12,
      segments: [
        { label: 'desayuno', startMinute: 360, icrGPerU: 10, isfMgdlPerU: 40 },
        { label: 'colacion', startMinute: null, icrGPerU: 15, isfMgdlPerU: 50 },
      ],
    });
    const result = calculateBolus({
      carbsG: 30, glucoseMgdl: null, iobU: 0, icrGPerU: 10, isfMgdlPerU: 40, targetMgdl: 110,
      penIncrementU: 0.5, maxBolusU: 12, hypoThresholdMgdl: 70,
    });
    const base = {
      ts: Date.now(), mealType: 'desayuno' as const, items: [], totalCarbsG: 30, glucose: null,
      calculation: { profileId, segmentLabel: 'desayuno' as const, carbsG: 30, glucoseMgdl: null, icrUsed: 10, isfUsed: 40, targetUsed: 110, result },
      unitsApplied: 3, maxBolusU: 12, rapidInsulinName: 'Lispro',
    };
    await expect(registerMealWithBolus(db, { ...base, siteZone: 'pie' })).rejects.toThrow(/Zona/);
    await registerMealWithBolus(db, { ...base, siteZone: 'abdomen_der_inf' });
    const [d] = await listDosesSince(db, Date.now() - H);
    expect(d.siteZone).toBe('abdomen_der_inf');
  });
});

describe('paso 3: zonas preferidas', () => {
  it('se guardan por tipo de insulina', async () => {
    const db = await setup();
    await saveZoneAreas(db, { rapid: ['abdomen', 'brazo'], basal: ['muslo', 'gluteo'] });
    const s = await getSettings(db);
    expect(s.zoneAreas).toEqual({ rapid: ['abdomen', 'brazo'], basal: ['muslo', 'gluteo'] });
  });

  it('no deja una insulina sin zonas', async () => {
    const db = await setup();
    await expect(saveZoneAreas(db, { rapid: [], basal: ['muslo'] })).rejects.toThrow();
  });
});

describe('paso 3: recordatorios', () => {
  it('crea, edita y borra recordatorios de basal', async () => {
    const db = await setup();
    const id = await saveBasalReminder(db, { enabled: true, timeOfDayMin: 1260, daysMask: 127, nagAfterMin: 30 });
    await saveBasalReminder(db, { enabled: true, timeOfDayMin: 540, daysMask: 127, nagAfterMin: null });
    let list = await listBasalReminders(db);
    expect(list.map((r) => r.timeOfDayMin)).toEqual([540, 1260]);
    await saveBasalReminder(db, { id, enabled: false, timeOfDayMin: 1290, daysMask: 0b0111110, nagAfterMin: 60 });
    list = await listBasalReminders(db);
    expect(list.find((r) => r.id === id)).toEqual({ id, enabled: false, timeOfDayMin: 1290, daysMask: 0b0111110, nagAfterMin: 60 });
    await deleteBasalReminder(db, id);
    expect(await listBasalReminders(db)).toHaveLength(1);
  });

  it('rechaza recordatorios sin días', async () => {
    const db = await setup();
    await expect(saveBasalReminder(db, { enabled: true, timeOfDayMin: 1260, daysMask: 0, nagAfterMin: null })).rejects.toThrow();
  });

  it('guarda los controles post-bolo y post-hipo', async () => {
    const db = await setup();
    await saveFollowUpSettings(db, { postBolusEnabled: false, postBolusMin: 180, hypoEnabled: true, hypoMin: 20 });
    expect(await getFollowUpSettings(db)).toEqual({ postBolusEnabled: false, postBolusMin: 180, hypoEnabled: true, hypoMin: 20 });
    await expect(saveFollowUpSettings(db, { postBolusEnabled: true, postBolusMin: 10, hypoEnabled: true, hypoMin: 15 })).rejects.toThrow();
  });
});
