import { calculateBolus } from '../../domain';
import { migrate } from '../db/migrations';
import {
  addGlucoseReading, deleteGlucoseReading, getGlucoseReading, getLatestGlucose, updateGlucoseReading,
} from '../repositories/glucose';
import { addInsulinDose, deleteInsulinDose, getInsulinDose, listDosesSince, updateInsulinDose } from '../repositories/insulin';
import { deleteMeal, getMeal, listMealTimesSince, listRecentHistory, registerMealWithBolus, updateMeal } from '../repositories/meals';
import { saveProfile } from '../repositories/profile';
import {
  deletePreMealReminder, getNoGlucoseSettings, listPreMealReminders, saveNoGlucoseSettings, savePreMealReminder,
} from '../repositories/reminders';
import { openTestDb } from './nodeSqliteAdapter';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));

const H = 3600_000;

async function setup() {
  const db = openTestDb();
  await migrate(db);
  return db;
}

async function withMeal(db: Awaited<ReturnType<typeof setup>>) {
  const profileId = await saveProfile(db, {
    targetMgdl: 110, rangeLowMgdl: 70, rangeHighMgdl: 180, insulinDurationMin: 240, iobModel: 'exponential',
    iobPeakMin: 75, rapidInsulinName: 'Lispro', basalInsulinName: '', penIncrementU: 0.5, maxBolusU: 15,
    segments: [{ label: 'almuerzo', startMinute: 0, icrGPerU: 10, isfMgdlPerU: 50 }],
  });
  const result = calculateBolus({
    carbsG: 60, glucoseMgdl: null, icrGPerU: 10, isfMgdlPerU: 50, targetMgdl: 110, iobU: 0, penIncrementU: 0.5, maxBolusU: 15, hypoThresholdMgdl: 70,
  });
  return registerMealWithBolus(db, {
    ts: Date.now() - H, mealType: 'almuerzo',
    items: [{ foodId: null, name: 'Fideos', grams: 200, carbsG: 60, fiberG: 0 }],
    totalCarbsG: 60, glucose: null,
    calculation: { profileId, segmentLabel: 'almuerzo', carbsG: 60, glucoseMgdl: null, icrUsed: 10, isfUsed: 50, targetUsed: 110, result },
    unitsApplied: 6, maxBolusU: 15, rapidInsulinName: 'Lispro',
  });
}

describe('corregir y borrar glucemias', () => {
  it('corrige valor, hora y momento', async () => {
    const db = await setup();
    const id = await addGlucoseReading(db, { ts: Date.now() - H, valueMgdl: 210, context: 'other' });
    const ts = Date.now() - 2 * H;
    await updateGlucoseReading(db, id, { ts, valueMgdl: 120, context: 'fasting', note: 'era 120' });
    expect(await getGlucoseReading(db, id)).toMatchObject({ ts, valueMgdl: 120, context: 'fasting', note: 'era 120' });
  });

  it('no deja poner una hora futura ni un valor imposible', async () => {
    const db = await setup();
    const id = await addGlucoseReading(db, { ts: Date.now(), valueMgdl: 100, context: 'other' });
    await expect(updateGlucoseReading(db, id, { ts: Date.now() + 2 * H, valueMgdl: 100, context: 'other', note: null })).rejects.toThrow();
    await expect(updateGlucoseReading(db, id, { ts: Date.now(), valueMgdl: 5, context: 'other', note: null })).rejects.toThrow();
  });

  it('borrada, desaparece del historial y de "última glucemia"', async () => {
    const db = await setup();
    await addGlucoseReading(db, { ts: Date.now() - 2 * H, valueMgdl: 100, context: 'other' });
    const id = await addGlucoseReading(db, { ts: Date.now() - H, valueMgdl: 300, context: 'other' });
    await deleteGlucoseReading(db, id);
    expect((await getLatestGlucose(db))?.valueMgdl).toBe(100);
    expect(await getGlucoseReading(db, id)).toBeNull();
    expect((await listRecentHistory(db)).map((h) => h.id)).not.toContain(id);
    await expect(updateGlucoseReading(db, id, { ts: Date.now(), valueMgdl: 100, context: 'other', note: null })).rejects.toThrow('ya no existe');
  });
});

describe('corregir y borrar insulina', () => {
  it('corrige unidades, zona y nota; la basal sigue siendo basal', async () => {
    const db = await setup();
    const id = await addInsulinDose(db, { ts: Date.now() - H, kind: 'basal', units: 20 });
    await updateInsulinDose(db, id, { ts: Date.now() - H, units: 22, purpose: 'meal', siteZone: 'muslo_izq_sup', note: 'ok' });
    expect(await getInsulinDose(db, id)).toMatchObject({ units: 22, kind: 'basal', purpose: 'basal', siteZone: 'muslo_izq_sup', fromCalculator: false });
  });

  it('borrada, ya no cuenta para la insulina activa', async () => {
    const db = await setup();
    const id = await addInsulinDose(db, { ts: Date.now() - H, kind: 'rapid', units: 4 });
    await deleteInsulinDose(db, id);
    expect(await listDosesSince(db, 0)).toEqual([]);
  });
});

describe('corregir y borrar comidas', () => {
  it('muestra los ítems y la dosis de la calculadora', async () => {
    const db = await setup();
    const { mealId, doseId } = await withMeal(db);
    const m = await getMeal(db, mealId);
    expect(m).toMatchObject({ totalCarbsG: 60, mealType: 'almuerzo', linkedDose: { id: doseId, units: 6 } });
    expect(m!.items[0].name).toBe('Fideos');
    expect((await getInsulinDose(db, doseId!))!.fromCalculator).toBe(true);
  });

  it('corrige el total de carbos y el tipo de comida', async () => {
    const db = await setup();
    const { mealId } = await withMeal(db);
    await updateMeal(db, mealId, { ts: Date.now() - H, mealType: 'cena', totalCarbsG: 45, note: null });
    expect(await getMeal(db, mealId)).toMatchObject({ totalCarbsG: 45, mealType: 'cena' });
  });

  it('borrar solo la comida deja la insulina; borrar las dos se lleva la dosis', async () => {
    const db = await setup();
    const a = await withMeal(db);
    await deleteMeal(db, a.mealId, false);
    expect(await getMeal(db, a.mealId)).toBeNull();
    expect(await listDosesSince(db, 0)).toHaveLength(1);
    expect(await listMealTimesSince(db, 0)).toEqual([]);

    const b = await withMeal(db);
    await deleteMeal(db, b.mealId, true);
    expect((await listDosesSince(db, 0)).map((d) => d.id)).toEqual([a.doseId]);
  });
});

describe('historial paginado', () => {
  it('"ver más" trae los anteriores', async () => {
    const db = await setup();
    for (let i = 1; i <= 5; i++) await addGlucoseReading(db, { ts: Date.now() - i * H, valueMgdl: 100 + i, context: 'other' });
    const first = await listRecentHistory(db, 3);
    const next = await listRecentHistory(db, 3, first[2].ts);
    expect([...first, ...next].map((h) => h.value)).toEqual([101, 102, 103, 104, 105]);
  });
});

describe('recordatorios nuevos', () => {
  it('antes de comer: crear, editar y borrar', async () => {
    const db = await setup();
    const id = await savePreMealReminder(db, { enabled: true, timeOfDayMin: 780, daysMask: 127 });
    await savePreMealReminder(db, { id, enabled: false, timeOfDayMin: 800, daysMask: 62 });
    expect(await listPreMealReminders(db)).toEqual([{ id, enabled: false, timeOfDayMin: 800, daysMask: 62 }]);
    await deletePreMealReminder(db, id);
    expect(await listPreMealReminders(db)).toEqual([]);
  });

  it('horas sin medir: viene activado a las 6 h y se puede cambiar', async () => {
    const db = await setup();
    expect(await getNoGlucoseSettings(db)).toEqual({ enabled: true, hours: 6 });
    await saveNoGlucoseSettings(db, { enabled: true, hours: 8 });
    await saveNoGlucoseSettings(db, { enabled: false, hours: 8 });
    expect(await getNoGlucoseSettings(db)).toEqual({ enabled: false, hours: 8 });
    await expect(saveNoGlucoseSettings(db, { enabled: true, hours: 50 })).rejects.toThrow();
  });
});
