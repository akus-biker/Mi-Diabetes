import { buildSparkline } from './sparkline';

describe('curva del día', () => {
  it('necesita al menos dos mediciones', () => {
    expect(buildSparkline([{ ts: 1, mgdl: 100 }], 300, 60, 70, 180)).toBeNull();
  });

  it('ordena por hora, ocupa todo el ancho y termina en la última medición', () => {
    const s = buildSparkline([{ ts: 3000, mgdl: 150 }, { ts: 1000, mgdl: 100 }, { ts: 2000, mgdl: 200 }], 300, 60, 70, 180)!;
    expect(s.d.startsWith('M6.0,')).toBe(true);
    expect(s.last.x).toBeCloseTo(294);
    expect(s.length).toBeGreaterThan(288);
  });

  it('la franja del rango queda dentro del dibujo y un valor más alto queda más arriba', () => {
    const s = buildSparkline([{ ts: 1, mgdl: 90 }, { ts: 2, mgdl: 170 }], 300, 60, 70, 180)!;
    expect(s.band.y).toBeGreaterThanOrEqual(6);
    expect(s.band.y + s.band.height).toBeLessThanOrEqual(54);
    expect(s.last.y).toBeLessThan(54);
  });
});
