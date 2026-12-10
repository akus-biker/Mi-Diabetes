import {
  FORBIDDEN_WHEN_LOW, GREETING_MSGS, planGreetings, screenTip, tapMessage, mascotState, mascotTitle, measuringStreak, reactionToNewReading, todayInRangePct,
  type MascotInput,
} from './mascot';

const MIN = 60_000;
const H = 60 * MIN;
// Miércoles 9/12/2026, 16:00 hora local.
const now = new Date(2026, 11, 9, 16, 0).getTime();
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();
const base: Omit<MascotInput, 'last' | 'nowMs'> = { hypo: 70, hyper: 250, rangeLow: 80, rangeHigh: 180, recent: [] };
const state = (valueMgdl: number | null, ago = 5 * MIN, extra: Partial<MascotInput> = {}, nowMs = now) =>
  mascotState({ ...base, last: valueMgdl === null ? null : { valueMgdl, ts: nowMs - ago }, nowMs, ...extra });

describe('seguridad: con glucemia baja la mascota nunca habla de insulina', () => {
  it('ninguna frase de baja/hipo menciona insulina, bolo, corrección ni dosis (a cualquier hora)', () => {
    for (let h = 0; h < 48; h++) {
      const t = now + h * H;
      for (const v of [40, 55, 69, 72, 79]) {
        for (const ago of [0, 10 * MIN, 30 * MIN, 90 * MIN]) {
          const s = state(v, ago, {}, t);
          expect(s.mood).toBe('worried');
          expect(s.message).not.toMatch(FORBIDDEN_WHEN_LOW);
        }
      }
    }
  });

  it('la reacción al guardar una baja tampoco', () => {
    for (const v of [40, 69, 75]) {
      const r = reactionToNewReading(v, 70, 80, 180, 250);
      expect(r.mood).toBe('worried');
      expect(r.message).not.toMatch(FORBIDDEN_WHEN_LOW);
    }
  });

  it('una hipo pide azúcar; pasados 15 minutos pide volver a medir', () => {
    expect(state(60, 2 * MIN).message).toMatch(/azúcar/);
    const later = state(60, 30 * MIN);
    expect(later.message).toMatch(/[Mm]edite/);
    expect(later.action?.url).toBe('/glucemia/nueva');
  });

  it('la hipo tiene prioridad aunque sea de noche', () => {
    const t = at(10, 3);
    expect(state(55, 10 * MIN, {}, t).mood).toBe('worried');
  });

  it('una hipo vieja (más de 3 h) ya no muestra la cara preocupada, pide medir', () => {
    expect(state(60, 4 * H).mood).toBe('waiting');
  });
});

describe('caras según la glucemia', () => {
  it('en rango: contenta', () => expect(state(120).mood).toBe('happy'));
  it('alta: cansada y sugiere usar la calculadora', () => {
    const s = state(210);
    expect(s.mood).toBe('tired');
  });
  it('muy alta: habla de cetonas y del médico', () => expect(state(300).message).toMatch(/cetonas/));
  it('sin mediciones recientes: espera y ofrece medir', () => {
    const s = state(120, 5 * H);
    expect(s.mood).toBe('waiting');
    expect(s.action?.label).toBe('Medir ahora');
  });
  it('de noche y sin nada para avisar: duerme', () => expect(state(120, 5 * H, {}, at(10, 2)).mood).toBe('sleepy'));
  it('la primera vez saluda y pide la primera glucemia', () => {
    const s = state(null);
    expect(s.mood).toBe('waiting');
    expect(s.message).toMatch(/primera glucemia/);
  });
});

describe('festejos', () => {
  it('festeja cuando hoy vas 70% o más en rango (con 3 mediciones o más)', () => {
    const recent = [120, 140, 200, 110].map((v, i) => ({ valueMgdl: v, ts: at(9, 8 + i * 2) }));
    expect(todayInRangePct(recent, 80, 180, now)).toBe(75);
    const s = state(110, 5 * MIN, { recent });
    expect(s.mood).toBe('proud');
    expect(s.message).toMatch(/75%/);
  });

  it('cuenta los días seguidos midiéndote (si hoy todavía no mediste, cuenta hasta ayer)', () => {
    expect(measuringStreak([at(9, 8), at(8, 9), at(7, 22), at(5, 10)], now)).toBe(3);
    expect(measuringStreak([at(8, 9), at(7, 22)], now)).toBe(2);
    expect(measuringStreak([at(6, 9)], now)).toBe(0);
  });

  it('con menos de 3 mediciones hoy no calcula el %', () => {
    expect(todayInRangePct([{ valueMgdl: 100, ts: at(9, 8) }], 80, 180, now)).toBeNull();
  });
});

describe('la mascota firma los recordatorios', () => {
  it('cambia el título y mantiene el sentido', () => {
    expect(mascotTitle('basal', '💉 Insulina basal', 'Gota')).toBe('Gota: ¡hora de la basal!');
    expect(mascotTitle('basal', '💉 ¿Ya te pusiste la basal?', 'Gota')).toBe('Gota: ¿ya te pusiste la basal?');
    expect(mascotTitle('pre_meal', '🍽 Se acerca el almuerzo', 'Medi')).toBe('Medi: se acerca el almuerzo');
    expect(mascotTitle('hypo_recheck', '⚠️ Volvé a medir', 'Pluma')).toBe('⚠️ Pluma: volvé a medir');
    expect(mascotTitle('no_glucose', 'x', 'Gota')).toBe('Gota te extraña');
  });

  it('los saludos diarios no dan consejos de dosis', () => {
    for (const m of GREETING_MSGS) expect(m).not.toMatch(FORBIDDEN_WHEN_LOW);
  });
});

describe('saludo diario', () => {
  const g = { enabled: true, timeOfDayMin: 8 * 60 + 30 };
  it('saluda todos los días a la hora elegida, con frases que cambian', () => {
    const plan = planGreetings(g, [], now, 'Gota', 3);
    expect(plan.map((p) => p.fireAt)).toEqual([at(10, 8, 30), at(11, 8, 30), at(12, 8, 30)]);
    expect(plan[0].title).toBe('Gota te saluda');
    expect(plan[0].body).not.toBe(plan[1].body);
  });
  it('apagado no saluda', () => expect(planGreetings({ ...g, enabled: false }, [], now, 'Gota')).toEqual([]));
  it('si ya mediste esa mañana, no saluda', () => {
    const early = new Date(2026, 11, 9, 6, 0).getTime();
    expect(planGreetings(g, [at(9, 7)], early, 'Gota', 0)).toEqual([]);
  });
});

describe('la mascota en todas las pantallas', () => {
  it('da un consejo según la pantalla', () => {
    expect(screenTip('/insulina/nueva', 0)).toMatch(/zonas/);
    expect(screenTip('/algo-raro', 0)).toBeTruthy();
  });
  it('con glucemia baja, al tocarla en cualquier pantalla (incluso el bolo) dice lo de seguridad', () => {
    for (const path of ['/voy-a-comer/bolo', '/insulina/nueva', '/alimentos', '/ajustes']) {
      for (let seed = 0; seed < 6; seed++) {
        const m = tapMessage(state(55, 5 * MIN), path, seed);
        expect(m).toMatch(/azúcar/);
        expect(m).not.toMatch(FORBIDDEN_WHEN_LOW);
      }
    }
  });
  it('con todo tranquilo, el consejo de la pantalla', () => {
    expect(tapMessage(state(120), '/insulina/nueva', 0)).toMatch(/zonas/);
  });
});
