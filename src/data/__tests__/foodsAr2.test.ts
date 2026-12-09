import { migrate } from '../db/migrations';
import { createUserFood, filterFoods, listFoods } from '../repositories/foods';
import { FOODS_AR } from '../seed/foodsAr';
import { FOODS_AR_2 } from '../seed/foodsAr2';
import { openTestDb } from './nodeSqliteAdapter';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));

describe('más comidas argentinas (v3)', () => {
  it('no repite ids ni nombres con la primera tanda y los valores son razonables', () => {
    const all = [...FOODS_AR, ...FOODS_AR_2];
    expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
    expect(new Set(all.map((f) => f.name.toLowerCase())).size).toBe(all.length);
    for (const f of FOODS_AR_2) {
      expect(f.carbsPer100g).toBeGreaterThanOrEqual(0);
      expect(f.carbsPer100g).toBeLessThanOrEqual(100);
      if (f.sugarsPer100g !== null) expect(f.sugarsPer100g).toBeLessThanOrEqual(f.carbsPer100g);
      expect(f.servingG).toBeGreaterThan(0);
    }
  });

  it('una base anterior (v2) suma las comidas nuevas sin tocar los productos propios', async () => {
    const db = openTestDb();
    await migrate(db);
    await db.runAsync(`DELETE FROM foods WHERE id IN (${FOODS_AR_2.map(() => '?').join(',')})`, ...FOODS_AR_2.map((f) => f.id));
    await db.execAsync('PRAGMA user_version = 2');
    await createUserFood(db, { name: 'Mi budín casero', carbsPer100g: 50, servingG: 60, servingLabel: '1 porción' });
    await migrate(db);
    const foods = await listFoods(db);
    expect(foods.length).toBe(FOODS_AR.length + FOODS_AR_2.length + 1);
    expect(filterFoods(foods, 'chocotorta').map((f) => f.name)).toContain('Chocotorta');
    expect(filterFoods(foods, 'budín casero')).toHaveLength(1);
  });
});
