import { dayLabel, shiftDays, withTimeOfDay } from './time';

describe('fechas para editar registros', () => {
  const base = new Date(2026, 11, 8, 13, 45).getTime();

  it('cambia la hora sin cambiar el día', () => {
    const d = new Date(withTimeOfDay(base, 9 * 60 + 5));
    expect([d.getDate(), d.getHours(), d.getMinutes()]).toEqual([8, 9, 5]);
  });

  it('corre días para atrás', () => {
    const d = new Date(shiftDays(base, -1));
    expect([d.getDate(), d.getHours()]).toEqual([7, 13]);
  });

  it('nombra el día', () => {
    expect(dayLabel(base, base)).toBe('Hoy');
    expect(dayLabel(shiftDays(base, -1), base)).toBe('Ayer');
    expect(dayLabel(shiftDays(base, -3), base)).toBe('sábado 5/12');
  });
});
