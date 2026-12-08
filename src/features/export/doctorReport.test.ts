import { buildDoctorReportHtml, escapeHtml } from './doctorReport';

const ART = -180;
const T0 = Date.UTC(2026, 11, 1, 13, 0); // 1/12 10:00 en Argentina
const DAY = 24 * 3600_000;
const base = {
  rangeLabel: '01/12/2026 al 02/12/2026',
  dayKeys: ['2026-12-01', '2026-12-02'],
  generatedAt: T0,
  unit: 'mg_dl' as const,
  carbUnit: 'grams' as const,
  gramsPerPortion: 15,
  limits: { hypo: 70, hyper: 250, low: 70, high: 180 },
  profile: null,
  a1c: { value: null, reason: 'Necesita al menos 30 días de mediciones (tenés 2).' },
};

describe('PDF para el médico', () => {
  it('incluye el resumen, el gráfico, las dosis y el registro diario', () => {
    const html = buildDoctorReportHtml({
      ...base,
      patientName: 'Leo <script>',
      data: {
        readings: [
          { ts: T0, tzOffsetMin: ART, valueMgdl: 65, context: 'fasting' },
          { ts: T0 + DAY, tzOffsetMin: ART, valueMgdl: 150, context: 'after_meal' },
        ],
        doses: [{ ts: T0, tzOffsetMin: ART, kind: 'basal', units: 20, purpose: 'basal', correctionU: null }],
        meals: [{ ts: T0, tzOffsetMin: ART, carbsG: 45 }],
      },
    });
    expect(html).toContain('Leo &lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('<svg');
    expect(html).toContain('Hipoglucemias');
    expect(html).toContain('Necesita al menos 30 días');
    expect(html).toContain('20 U');
    expect(html).toContain('45 g');
    expect(html).toContain('Ayunas');
    expect(html).toMatch(/10:00/);
    expect(html).toContain('50%'); // 1 de 2 en rango
  });

  it('sin datos no se rompe', () => {
    const html = buildDoctorReportHtml({ ...base, data: { readings: [], doses: [], meals: [] } });
    expect(html).toContain('No hay glucemias registradas');
    expect(html).toContain('Sin registros en este período');
  });

  it('en mmol/L muestra los valores convertidos', () => {
    const html = buildDoctorReportHtml({
      ...base, unit: 'mmol_l',
      data: { readings: [{ ts: T0, tzOffsetMin: ART, valueMgdl: 180, context: 'other' }], doses: [], meals: [] },
    });
    expect(html).toContain('mmol/L');
    expect(html).toContain('10,0');
  });

  it('escapa texto', () => {
    expect(escapeHtml(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  });
});
