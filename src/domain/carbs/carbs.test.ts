import { carbsForGrams, countedCarbs, isHighSugar, sumMealCarbs } from './carbs';
import { suggestGlucoseContext, suggestMealType } from '../suggestions/suggestions';

describe('carbos por gramos', () => {
  it('calcula por gramos ingresados', () => {
    expect(carbsForGrams({ carbsPer100g: 58 }, 50)).toEqual({ carbsG: 29, fiberG: 0 });
  });
  it('carbos netos restan fibra solo si está activado', () => {
    const item = carbsForGrams({ carbsPer100g: 60, fiberPer100g: 10 }, 100);
    expect(countedCarbs(item, false)).toBe(60);
    expect(countedCarbs(item, true)).toBe(50);
  });
  it('suma una comida', () => {
    const items = [carbsForGrams({ carbsPer100g: 58 }, 50), carbsForGrams({ carbsPer100g: 28 }, 150)];
    expect(sumMealCarbs(items, false)).toBe(29 + 42);
  });
  it('rechaza cantidades negativas', () => {
    expect(() => carbsForGrams({ carbsPer100g: 50 }, -5)).toThrow();
  });
  it('marca mucho azúcar', () => {
    expect(isHighSugar(40)).toBe(true);
    expect(isHighSugar(3)).toBe(false);
    expect(isHighSugar(null)).toBe(false);
  });
});

describe('sugerencias según la hora', () => {
  it('a las 13 h sin comer → antes de comer', () => {
    expect(suggestGlucoseContext(13 * 60, null)).toBe('before_meal');
  });
  it('a las 7 h → ayunas', () => expect(suggestGlucoseContext(7 * 60, null)).toBe('fasting'));
  it('a las 23 h → al acostarse', () => expect(suggestGlucoseContext(23 * 60, null)).toBe('bedtime'));
  it('a las 3 h → noche', () => expect(suggestGlucoseContext(3 * 60, null)).toBe('night'));
  it('si comiste hace 2 h → después de comer', () => {
    expect(suggestGlucoseContext(15 * 60, 120)).toBe('after_meal');
  });
  it('tipo de comida: la franja noche se sugiere como cena', () => {
    expect(suggestMealType('noche')).toBe('cena');
    expect(suggestMealType('almuerzo')).toBe('almuerzo');
  });
});
