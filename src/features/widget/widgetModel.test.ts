import { buildWidgetModel, type WidgetInput } from './widgetModel';

const base: WidgetInput = {
  reading: null, unit: 'mg_dl', hypoThreshold: 70, hyperThreshold: 250, rangeLowMgdl: 70, rangeHighMgdl: 180,
};
const now = new Date(2026, 11, 8, 18, 0).getTime();

describe('buildWidgetModel', () => {
  it('sin mediciones invita a cargar', () => {
    const m = buildWidgetModel(base, now);
    expect(m.kind).toBe('empty');
    expect(m.value).toBe('');
    expect(m.unit).toBe('mg/dL');
  });

  it('muestra valor, hora y estado en rango', () => {
    const m = buildWidgetModel({ ...base, reading: { ts: now - 90 * 60_000, valueMgdl: 128 } }, now);
    expect(m).toMatchObject({ kind: 'reading', value: '128', status: 'ok', stale: false });
    expect(m.when).toBe('hace 1 h 30 min · 16:30');
  });

  it('hipo en rojo', () => {
    expect(buildWidgetModel({ ...base, reading: { ts: now, valueMgdl: 62 } }, now).status).toBe('hypo');
  });

  it('fuera de rango o hiper en naranja', () => {
    expect(buildWidgetModel({ ...base, reading: { ts: now, valueMgdl: 200 } }, now).status).toBe('high');
    expect(buildWidgetModel({ ...base, reading: { ts: now, valueMgdl: 300 } }, now).status).toBe('high');
  });

  it('respeta mmol/L', () => {
    const m = buildWidgetModel({ ...base, unit: 'mmol_l', reading: { ts: now, valueMgdl: 126 } }, now);
    expect(m.value).toBe('7,0');
    expect(m.unit).toBe('mmol/L');
  });

  it('medición vieja: marca stale y muestra la fecha', () => {
    const ts = new Date(2026, 11, 7, 22, 5).getTime();
    const m = buildWidgetModel({ ...base, reading: { ts, valueMgdl: 140 } }, now);
    expect(m.stale).toBe(true);
    expect(m.when).toBe('hace 19 h 55 min · 7/12 22:05');
  });
});
