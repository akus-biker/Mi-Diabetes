import { calculateBolus } from '../bolus/calculateBolus';
import {
  formatCarbs, formatGlucose, gramsToPortions, mgdlToMmol, mmolToMgdl, parseDecimal, portionsToGrams, toMgdl,
} from './units';

describe('mg/dL ↔ mmol/L', () => {
  it('convierte valores conocidos', () => {
    expect(mgdlToMmol(180)).toBe(10);
    expect(mgdlToMmol(70)).toBe(3.9);
    expect(mmolToMgdl(10)).toBe(180);
    expect(mmolToMgdl(3.9)).toBe(70);
  });
  it('ida y vuelta no se corre más de 1 mg/dL', () => {
    for (let mg = 20; mg <= 600; mg++) {
      expect(Math.abs(mmolToMgdl(mgdlToMmol(mg)) - mg)).toBeLessThanOrEqual(1);
    }
  });
  it('el cálculo usa mg/dL: cargar en mmol/L da el mismo bolo', () => {
    const common = {
      carbsG: 45, iobU: 0, icrGPerU: 10, isfMgdlPerU: 50, targetMgdl: 100,
      penIncrementU: 0.5, maxBolusU: 15, hypoThresholdMgdl: 70,
    };
    const fromMg = calculateBolus({ ...common, glucoseMgdl: toMgdl(198, 'mg_dl') });
    const fromMmol = calculateBolus({ ...common, glucoseMgdl: toMgdl(11, 'mmol_l') });
    expect(fromMmol.totalRoundedU).toBe(fromMg.totalRoundedU);
  });
  it('formatea con coma', () => {
    expect(formatGlucose(126, 'mmol_l')).toBe('7,0');
    expect(formatGlucose(126.4, 'mg_dl')).toBe('126');
  });
});

describe('gramos ↔ porciones (15 g)', () => {
  it('convierte', () => {
    expect(gramsToPortions(45, 15)).toBe(3);
    expect(portionsToGrams(2.5, 15)).toBe(37.5);
    expect(formatCarbs(45, 'portions', 15)).toBe('3 porc.');
    expect(formatCarbs(37.5, 'grams', 15)).toBe('37,5 g');
  });
  it('rechaza porción 0', () => {
    expect(() => gramsToPortions(10, 0)).toThrow();
  });
});

describe('parseDecimal', () => {
  it('acepta coma y punto', () => {
    expect(parseDecimal('3,5')).toBe(3.5);
    expect(parseDecimal('3.5')).toBe(3.5);
    expect(parseDecimal(' 120 ')).toBe(120);
  });
  it('rechaza basura', () => {
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('12a')).toBeNull();
    expect(parseDecimal('1,2,3')).toBeNull();
  });
});
