import { calculateIob, iobFraction } from './iob';
import type { DoseForIob, IobParams } from '../types';

const linear: IobParams = { model: 'linear', durationMin: 240, peakMin: 75 };
const expo: IobParams = { model: 'exponential', durationMin: 240, peakMin: 75 };
const MIN = 60_000;
const now = Date.UTC(2026, 11, 8, 15, 0);
const dose = (minutesAgo: number, units: number, extra: Partial<DoseForIob> = {}): DoseForIob => ({
  ts: now - minutesAgo * MIN,
  units,
  kind: 'rapid',
  ...extra,
});

describe('IOB lineal', () => {
  it('en t = 0 está toda activa', () => expect(iobFraction(0, linear)).toBe(1));
  it('a mitad de la duración queda la mitad', () => expect(iobFraction(120, linear)).toBe(0.5));
  it('al final queda 0', () => expect(iobFraction(240, linear)).toBe(0));
  it('después de la duración queda 0', () => expect(iobFraction(500, linear)).toBe(0));
  it('4 U hace 1 h con 4 h de duración → 3 U', () => {
    expect(calculateIob([dose(60, 4)], now, linear)).toBe(3);
  });
});

describe('IOB exponencial (con pico)', () => {
  it('en t = 0 está toda activa', () => expect(iobFraction(0, expo)).toBe(1));
  it('al final queda 0 (o prácticamente 0)', () => expect(iobFraction(239.999, expo)).toBeLessThan(0.001));
  it('después de la duración queda 0', () => expect(iobFraction(241, expo)).toBe(0));
  it('va bajando siempre (monótona decreciente)', () => {
    let prev = 1;
    for (let t = 5; t < 240; t += 5) {
      const f = iobFraction(t, expo);
      expect(f).toBeLessThanOrEqual(prev);
      expect(f).toBeGreaterThanOrEqual(0);
      prev = f;
    }
  });
  it('a mitad de la duración queda menos que al principio y más que al final', () => {
    const half = iobFraction(120, expo);
    expect(half).toBeGreaterThan(0.2);
    expect(half).toBeLessThan(0.6);
  });
  it('al principio baja más lento que el lineal (la insulina tarda en actuar)', () => {
    expect(iobFraction(30, expo)).toBeGreaterThan(iobFraction(30, linear));
  });
  it('rechaza un pico mayor o igual a la mitad de la duración', () => {
    expect(() => iobFraction(60, { ...expo, peakMin: 120 })).toThrow();
  });
});

describe('calculateIob', () => {
  it('suma varias dosis superpuestas', () => {
    const iob = calculateIob([dose(60, 4), dose(120, 2)], now, linear);
    expect(iob).toBe(3 + 1);
  });
  it('la basal no cuenta', () => {
    expect(calculateIob([dose(30, 20, { kind: 'basal' })], now, linear)).toBe(0);
  });
  it('las dosis borradas no cuentan', () => {
    expect(calculateIob([dose(30, 4, { deleted: true })], now, linear)).toBe(0);
  });
  it('las dosis con hora futura no cuentan', () => {
    expect(calculateIob([dose(-30, 4)], now, linear)).toBe(0);
    expect(() => iobFraction(-1, linear)).toThrow();
  });
  it('dosis vencidas no cuentan', () => {
    expect(calculateIob([dose(241, 10)], now, expo)).toBe(0);
  });
  it('sin dosis → 0', () => {
    expect(calculateIob([], now, expo)).toBe(0);
  });
  it('rechaza duración 0', () => {
    expect(() => calculateIob([dose(10, 1)], now, { ...linear, durationMin: 0 })).toThrow();
  });
});
