import {
  hoursWithoutGlucose, isQuietMinute, planNoGlucoseAlert, planPreMealReminders, validateNoGlucose,
  type PreMealReminder,
} from './reminders';
import { icrFromUnitsAndGrams } from '../validation/validation';

const H = 3600_000;
// Martes 8/12/2026 a las 10:00, hora local.
const now = new Date(2026, 11, 8, 10, 0).getTime();
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();
const lunch: PreMealReminder = { id: 'a', enabled: true, timeOfDayMin: 13 * 60, daysMask: 127 };

describe('recordatorio antes de comer', () => {
  it('avisa todos los días a la hora elegida, con el nombre de la comida', () => {
    const plan = planPreMealReminders([lunch], [], now, () => 'el almuerzo', 2);
    expect(plan.map((p) => p.fireAt)).toEqual([at(8, 13), at(9, 13), at(10, 13)]);
    expect(plan[0].title).toBe('🍽 Se acerca el almuerzo');
    expect(plan[0].url).toBe('/voy-a-comer/carbos');
  });

  it('si ya registraste la comida (hasta 2 h antes), ese día no avisa', () => {
    const plan = planPreMealReminders([lunch], [at(8, 11, 30)], now, undefined, 1);
    expect(plan.map((p) => p.fireAt)).toEqual([at(9, 13)]);
    expect(plan[0].title).toBe('🍽 ¿Vas a comer?');
  });

  it('una comida de mucho antes no cuenta', () => {
    const plan = planPreMealReminders([lunch], [at(8, 8)], now, undefined, 0);
    expect(plan).toHaveLength(1);
  });

  it('respeta días y apagado; no agenda horarios que ya pasaron', () => {
    const weekdays = 0b0111110; // lun a vie
    expect(planPreMealReminders([{ ...lunch, daysMask: weekdays }], [], now, undefined, 6)).toHaveLength(5); // mar a vie + lun 14 (sáb y dom no)
    expect(planPreMealReminders([{ ...lunch, enabled: false }], [], now)).toEqual([]);
    expect(planPreMealReminders([{ ...lunch, timeOfDayMin: 9 * 60 }], [], now, undefined, 0)).toEqual([]);
  });
});

describe('aviso de horas sin medir', () => {
  const s = { enabled: true, hours: 6 };

  it('avisa a las X horas de la última glucemia', () => {
    const n = planNoGlucoseAlert(at(8, 9), s, now)!;
    expect(n.fireAt).toBe(at(8, 15));
    expect(n.body).toContain('6 horas');
    expect(n.id).toBe('no_glucose');
  });

  it('de noche no suena: se corre a las 7', () => {
    expect(planNoGlucoseAlert(at(8, 19), s, now)!.fireAt).toBe(at(9, 7)); // 01:00 → 7:00
    const n = planNoGlucoseAlert(at(8, 17, 30), s, now)!; // 23:30 → 7:00 del día siguiente
    expect(n.fireAt).toBe(at(9, 7));
    expect(n.body).toContain('13 horas');
  });

  it('apagado, sin glucemias o ya vencido: no agenda', () => {
    expect(planNoGlucoseAlert(at(8, 9), { ...s, enabled: false }, now)).toBeNull();
    expect(planNoGlucoseAlert(null, s, now)).toBeNull();
    expect(planNoGlucoseAlert(at(7, 9), s, now)).toBeNull();
  });

  it('en el inicio muestra las horas solo si superaste el límite', () => {
    expect(hoursWithoutGlucose(now - 7.5 * H, s, now)).toBe(7);
    expect(hoursWithoutGlucose(now - 5 * H, s, now)).toBeNull();
    expect(hoursWithoutGlucose(now - 9 * H, { ...s, enabled: false }, now)).toBeNull();
  });

  it('horario de silencio y validación', () => {
    expect(isQuietMinute(23 * 60)).toBe(true);
    expect(isQuietMinute(6 * 60 + 59)).toBe(true);
    expect(isQuietMinute(7 * 60)).toBe(false);
    expect(validateNoGlucose({ enabled: true, hours: 6 })).toBeNull();
    expect(validateNoGlucose({ enabled: true, hours: 1 })).not.toBeNull();
  });
});

describe('cuenta del ratio', () => {
  it('pasa "X unidades cada Y gramos" a gramos por unidad', () => {
    expect(icrFromUnitsAndGrams(1, 10)).toBe(10);
    expect(icrFromUnitsAndGrams(1.5, 15)).toBe(10);
    expect(icrFromUnitsAndGrams(2, 15)).toBe(7.5);
    expect(icrFromUnitsAndGrams(0, 15)).toBeNull();
    expect(icrFromUnitsAndGrams(1, -5)).toBeNull();
  });
});
