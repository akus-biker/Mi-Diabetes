import { calculateBolus, calculateIob } from '../../domain';
import { migrate } from '../db/migrations';
import { createUserFood, filterFoods, listFoods } from '../repositories/foods';
import { addGlucoseReading, getLatestGlucose } from '../repositories/glucose';
import { listDosesSince } from '../repositories/insulin';
import { listRecentHistory, listRepeatableMeals, registerMealWithBolus, type RegisterMealInput } from '../repositories/meals';
import { getActiveProfile, saveProfile } from '../repositories/profile';
import { getSettings } from '../repositories/settings';
import { openTestDb } from './nodeSqliteAdapter';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));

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
  await migrate(db);
  return db;
}

describe('base de datos', () => {
  it('migra desde cero, trae ajustes por defecto y alimentos argentinos', async () => {
    const db = await setup();
    const s = await getSettings(db);
    expect(s.hypoThreshold).toBe(70);
    expect(s.gramsPerPortion).toBe(15);
    expect(s.disclaimerAcceptedAt).toBeNull();
    const foods = await listFoods(db);
    expect(foods.length).toBeGreaterThan(50);
    expect(filterFoods(foods, 'noquis').map((f) => f.name)).toContain('Ñoquis de papa');
  });

  it('migrar dos veces no rompe ni duplica', async () => {
    const db = await setup();
    await migrate(db);
    const foods = await listFoods(db);
    expect(new Set(foods.map((f) => f.id)).size).toBe(foods.length);
  });

  it('el perfil se versiona: guardar de nuevo deja uno solo activo', async () => {
    const db = await setup();
    await saveProfile(db, profile);
    await saveProfile(db, { ...profile, maxBolusU: 10 });
    const p = await getActiveProfile(db);
    expect(p?.maxBolusU).toBe(10);
    expect(p?.segments).toHaveLength(6);
    const count = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM therapy_profiles');
    expect(count?.n).toBe(2);
  });

  it('rechaza un perfil con ICR en 0', async () => {
    const db = await setup();
    const bad = { ...profile, segments: profile.segments.map((s) => ({ ...s, icrGPerU: 0 })) };
    await expect(saveProfile(db, bad)).rejects.toThrow();
  });

  it('rechaza glucemias imposibles y pide confirmación de las raras', async () => {
    const db = await setup();
    await expect(addGlucoseReading(db, { ts: Date.now(), valueMgdl: 2000, context: 'other' })).rejects.toThrow();
    await expect(addGlucoseReading(db, { ts: Date.now(), valueMgdl: 450, context: 'other' })).rejects.toThrow();
    await addGlucoseReading(db, { ts: Date.now(), valueMgdl: 450, context: 'other', confirmed: true });
    await addGlucoseReading(db, { ts: Date.now(), valueMgdl: 120, context: 'before_meal', tagIds: ['tag-ejercicio'] });
    expect((await getLatestGlucose(db))?.valueMgdl).toBeDefined();
  });

  it('flujo "Voy a comer": guarda todo junto y la dosis suma IOB', async () => {
    const db = await setup();
    const profileId = await saveProfile(db, profile);
    const result = calculateBolus({
      carbsG: 60, glucoseMgdl: 190, iobU: 0, icrGPerU: 12, isfMgdlPerU: 45, targetMgdl: 110,
      penIncrementU: 0.5, maxBolusU: 12, hypoThresholdMgdl: 70,
    });
    const input: RegisterMealInput = {
      ts: Date.now(),
      mealType: 'almuerzo',
      items: [
        { foodId: 'ar-pan-frances', name: 'Pan francés', grams: 50, carbsG: 29, fiberG: 1.3 },
        { foodId: null, name: 'Carbohidratos a ojo', grams: null, carbsG: 31, fiberG: 0 },
      ],
      totalCarbsG: 60,
      glucose: { valueMgdl: 190, context: 'before_meal' },
      calculation: {
        profileId, segmentLabel: 'almuerzo', carbsG: 60, glucoseMgdl: 190, icrUsed: 12, isfUsed: 45,
        targetUsed: 110, result,
      },
      unitsApplied: result.totalRoundedU,
      maxBolusU: 12,
      rapidInsulinName: 'Lispro',
    };
    const ids = await registerMealWithBolus(db, input);
    expect(ids.doseId).not.toBeNull();

    const doses = await listDosesSince(db, Date.now() - 3600_000);
    expect(doses).toHaveLength(1);
    expect(doses[0].units).toBe(result.totalRoundedU);
    const iob = calculateIob(doses, Date.now(), { model: 'exponential', durationMin: 240, peakMin: 75 });
    expect(iob).toBeCloseTo(result.totalRoundedU, 1);

    const calc = await db.getFirstAsync<{ status: string; insulin_dose_id: string; warnings: string }>(
      'SELECT status, insulin_dose_id, warnings FROM bolus_calculations',
    );
    expect(calc?.status).toBe('confirmed');
    expect(calc?.insulin_dose_id).toBe(ids.doseId);

    const history = await listRecentHistory(db);
    expect(history.map((h) => h.kind).sort()).toEqual(['dose', 'glucose', 'meal']);

    const repeat = await listRepeatableMeals(db);
    expect(repeat[0].items).toHaveLength(2);
    expect(repeat[0].totalCarbsG).toBe(60);

    const pan = (await listFoods(db)).find((f) => f.id === 'ar-pan-frances');
    expect(pan?.useCount).toBe(1);
  });

  it('si la dosis supera el tope no guarda NADA (transacción)', async () => {
    const db = await setup();
    const profileId = await saveProfile(db, profile);
    const result = calculateBolus({
      carbsG: 30, glucoseMgdl: 120, iobU: 0, icrGPerU: 10, isfMgdlPerU: 40, targetMgdl: 110,
      penIncrementU: 0.5, maxBolusU: 12, hypoThresholdMgdl: 70,
    });
    await expect(
      registerMealWithBolus(db, {
        ts: Date.now(), mealType: 'cena', items: [], totalCarbsG: 30, glucose: null,
        calculation: { profileId, segmentLabel: 'cena', carbsG: 30, glucoseMgdl: 120, icrUsed: 10, isfUsed: 40, targetUsed: 110, result },
        unitsApplied: 20, maxBolusU: 12, rapidInsulinName: '',
      }),
    ).rejects.toThrow();
    const meals = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM meals');
    expect(meals?.n).toBe(0);
  });

  it('crea un producto propio y valida datos imposibles', async () => {
    const db = await setup();
    await createUserFood(db, { name: 'Galletitas de avena', carbsPer100g: 65, sugarsPer100g: 20, servingG: 30 });
    await expect(createUserFood(db, { name: 'X', carbsPer100g: 150 })).rejects.toThrow();
    await expect(createUserFood(db, { name: 'Y', carbsPer100g: 10, sugarsPer100g: 20 })).rejects.toThrow();
    expect(filterFoods(await listFoods(db), 'avena galletitas')).toHaveLength(1);
  });
});
