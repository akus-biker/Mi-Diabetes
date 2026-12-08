import { checkManualDose } from './doseChecks';

const H = 3600_000;
const now = Date.UTC(2026, 11, 8, 21, 0);

describe('controles al registrar insulina a mano', () => {
  it('basal sin dosis previas: ok', () => {
    expect(checkManualDose({ kind: 'basal', units: 20, ts: now }, [], 10).level).toBe('ok');
  });

  it('basal con otra basal hace menos de 12 h: pide confirmar (posible duplicado)', () => {
    const r = checkManualDose({ kind: 'basal', units: 20, ts: now }, [{ kind: 'basal', units: 20, ts: now - 2 * H }], 10);
    expect(r.level).toBe('confirm');
    expect(r.message).toContain('hace 2 h');
  });

  it('basal con otra basal de ayer: ok', () => {
    expect(checkManualDose({ kind: 'basal', units: 20, ts: now }, [{ kind: 'basal', units: 20, ts: now - 24 * H }], 10).level).toBe('ok');
  });

  it('la basal no se compara contra la dosis máxima de bolo', () => {
    expect(checkManualDose({ kind: 'basal', units: 30, ts: now }, [], 10).level).toBe('ok');
  });

  it('basal muy alta pide confirmar', () => {
    expect(checkManualDose({ kind: 'basal', units: 90, ts: now }, [], 10).level).toBe('confirm');
  });

  it('una rápida no cuenta como basal duplicada', () => {
    expect(checkManualDose({ kind: 'basal', units: 20, ts: now }, [{ kind: 'rapid', units: 4, ts: now - H }], 10).level).toBe('ok');
  });

  it('rápida hace menos de 15 min: pide confirmar', () => {
    const r = checkManualDose({ kind: 'rapid', units: 2, ts: now }, [{ kind: 'rapid', units: 4, ts: now - 5 * 60_000 }], 10);
    expect(r.level).toBe('confirm');
  });

  it('rápida por encima de la dosis máxima: pide confirmar (no bloquea un registro real)', () => {
    expect(checkManualDose({ kind: 'rapid', units: 12, ts: now }, [], 10).level).toBe('confirm');
    expect(checkManualDose({ kind: 'rapid', units: 10, ts: now }, [], 10).level).toBe('ok');
  });

  it('rápida sin perfil cargado (sin máximo): ok', () => {
    expect(checkManualDose({ kind: 'rapid', units: 12, ts: now }, [], null).level).toBe('ok');
  });
});
