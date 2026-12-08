import {
  validateEventTime, validateGlucose, validateIcr, validateIsf, validateMealCarbs, validatePeak, worst,
} from './validation';

describe('rangos imposibles', () => {
  it('glucemia', () => {
    expect(validateGlucose(120).level).toBe('ok');
    expect(validateGlucose(40).level).toBe('ok');
    expect(validateGlucose(39).level).toBe('confirm');
    expect(validateGlucose(450).level).toBe('confirm');
    expect(validateGlucose(19).level).toBe('reject');
    expect(validateGlucose(2000).level).toBe('reject');
    expect(validateGlucose(NaN).level).toBe('reject');
  });
  it('carbos de una comida', () => {
    expect(validateMealCarbs(80).level).toBe('ok');
    expect(validateMealCarbs(250).level).toBe('confirm');
    expect(validateMealCarbs(600).level).toBe('reject');
    expect(validateMealCarbs(-1).level).toBe('reject');
  });
  it('ICR y FSI', () => {
    expect(validateIcr(10).level).toBe('ok');
    expect(validateIcr(0).level).toBe('reject');
    expect(validateIcr(1.5).level).toBe('confirm');
    expect(validateIsf(40).level).toBe('ok');
    expect(validateIsf(0).level).toBe('reject');
    expect(validateIsf(300).level).toBe('confirm');
  });
  it('pico de acción menor a la mitad de la duración', () => {
    expect(validatePeak(75, 240).level).toBe('ok');
    expect(validatePeak(120, 240).level).toBe('reject');
  });
  it('fechas futuras', () => {
    const now = Date.now();
    expect(validateEventTime(now, now).level).toBe('ok');
    expect(validateEventTime(now + 60 * 60_000, now).level).toBe('reject');
  });
  it('worst devuelve la más grave', () => {
    expect(worst(validateGlucose(120), validateGlucose(450)).level).toBe('confirm');
    expect(worst(validateGlucose(450), validateGlucose(2000)).level).toBe('reject');
  });
});
