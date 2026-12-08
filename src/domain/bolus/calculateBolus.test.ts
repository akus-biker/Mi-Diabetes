import { calculateBolus, InvalidBolusInputError, type BolusInput } from './calculateBolus';
import { roundToIncrement } from './rounding';

const base: BolusInput = {
  carbsG: 60,
  glucoseMgdl: 100,
  iobU: 0,
  icrGPerU: 10,
  isfMgdlPerU: 50,
  targetMgdl: 100,
  penIncrementU: 0.5,
  maxBolusU: 15,
  hypoThresholdMgdl: 70,
};
const calc = (over: Partial<BolusInput>) => calculateBolus({ ...base, ...over });
const codes = (r: ReturnType<typeof calculateBolus>) => r.warnings.map((w) => w.code);

describe('bolo solo de comida', () => {
  it('60 g con ICR 10 y glucemia en objetivo → 6 U', () => {
    const r = calc({});
    expect(r.mealBolusU).toBe(6);
    expect(r.correctionRawU).toBe(0);
    expect(r.correctionAppliedU).toBe(0);
    expect(r.totalRoundedU).toBe(6);
    expect(r.status).toBe('ok');
    expect(r.canConfirm).toBe(true);
    expect(r.warnings).toEqual([]);
  });

  it('0 g de carbos y glucemia en objetivo → 0 U, se puede confirmar', () => {
    const r = calc({ carbsG: 0 });
    expect(r.totalRoundedU).toBe(0);
    expect(r.canConfirm).toBe(true);
  });

  it('sin glucemia: no hay corrección y avisa', () => {
    const r = calc({ glucoseMgdl: null });
    expect(r.totalRoundedU).toBe(6);
    expect(codes(r)).toEqual(['no_glucose']);
  });
});

describe('corrección positiva', () => {
  it('sin IOB: 200 mg/dL, objetivo 100, FSI 50 → +2 U', () => {
    const r = calc({ glucoseMgdl: 200 });
    expect(r.correctionRawU).toBe(2);
    expect(r.correctionAppliedU).toBe(2);
    expect(r.totalRoundedU).toBe(8);
  });

  it('con IOB menor a la corrección: la IOB descuenta solo la corrección', () => {
    const r = calc({ glucoseMgdl: 200, iobU: 0.5 });
    expect(r.correctionAppliedU).toBe(1.5);
    expect(r.iobUsedU).toBe(0.5);
    expect(r.totalRoundedU).toBe(7.5);
    expect(codes(r)).toContain('iob_reduced_correction');
  });

  it('con IOB mayor a la corrección: corrección 0 y la comida queda intacta', () => {
    const r = calc({ glucoseMgdl: 200, iobU: 5 });
    expect(r.correctionAppliedU).toBe(0);
    expect(r.mealBolusU).toBe(6);
    expect(r.totalRoundedU).toBe(6);
    expect(codes(r)).toContain('iob_covers_correction');
  });

  it('con IOB exactamente igual a la corrección: corrección 0', () => {
    const r = calc({ glucoseMgdl: 200, iobU: 2 });
    expect(r.correctionAppliedU).toBe(0);
    expect(r.totalRoundedU).toBe(6);
    expect(codes(r)).toContain('iob_covers_correction');
  });

  it('la IOB nunca descuenta del bolo de comida (postre después del almuerzo)', () => {
    const r = calc({ carbsG: 30, glucoseMgdl: 100, iobU: 4 });
    expect(r.totalRoundedU).toBe(3);
  });
});

describe('corrección negativa', () => {
  it('sin IOB: resta del bolo de comida', () => {
    // 75 mg/dL, objetivo 100, FSI 50 → −0,5 U
    const r = calc({ glucoseMgdl: 75 });
    expect(r.correctionRawU).toBe(-0.5);
    expect(r.correctionAppliedU).toBe(-0.5);
    expect(r.totalRoundedU).toBe(5.5);
    expect(codes(r)).toContain('below_target_reduced');
  });

  it('sin IOB: nunca resta más que el bolo de comida (total no baja de 0)', () => {
    // 10 g → 1 U de comida; 72 mg/dL con FSI 10 → −2,8 U
    const r = calc({ carbsG: 10, glucoseMgdl: 72, isfMgdlPerU: 10 });
    expect(r.correctionRawU).toBe(-2.8);
    expect(r.correctionAppliedU).toBe(-1);
    expect(r.totalRawU).toBe(0);
    expect(r.totalRoundedU).toBe(0);
    expect(codes(r)).toEqual(['below_target_reduced', 'negative_correction_capped']);
  });

  it('sin IOB y sin carbos: corrección negativa da 0, nunca negativo', () => {
    const r = calc({ carbsG: 0, glucoseMgdl: 80 });
    expect(r.totalRoundedU).toBe(0);
    expect(Object.is(r.totalRoundedU, -0)).toBe(false);
  });

  it('con IOB: la corrección negativa se ignora y avisa', () => {
    const r = calc({ glucoseMgdl: 75, iobU: 1 });
    expect(r.correctionAppliedU).toBe(0);
    expect(r.totalRoundedU).toBe(6);
    expect(codes(r)).toContain('negative_correction_ignored_iob');
  });
});

describe('hipoglucemia', () => {
  it('glucemia < 70: no sugiere bolo y no se puede confirmar', () => {
    const r = calc({ glucoseMgdl: 69 });
    expect(r.status).toBe('blocked_hypo');
    expect(r.canConfirm).toBe(false);
    expect(r.totalRoundedU).toBe(0);
    expect(codes(r)).toEqual(['hypo']);
  });

  it('exactamente 70 ya no es hipo (umbral estricto)', () => {
    const r = calc({ glucoseMgdl: 70 });
    expect(r.status).toBe('ok');
  });

  it('una nueva medición sobre el umbral vuelve a habilitar la calculadora', () => {
    expect(calc({ glucoseMgdl: 55 }).canConfirm).toBe(false);
    expect(calc({ glucoseMgdl: 95 }).canConfirm).toBe(true);
  });

  it('respeta un umbral configurado distinto', () => {
    expect(calc({ glucoseMgdl: 75, hypoThresholdMgdl: 80 }).status).toBe('blocked_hypo');
  });
});

describe('redondeo al más cercano', () => {
  it.each([
    [3.74, 0.5, 3.5],
    [3.75, 0.5, 4],
    [3.76, 0.5, 4],
    [3.24, 0.5, 3],
    [3.25, 0.5, 3.5],
    [3.49, 1, 3],
    [3.5, 1, 4],
    [3.51, 1, 4],
    [0.2, 0.5, 0],
    [0, 0.5, 0],
  ])('%p con lapicera de %p → %p', (value, inc, expected) => {
    expect(roundToIncrement(value, inc)).toBe(expected);
  });

  it('no se equivoca por errores de coma flotante (7,5 = 0,1 × 75)', () => {
    expect(roundToIncrement(0.1 * 75, 1)).toBe(8);
    expect(roundToIncrement(0.15 * 5, 0.5)).toBe(1);
  });

  it('el bolo usa el valor sin redondear para redondear una sola vez', () => {
    // 37,5 g / 10 = 3,75 → 4 con lapicera de 0,5
    expect(calc({ carbsG: 37.5 }).totalRoundedU).toBe(4);
    // 37,4 g / 10 = 3,74 → 3,5
    expect(calc({ carbsG: 37.4 }).totalRoundedU).toBe(3.5);
  });

  it('rechaza incremento 0 o negativo', () => {
    expect(() => roundToIncrement(3, 0)).toThrow();
    expect(() => roundToIncrement(3, -1)).toThrow();
  });
});

describe('tope de seguridad', () => {
  it('igual al máximo: permite', () => {
    const r = calc({ carbsG: 150, maxBolusU: 15 });
    expect(r.totalRoundedU).toBe(15);
    expect(r.exceededMax).toBe(false);
    expect(r.canConfirm).toBe(true);
  });

  it('apenas por encima: bloquea', () => {
    const r = calc({ carbsG: 155, maxBolusU: 15 });
    expect(r.totalRoundedU).toBe(15.5);
    expect(r.status).toBe('blocked_max');
    expect(r.canConfirm).toBe(false);
    expect(codes(r)).toContain('exceeds_max');
  });

  it('el tope se controla después de redondear (redondear hacia arriba lo pasa)', () => {
    // 14,8 U sin redondear (< 15) → redondea a 15 con lapicera de 1 → OK con tope 15
    expect(calc({ carbsG: 148, penIncrementU: 1, maxBolusU: 15 }).canConfirm).toBe(true);
    // 14,8 U → 15 con tope 14,9: el sin redondear no pasa el tope, pero el redondeado sí → bloquea
    const r = calc({ carbsG: 148, penIncrementU: 1, maxBolusU: 14.9 });
    expect(r.totalRawU).toBe(14.8);
    expect(r.totalRoundedU).toBe(15);
    expect(r.status).toBe('blocked_max');
  });
});

describe('entradas inválidas', () => {
  it.each<[string, Partial<BolusInput>]>([
    ['ICR 0', { icrGPerU: 0 }],
    ['ICR negativo', { icrGPerU: -5 }],
    ['FSI 0', { isfMgdlPerU: 0 }],
    ['FSI negativo', { isfMgdlPerU: -30 }],
    ['carbos negativos', { carbsG: -10 }],
    ['carbos NaN', { carbsG: NaN }],
    ['IOB negativa', { iobU: -1 }],
    ['glucemia 0', { glucoseMgdl: 0 }],
    ['glucemia infinita', { glucoseMgdl: Infinity }],
    ['tope 0', { maxBolusU: 0 }],
    ['lapicera 0', { penIncrementU: 0 }],
  ])('%s → error', (_name, over) => {
    expect(() => calc(over)).toThrow(InvalidBolusInputError);
  });
});
