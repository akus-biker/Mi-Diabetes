import {
  describeDays, parseTimeOfDay, planAfterGlucose, planAfterRapidDose, planBasalReminders,
  validateBasalReminder, validateFollowUps, type BasalReminder, type FollowUpSettings,
} from './reminders';

const MIN = 60_000;
const H = 60 * MIN;
// Martes 8/12/2026 a las 15:00, hora local del que corre los tests.
const now = new Date(2026, 11, 8, 15, 0).getTime();
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();

const basal21: BasalReminder = { id: 'r1', enabled: true, timeOfDayMin: 21 * 60, daysMask: 127, nagAfterMin: null };
const follow: FollowUpSettings = { postBolusEnabled: true, postBolusMin: 120, hypoEnabled: true, hypoMin: 15 };

describe('horarios', () => {
  it('parsea horas escritas de varias formas', () => {
    expect(parseTimeOfDay('21:30')).toBe(21 * 60 + 30);
    expect(parseTimeOfDay('9.05')).toBe(9 * 60 + 5);
    expect(parseTimeOfDay('7')).toBe(7 * 60);
    expect(parseTimeOfDay('22h15')).toBe(22 * 60 + 15);
    expect(parseTimeOfDay('24:00')).toBeNull();
    expect(parseTimeOfDay('12:60')).toBeNull();
    expect(parseTimeOfDay('hola')).toBeNull();
  });

  it('describe los días', () => {
    expect(describeDays(127)).toBe('Todos los días');
    expect(describeDays(0b0111110)).toBe('Lun, Mar, Mié, Jue, Vie');
  });
});

describe('recordatorio de basal', () => {
  it('agenda uno por día a la hora elegida, desde hoy', () => {
    const plan = planBasalReminders([basal21], [], now, 3);
    expect(plan.map((p) => p.fireAt)).toEqual([at(8, 21), at(9, 21), at(10, 21), at(11, 21)]);
    expect(plan[0].url).toBe('/insulina/nueva?kind=basal');
  });

  it('si la hora de hoy ya pasó, arranca mañana', () => {
    const plan = planBasalReminders([{ ...basal21, timeOfDayMin: 8 * 60 }], [], now, 1);
    expect(plan.map((p) => p.fireAt)).toEqual([at(9, 8)]);
  });

  it('si ya registraste la basal hoy (cerca del horario), no avisa hoy', () => {
    const plan = planBasalReminders([basal21], [at(8, 14, 30)], now, 1);
    expect(plan.map((p) => p.fireAt)).toEqual([at(9, 21)]);
  });

  it('una basal de ayer no saltea el aviso de hoy', () => {
    const plan = planBasalReminders([basal21], [at(7, 21)], now, 0);
    expect(plan.map((p) => p.fireAt)).toEqual([at(8, 21)]);
  });

  it('respeta los días elegidos', () => {
    // Solo sábados y domingos: el 8/12/2026 es martes → 12 (sáb) y 13 (dom).
    const plan = planBasalReminders([{ ...basal21, daysMask: 0b1000001 }], [], now, 6);
    expect(plan.map((p) => new Date(p.fireAt).getDate())).toEqual([12, 13]);
  });

  it('los desactivados no se agendan', () => {
    expect(planBasalReminders([{ ...basal21, enabled: false }], [], now)).toEqual([]);
  });

  it('el segundo aviso suena X min después y se saltea si registraste', () => {
    const r = { ...basal21, nagAfterMin: 30 };
    const plan = planBasalReminders([r], [], now, 0);
    expect(plan.map((p) => p.fireAt)).toEqual([at(8, 21), at(8, 21, 30)]);
    expect(plan[1].id).toMatch(/:nag$/);
    // Registró 21:10: el 21:00 ya pasó y el 21:30 no se agenda
    const later = at(8, 21, 10);
    expect(planBasalReminders([r], [later], later, 0)).toEqual([]);
  });

  it('dos basales por día (9 y 21) no se pisan', () => {
    const r9 = { ...basal21, id: 'r9', timeOfDayMin: 9 * 60 };
    const plan = planBasalReminders([r9, basal21], [at(8, 9, 5)], at(8, 9, 10), 0);
    expect(plan.map((p) => p.fireAt)).toEqual([at(8, 21)]);
  });

  it('los identificadores son únicos', () => {
    const plan = planBasalReminders([{ ...basal21, nagAfterMin: 30 }], [], now, 14);
    expect(new Set(plan.map((p) => p.id)).size).toBe(plan.length);
  });
});

describe('control después del bolo', () => {
  it('agenda la medición a las 2 h', () => {
    const p = planAfterRapidDose({ id: 'd1', ts: now }, follow, [], now);
    expect(p.schedule).toHaveLength(1);
    expect(p.schedule[0].fireAt).toBe(now + 2 * H);
    expect(p.schedule[0].url).toBe('/glucemia/nueva');
  });

  it('un segundo bolo reemplaza el control pendiente', () => {
    const pending = [{ id: 'post_bolus:d1', kind: 'post_bolus' as const, fireAt: now + 90 * MIN }];
    const p = planAfterRapidDose({ id: 'd2', ts: now }, follow, pending, now);
    expect(p.cancel).toEqual(['post_bolus:d1']);
    expect(p.schedule[0].id).toBe('post_bolus:d2');
  });

  it('desactivado no agenda nada', () => {
    expect(planAfterRapidDose({ id: 'd', ts: now }, { ...follow, postBolusEnabled: false }, [], now))
      .toEqual({ cancel: [], schedule: [] });
  });

  it('una dosis cargada tarde (hace 3 h) no agenda un aviso en el pasado', () => {
    expect(planAfterRapidDose({ id: 'd', ts: now - 3 * H }, follow, [], now).schedule).toEqual([]);
  });
});

describe('control después de una hipo', () => {
  it('una hipo agenda el control a los 15 min', () => {
    const p = planAfterGlucose({ id: 'g1', ts: now, valueMgdl: 60 }, 70, follow, [], now);
    expect(p.schedule.map((s) => [s.kind, s.fireAt])).toEqual([['hypo_recheck', now + 15 * MIN]]);
  });

  it('una glucemia normal no agenda nada', () => {
    expect(planAfterGlucose({ id: 'g1', ts: now, valueMgdl: 110 }, 70, follow, [], now).schedule).toEqual([]);
  });

  it('justo 70 no es hipo (es "menor a 70")', () => {
    expect(planAfterGlucose({ id: 'g1', ts: now, valueMgdl: 70 }, 70, follow, [], now).schedule).toEqual([]);
  });

  it('al volver a medir se cancela el aviso de hipo pendiente; si sigue baja, se agenda otro', () => {
    const pending = [{ id: 'hypo_recheck:g1', kind: 'hypo_recheck' as const, fireAt: now + 2 * MIN }];
    const p = planAfterGlucose({ id: 'g2', ts: now, valueMgdl: 65 }, 70, follow, pending, now);
    expect(p.cancel).toEqual(['hypo_recheck:g1']);
    expect(p.schedule[0].id).toBe('hypo_recheck:g2');
  });

  it('medir cerca del control post-bolo lo cancela; si falta mucho, no', () => {
    const soon = { id: 'post_bolus:a', kind: 'post_bolus' as const, fireAt: now + 30 * MIN };
    const far = { id: 'post_bolus:b', kind: 'post_bolus' as const, fireAt: now + 100 * MIN };
    expect(planAfterGlucose({ id: 'g', ts: now, valueMgdl: 150 }, 70, follow, [soon], now).cancel).toEqual(['post_bolus:a']);
    expect(planAfterGlucose({ id: 'g', ts: now, valueMgdl: 150 }, 70, follow, [far], now).cancel).toEqual([]);
  });

  it('con el aviso de hipo desactivado no agenda', () => {
    expect(planAfterGlucose({ id: 'g', ts: now, valueMgdl: 50 }, 70, { ...follow, hypoEnabled: false }, [], now).schedule).toEqual([]);
  });
});

describe('validaciones de recordatorios', () => {
  it('rangos de los controles', () => {
    expect(validateFollowUps(follow)).toBeNull();
    expect(validateFollowUps({ ...follow, postBolusMin: 30 })).not.toBeNull();
    expect(validateFollowUps({ ...follow, hypoMin: 5 })).not.toBeNull();
  });

  it('recordatorio de basal', () => {
    expect(validateBasalReminder({ timeOfDayMin: 1260, daysMask: 127, nagAfterMin: 30 })).toBeNull();
    expect(validateBasalReminder({ timeOfDayMin: 1260, daysMask: 0, nagAfterMin: null })).toMatch(/día/);
    expect(validateBasalReminder({ timeOfDayMin: 1440, daysMask: 127, nagAfterMin: null })).not.toBeNull();
    expect(validateBasalReminder({ timeOfDayMin: 60, daysMask: 127, nagAfterMin: 5 })).not.toBeNull();
  });
});
