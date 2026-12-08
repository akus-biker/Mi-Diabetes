import { formatHHMM, parseHHMM, selectSegment } from './selectSegment';
import type { TherapySegment } from '../types';

const seg = (label: TherapySegment['label'], start: string | null, icr: number): TherapySegment => ({
  label,
  startMinute: start === null ? null : parseHHMM(start)!,
  icrGPerU: icr,
  isfMgdlPerU: 40,
});
const segments: TherapySegment[] = [
  seg('desayuno', '06:00', 8),
  seg('almuerzo', '11:00', 10),
  seg('merienda', '16:00', 12),
  seg('cena', '19:30', 11),
  seg('noche', '23:00', 15),
  seg('colacion', null, 14),
];
const at = (hhmm: string) => selectSegment(segments, parseHHMM(hhmm)!).label;

describe('elegir la franja por la hora', () => {
  it('borde: 10:59 es desayuno y 11:00 es almuerzo', () => {
    expect(at('10:59')).toBe('desayuno');
    expect(at('11:00')).toBe('almuerzo');
  });
  it('la noche cruza la medianoche', () => {
    expect(at('23:00')).toBe('noche');
    expect(at('23:59')).toBe('noche');
    expect(at('00:00')).toBe('noche');
    expect(at('05:59')).toBe('noche');
    expect(at('06:00')).toBe('desayuno');
  });
  it('la colación nunca se elige por hora', () => {
    for (let m = 0; m < 1440; m += 15) {
      expect(selectSegment(segments, m).label).not.toBe('colacion');
    }
  });
  it('colación elegida a mano usa sus propios valores aunque sea hora de almuerzo', () => {
    const s = selectSegment(segments, parseHHMM('12:30')!, 'colacion');
    expect(s.label).toBe('colacion');
    expect(s.icrGPerU).toBe(14);
  });
  it('funciona aunque las franjas no vengan ordenadas', () => {
    const shuffled = [...segments].reverse();
    expect(selectSegment(shuffled, parseHHMM('17:00')!).label).toBe('merienda');
  });
  it('rechaza minutos fuera del día', () => {
    expect(() => selectSegment(segments, 1440)).toThrow();
    expect(() => selectSegment(segments, -1)).toThrow();
  });
  it('error si no hay franjas con horario', () => {
    expect(() => selectSegment([seg('colacion', null, 10)], 600)).toThrow();
  });
});

describe('horas', () => {
  it('parsea y formatea', () => {
    expect(parseHHMM('7:05')).toBe(425);
    expect(parseHHMM('19.30')).toBe(1170);
    expect(parseHHMM('24:00')).toBeNull();
    expect(parseHHMM('abc')).toBeNull();
    expect(formatHHMM(425)).toBe('07:05');
  });
});
