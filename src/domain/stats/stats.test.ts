import {
  adagA1c, averageByContext, bucketReadings, buildLogbook, computeGlucoseStats, estimateA1c,
  localDayKey, summarizeCarbs, summarizeInsulin, type StatsReading,
} from './stats';
import { bucketLabel, getPeriod } from './periods';

const ART = -180; // Argentina
const DAY = 24 * 3600_000;
// 1/12/2026 10:00 hora argentina = 13:00 UTC
const T0 = Date.UTC(2026, 11, 1, 13, 0);
const r = (dayOffset: number, valueMgdl: number, extra: Partial<StatsReading> = {}): StatsReading => ({
  ts: T0 + dayOffset * DAY, tzOffsetMin: ART, valueMgdl, ...extra,
});
const limits = { hypo: 70, hyper: 250, low: 70, high: 180 };

describe('días en hora local', () => {
  it('una medición a las 23:30 de Argentina cuenta en ese día, aunque en UTC ya sea el siguiente', () => {
    const ts = Date.UTC(2026, 11, 2, 2, 30); // 1/12 23:30 en Argentina
    expect(localDayKey(ts, ART)).toBe('2026-12-01');
    expect(localDayKey(ts, 0)).toBe('2026-12-02');
  });
});

describe('estadísticas de glucemia', () => {
  it('sin datos devuelve null', () => {
    expect(computeGlucoseStats([], limits)).toBeNull();
  });

  it('calcula promedio, desvío, rango y cuenta hipos e hipers', () => {
    const s = computeGlucoseStats([r(0, 60), r(0, 100), r(1, 150), r(1, 200), r(2, 300)], limits)!;
    expect(s.count).toBe(5);
    expect(s.daysWithData).toBe(3);
    expect(s.mean).toBe(162);
    expect(s.sd).toBe(93); // desvío muestral de [60,100,150,200,300]
    expect(s.cv).toBe(58);
    expect(s.min).toBe(60);
    expect(s.max).toBe(300);
    expect(s.pctLow).toBe(20);
    expect(s.pctInRange).toBe(40);
    expect(s.pctHigh).toBe(40);
    expect(s.hypoCount).toBe(1);
    expect(s.hyperCount).toBe(1);
  });

  it('los bordes del rango (70 y 180) cuentan como en rango', () => {
    const s = computeGlucoseStats([r(0, 70), r(0, 180)], limits)!;
    expect(s.pctInRange).toBe(100);
    expect(s.hypoCount).toBe(0);
  });

  it('los porcentajes siempre suman 100', () => {
    const s = computeGlucoseStats([r(0, 60), r(0, 100), r(0, 200)], limits)!;
    expect(s.pctLow + s.pctInRange + s.pctHigh).toBe(100);
  });

  it('promedia por momento del día', () => {
    const out = averageByContext([r(0, 100, { context: 'fasting' }), r(1, 120, { context: 'fasting' }), r(0, 180, { context: 'after_meal' })]);
    expect(out).toEqual([
      { context: 'fasting', mean: 110, count: 2 },
      { context: 'after_meal', mean: 180, count: 1 },
    ]);
  });
});

describe('HbA1c estimada (ADAG)', () => {
  it('fórmula: promedio 154 mg/dL ≈ 7 %', () => {
    expect(adagA1c(154)).toBe(7);
    expect(adagA1c(126)).toBe(6);
    expect(adagA1c(183)).toBe(8);
  });

  it('no se estima con menos de 30 días de datos', () => {
    const rs = Array.from({ length: 29 }, (_, i) => r(i, 150));
    const e = estimateA1c(rs);
    expect(e.value).toBeNull();
    if (e.value === null) expect(e.reason).toMatch(/30 días/);
  });

  it('no se estima si hay pocos días con mediciones (aunque abarquen 30 días)', () => {
    const e = estimateA1c([r(0, 150), r(10, 150), r(29, 150)]);
    expect(e.value).toBeNull();
    if (e.value === null) expect(e.reason).toMatch(/14 días distintos/);
  });

  it('con 30 días y suficientes mediciones, estima', () => {
    const rs = Array.from({ length: 30 }, (_, i) => r(i, i % 2 ? 140 : 168));
    const e = estimateA1c(rs);
    expect(e).toEqual({ value: 7, meanMgdl: 154, spanDays: 30, count: 30 });
  });
});

describe('agrupado para gráficos', () => {
  it('por día, con huecos para los días sin datos', () => {
    const b = bucketReadings([r(0, 100), r(0, 200), r(2, 90)], ['2026-12-01', '2026-12-02', '2026-12-03'], 'day');
    expect(b).toEqual([
      { key: '2026-12-01', count: 2, mean: 150, min: 100, max: 200 },
      { key: '2026-12-02', count: 0, mean: null, min: null, max: null },
      { key: '2026-12-03', count: 1, mean: 90, min: 90, max: 90 },
    ]);
  });

  it('por mes', () => {
    const b = bucketReadings([r(0, 100), r(31, 120)], ['2026-12', '2027-01'], 'month');
    expect(b.map((x) => x.mean)).toEqual([100, 120]);
  });
});

describe('insulina, correcciones y carbos', () => {
  const d = (dayOffset: number, kind: 'rapid' | 'basal', units: number, purpose: string, correctionU: number | null = null) => ({
    ts: T0 + dayOffset * DAY, tzOffsetMin: ART, kind, units, purpose, correctionU,
  });

  it('suma rápida y basal, y promedia por día con dosis', () => {
    const s = summarizeInsulin([
      d(0, 'basal', 20, 'basal'), d(0, 'rapid', 5, 'meal'),
      d(1, 'basal', 20, 'basal'), d(1, 'rapid', 3, 'meal'),
    ]);
    expect(s).toMatchObject({ rapidTotalU: 8, basalTotalU: 40, rapidPerDayU: 4, basalPerDayU: 20, daysWithDoses: 2, correctionCount: 0 });
  });

  it('cuenta las correcciones: sueltas y dentro de un bolo de comida', () => {
    const s = summarizeInsulin([
      d(0, 'rapid', 2, 'correction'),
      d(0, 'rapid', 6, 'meal_and_correction', 1.5),
      d(1, 'rapid', 1, 'meal_and_correction', 2), // se puso menos: corrección hasta lo aplicado
    ]);
    expect(s.correctionCount).toBe(3);
    expect(s.correctionU).toBe(4.5);
  });

  it('carbos por día', () => {
    const m = (o: number, g: number) => ({ ts: T0 + o * DAY, tzOffsetMin: ART, carbsG: g });
    expect(summarizeCarbs([m(0, 60), m(0, 40), m(1, 100)])).toEqual({ totalG: 200, perDayG: 100, mealCount: 3, daysWithMeals: 2 });
  });

  it('arma el registro diario, del día más nuevo al más viejo', () => {
    const log = buildLogbook(
      [r(0, 120, { context: 'fasting' }), r(1, 140)],
      [{ ts: T0, tzOffsetMin: ART, carbsG: 45.4 }],
      [d(0, 'rapid', 4, 'meal'), d(0, 'basal', 20, 'basal')],
    );
    expect(log.map((x) => x.key)).toEqual(['2026-12-02', '2026-12-01']);
    expect(log[1]).toEqual({
      key: '2026-12-01', readings: [{ time: '10:00', valueMgdl: 120, context: 'fasting' }], carbsG: 45, rapidU: 4, basalU: 20,
    });
  });
});

describe('períodos de calendario', () => {
  // Estos tests usan la hora local de la máquina; armamos "ahora" con hora local.
  const now = new Date(2026, 11, 9, 15, 0).getTime(); // miércoles 9/12/2026

  it('la semana va de lunes a domingo', () => {
    const p = getPeriod('week', 0, now);
    expect(new Date(p.from)).toEqual(new Date(2026, 11, 7));
    expect(new Date(p.to)).toEqual(new Date(2026, 11, 14));
    expect(p.bucketKeys).toHaveLength(7);
    expect(p.bucketKeys[0]).toBe('2026-12-07');
    expect(p.label).toBe('7 al 13 de diciembre 2026');
  });

  it('semana anterior que cruza de mes', () => {
    const p = getPeriod('week', 2, now);
    expect(p.label).toBe('23 al 29 de noviembre 2026');
    expect(getPeriod('week', 1, now).label).toBe('30 de nov al 6 de dic 2026');
  });

  it('mes con todos sus días y año con 12 meses', () => {
    const m = getPeriod('month', 1, now);
    expect(m.label).toBe('Noviembre 2026');
    expect(m.bucketKeys).toHaveLength(30);
    const y = getPeriod('year', 0, now);
    expect(y.label).toBe('2026');
    expect(y.bucketKeys).toHaveLength(12);
    expect(bucketLabel(y.bucketKeys[11])).toBe('dic');
    expect(bucketLabel('2026-12-07')).toBe('7');
  });

  it('el mes anterior a enero es diciembre del año anterior', () => {
    expect(getPeriod('month', 1, new Date(2027, 0, 15).getTime()).label).toBe('Diciembre 2026');
  });
});
