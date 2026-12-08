import { INJECTION_SITES, getSite, lastUseBySite, recentlyUsed, suggestSite } from './sites';

const H = 3600_000;
const now = Date.UTC(2026, 11, 8, 15, 0);

describe('zonas de aplicación', () => {
  it('hay 16 subzonas (4 zonas × 2 lados × arriba/abajo) y todos los códigos son únicos', () => {
    expect(INJECTION_SITES).toHaveLength(16);
    expect(new Set(INJECTION_SITES.map((s) => s.code)).size).toBe(16);
  });

  it('getSite reconoce códigos válidos y rechaza basura', () => {
    expect(getSite('abdomen_izq_sup')).toMatchObject({ area: 'abdomen', side: 'izq', part: 'sup' });
    expect(getSite('oreja')).toBeNull();
    expect(getSite(null)).toBeNull();
  });
});

describe('rotación', () => {
  it('sin historial sugiere la primera subzona permitida', () => {
    expect(suggestSite([], ['abdomen'])).toBe('abdomen_izq_sup');
    expect(suggestSite([], ['muslo'])).toBe('muslo_izq_sup');
  });

  it('prefiere una subzona nunca usada', () => {
    const hist = [{ site: 'abdomen_izq_sup', ts: now - 100 * H }];
    expect(suggestSite(hist, ['abdomen'])).toBe('abdomen_der_sup');
  });

  it('si todas se usaron, sugiere la usada hace más tiempo', () => {
    const hist = [
      { site: 'abdomen_izq_sup', ts: now - 1 * H },
      { site: 'abdomen_der_sup', ts: now - 2 * H },
      { site: 'abdomen_izq_inf', ts: now - 50 * H },
      { site: 'abdomen_der_inf', ts: now - 3 * H },
    ];
    expect(suggestSite(hist, ['abdomen'])).toBe('abdomen_izq_inf');
  });

  it('cuenta el último uso de cada subzona aunque haya usos viejos', () => {
    const hist = [
      { site: 'abdomen_izq_sup', ts: now - 100 * H },
      { site: 'abdomen_izq_sup', ts: now - 1 * H },
      { site: 'abdomen_der_sup', ts: now - 10 * H },
      { site: 'abdomen_izq_inf', ts: now - 9 * H },
      { site: 'abdomen_der_inf', ts: now - 8 * H },
    ];
    expect(lastUseBySite(hist).get('abdomen_izq_sup')).toBe(now - 1 * H);
    expect(suggestSite(hist, ['abdomen'])).toBe('abdomen_der_sup');
  });

  it('solo sugiere dentro de las zonas permitidas', () => {
    const hist = [{ site: 'abdomen_izq_sup', ts: now - 1000 * H }];
    expect(suggestSite(hist, ['gluteo'])?.startsWith('gluteo')).toBe(true);
  });

  it('sin zonas permitidas devuelve null', () => expect(suggestSite([], [])).toBeNull());

  it('ignora códigos desconocidos del historial', () => {
    expect(suggestSite([{ site: 'xx', ts: now }], ['abdomen'])).toBe('abdomen_izq_sup');
  });

  it('avisa si la subzona se usó en las últimas 72 h', () => {
    const hist = [{ site: 'brazo_der_inf', ts: now - 30 * H }];
    expect(recentlyUsed(hist, 'brazo_der_inf', now)).toBe(now - 30 * H);
    expect(recentlyUsed(hist, 'brazo_izq_inf', now)).toBeNull();
    expect(recentlyUsed([{ site: 'brazo_der_inf', ts: now - 80 * H }], 'brazo_der_inf', now)).toBeNull();
  });
});
