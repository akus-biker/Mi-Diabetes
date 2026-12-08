import { migrate } from '../db/migrations';
import { createUserFood, findFoodByBarcode, getFood, listFoods } from '../repositories/foods';
import { openTestDb } from './nodeSqliteAdapter';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));

async function setup() {
  const db = openTestDb();
  await migrate(db);
  return db;
}

describe('alimentos con código de barras', () => {
  it('guarda un producto de Open Food Facts y lo encuentra sin internet', async () => {
    const db = await setup();
    const id = await createUserFood(db, {
      source: 'off', barcode: '036000291452', name: 'Galletitas', brand: 'Marca',
      carbsPer100g: 68.5, sugarsPer100g: 3.1, fiberPer100g: 2.6, kcalPer100g: 430,
      servingG: 26, servingLabel: '3 galletitas (26 g)',
    });
    const f = await findFoodByBarcode(db, '036000291452');
    expect(f).toMatchObject({ id, source: 'off', barcode: '036000291452', carbsPer100g: 68.5, servingG: 26 });
    // El mismo código leído como EAN-13 (con un 0 adelante) también lo encuentra.
    expect((await findFoodByBarcode(db, '0036000291452'))?.id).toBe(id);
    expect(await findFoodByBarcode(db, '4006381333931')).toBeNull();
    expect((await getFood(db, id))?.name).toBe('Galletitas');
  });

  it('volver a guardar el mismo código reemplaza al anterior', async () => {
    const db = await setup();
    const before = (await listFoods(db)).length;
    await createUserFood(db, { barcode: '4006381333931', name: 'Viejo', carbsPer100g: 10 });
    const id2 = await createUserFood(db, { barcode: '4006381333931', name: 'Nuevo', carbsPer100g: 12 });
    expect((await findFoodByBarcode(db, '4006381333931'))?.id).toBe(id2);
    expect((await listFoods(db)).length).toBe(before + 1);
  });

  it('un producto propio sin código sigue funcionando como antes', async () => {
    const db = await setup();
    const id = await createUserFood(db, { name: 'Torta de la abuela', carbsPer100g: 45 });
    expect(await getFood(db, id)).toMatchObject({ source: 'user', barcode: null });
  });
});
