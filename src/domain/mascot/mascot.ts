/**
 * La mascota (lógica pura, con tests): qué cara pone y qué te dice según tu glucemia.
 *
 * REGLA DE SEGURIDAD: con glucemia baja la mascota NUNCA habla de insulina, bolo,
 * corrección ni dosis. Solo pide azúcar (o comer algo) y volver a medir.
 * Los tests de mascot.test.ts revisan todos los mensajes de "preocupada" para que esto se cumpla.
 */

import type { PlannedNotification } from '../reminders/reminders';

export type MascotKind = 'gota' | 'pluma' | 'medi';

export const MASCOT_NAMES: Record<MascotKind, string> = { gota: 'Gota', pluma: 'Pluma', medi: 'Medi' };
export const MASCOT_DESCRIPTIONS: Record<MascotKind, string> = {
  gota: 'Gotita de sangre',
  pluma: 'Lapicera de insulina',
  medi: 'Glucómetro',
};

/**
 * - happy: en rango. - proud: en rango y además viene una buena racha (festeja).
 * - tired: alta. - worried: baja o hipo. - waiting: hace rato que no medís (o nunca).
 * - sleepy: de noche, sin nada para avisar.
 */
export type MascotMood = 'happy' | 'proud' | 'tired' | 'worried' | 'waiting' | 'sleepy';

export interface MascotInput {
  /** Última glucemia (o null si nunca cargaste). */
  last: { valueMgdl: number; ts: number } | null;
  hypo: number;
  hyper: number;
  rangeLow: number;
  rangeHigh: number;
  /** Horarios (ts) de las glucemias de los últimos días, para rachas y % en rango. */
  recent: { valueMgdl: number; ts: number }[];
  nowMs: number;
}

export interface MascotState {
  mood: MascotMood;
  /** Frase corta que dice la mascota. */
  message: string;
  /** Si la frase lleva un botón, a dónde va. */
  action?: { label: string; url: string };
}

const HOUR = 3600_000;
/** Una glucemia sirve para la cara de la mascota durante 3 horas. */
export const FRESH_MS = 3 * HOUR;
/** Una hipo sin una medición nueva la mantiene preocupada 2 horas (después pasa a "medite"). */
const HYPO_WATCH_MS = 2 * HOUR;

/** Palabras que la mascota no puede decir con glucemia baja. */
export const FORBIDDEN_WHEN_LOW = /insulin|bolo|correc|dosis|unidad|lapicera|inyect|pinch|aplic/i;

function pick<T>(list: readonly T[], seed: number): T {
  return list[Math.abs(seed) % list.length];
}

function greeting(hour: number): string {
  if (hour >= 5 && hour < 13) return '¡Buen día!';
  if (hour >= 13 && hour < 20) return '¡Buenas tardes!';
  return '¡Buenas noches!';
}

/** Días seguidos (hasta hoy, o hasta ayer si hoy todavía no mediste) con al menos una medición. */
export function measuringStreak(ts: number[], nowMs: number): number {
  const dayKey = (t: number) => {
    const d = new Date(t);
    return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
  };
  const days = new Set(ts.filter((t) => t <= nowMs).map(dayKey));
  const cursor = new Date(nowMs);
  cursor.setHours(12, 0, 0, 0);
  if (!days.has(dayKey(cursor.getTime()))) cursor.setDate(cursor.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(cursor.getTime()))) {
    n++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return n;
}

/** % de las mediciones de hoy que están en rango (null si hoy hay menos de 3). */
export function todayInRangePct(readings: MascotInput['recent'], low: number, high: number, nowMs: number): number | null {
  const midnight = new Date(nowMs);
  midnight.setHours(0, 0, 0, 0);
  const today = readings.filter((r) => r.ts >= midnight.getTime() && r.ts <= nowMs);
  if (today.length < 3) return null;
  return Math.round((today.filter((r) => r.valueMgdl >= low && r.valueMgdl <= high).length / today.length) * 100);
}

const HYPO_MSGS = [
  '¡Ojo, estás en hipo! Primero el azúcar rápida, después volvemos a medir.',
  '¡Estás bajo! Tomá 15 g de azúcar rápida y medite de nuevo en 15 minutos.',
  'Hipo a la vista. Azúcar rápida ya, y en 15 minutos medimos otra vez.',
] as const;
const LOW_MSGS = [
  'Estás un poquito bajo. Si te sentís mal, comé algo y volvé a medir.',
  'Vas cerca del límite de abajo. Ojo con el ejercicio y volvé a medir en un rato.',
] as const;
const HYPO_RECHECK_MSGS = [
  'La última fue una hipo. Medite de nuevo para ver cómo seguís.',
] as const;
const HIGH_MSGS = [
  'Estás alto. Tomá agua y, si vas a corregir, usá la calculadora así tiene en cuenta la insulina activa.',
  'Subimos un poco. Agua, y si te toca corrección, que la calcule la app.',
] as const;
const VERY_HIGH_MSGS = [
  'Estás muy alto. Tomá agua, revisá cetonas si te lo indicó tu médico y seguí sus indicaciones.',
] as const;
const HAPPY_MSGS = [
  '¡Bien ahí! Seguís en rango.',
  'En rango. ¡Así da gusto!',
  '¡Vamos! Todo en orden por ahora.',
  'Glucemia en rango. Seguí así.',
] as const;
const WAITING_MSGS = [
  'Hace rato que no medimos. ¿Vemos cómo andás?',
  'Te extraño un poco. ¿Una medición rápida?',
  '¿Cómo andás? Cargá una glucemia y te cuento.',
] as const;
const FIRST_MSG = '¡Hola! Soy tu compañía para cuidarte. Cargá tu primera glucemia y arrancamos.';
const SLEEPY_MSGS = ['Zzz… si te despertás con síntomas, medite.', 'Hora de descansar. Mañana seguimos.'] as const;

/** Qué cara pone y qué dice la mascota. Lo primero siempre es la seguridad (bajas). */
export function mascotState(input: MascotInput): MascotState {
  const { last, hypo, hyper, rangeLow, rangeHigh, recent, nowMs } = input;
  const now = new Date(nowMs);
  const hour = now.getHours();
  const seed = Math.floor(nowMs / HOUR);
  const night = hour >= 23 || hour < 6;
  const measure = { label: 'Medir ahora', url: '/glucemia/nueva' };

  if (!last) return { mood: 'waiting', message: FIRST_MSG, action: measure };

  const age = nowMs - last.ts;
  const v = last.valueMgdl;

  // 1) Bajas: siempre primero, aunque sea de noche.
  if (v < hypo && age <= HYPO_WATCH_MS) {
    return age >= 15 * 60_000
      ? { mood: 'worried', message: pick(HYPO_RECHECK_MSGS, seed), action: measure }
      : { mood: 'worried', message: pick(HYPO_MSGS, seed) };
  }
  if (age <= FRESH_MS) {
    if (v < rangeLow) return { mood: 'worried', message: pick(LOW_MSGS, seed) };
    if (v > hyper) return { mood: 'tired', message: pick(VERY_HIGH_MSGS, seed) };
    if (v > rangeHigh) return { mood: 'tired', message: pick(HIGH_MSGS, seed) };

    // 2) En rango: ¿festejamos algo?
    const streak = measuringStreak(recent.map((r) => r.ts), nowMs);
    const pct = todayInRangePct(recent, rangeLow, rangeHigh, nowMs);
    if (pct !== null && pct >= 70) {
      return { mood: 'proud', message: `¡Hoy vas ${pct}% en rango! Sos un crack.` };
    }
    if (streak >= 3 && seed % 2 === 0) {
      return { mood: 'proud', message: `¡${streak} días seguidos midiéndote! Seguí así.` };
    }
    return { mood: 'happy', message: pick(HAPPY_MSGS, seed) };
  }

  // 3) Hace rato que no medís.
  if (night) return { mood: 'sleepy', message: pick(SLEEPY_MSGS, seed) };
  return { mood: 'waiting', message: `${greeting(hour)} ${pick(WAITING_MSGS, seed)}`, action: measure };
}

/** Lo que dice la mascota recién después de guardar una glucemia (un globito que dura unos segundos). */
export function reactionToNewReading(v: number, hypo: number, rangeLow: number, rangeHigh: number, hyper: number): {
  mood: MascotMood; message: string;
} {
  if (v < hypo) return { mood: 'worried', message: 'Hipo: primero 15 g de azúcar rápida y en 15 minutos medimos de nuevo.' };
  if (v < rangeLow) return { mood: 'worried', message: 'Un poquito bajo. Si te sentís mal, comé algo y volvé a medir.' };
  if (v > hyper) return { mood: 'tired', message: 'Muy alto. Tomá agua y seguí las indicaciones de tu médico.' };
  if (v > rangeHigh) return { mood: 'tired', message: 'Algo alto. Tomá agua; si vas a corregir, usá la calculadora.' };
  return { mood: 'proud', message: '¡En rango! Bien ahí por medirte.' };
}

/**
 * La mascota "firma" los recordatorios: cambia el título, el texto (lo importante) queda igual.
 * Ej.: "💉 Insulina basal" → "Gota: ¡hora de la basal!".
 */
export function mascotTitle(kind: string, title: string, name: string): string {
  switch (kind) {
    case 'basal':
      return title.includes('¿') ? `${name}: ¿ya te pusiste la basal?` : `${name}: ¡hora de la basal!`;
    case 'post_bolus':
      return `${name}: ¿medimos cómo vas?`;
    case 'hypo_recheck':
      return `⚠️ ${name}: volvé a medir`;
    case 'pre_meal':
    {
      const rest = title.replace(/^\S+\s/, '');
      return `${name}: ${rest.charAt(0).toLowerCase()}${rest.slice(1)}`;
    }
    case 'no_glucose':
      return `${name} te extraña`;
    case 'greeting':
      return `${name} te saluda`;
    default:
      return title;
  }
}

/** Saludo diario de la mascota (solo motivación, nunca consejos de dosis). */
export const GREETING_MSGS = [
  '¡Buen día! ¿Arrancamos con una medición?',
  '¡Arriba! Un día nuevo para cuidarnos.',
  '¡Buen día! Acordate de medirte antes del desayuno.',
  'Hoy también vamos juntos. ¿Medimos?',
  '¡Buen día! Tomá agua y arrancamos.',
  '¡Hola! Un control y salimos a la cancha.',
  '¡Buen día! Cada medición cuenta.',
] as const;

export interface GreetingSettings {
  enabled: boolean;
  /** Minuto del día (0–1439). */
  timeOfDayMin: number;
}

export const DEFAULT_GREETING: GreetingSettings = { enabled: true, timeOfDayMin: 8 * 60 + 30 };

/**
 * Saludos diarios de la mascota (14 días adelante, una frase distinta cada día).
 * Si ese día ya mediste en las 3 horas anteriores al saludo, no saluda (no hace falta).
 */
export function planGreetings(
  s: GreetingSettings, glucoseTs: number[], nowMs: number, name: string, horizonDays = 14,
): PlannedNotification[] {
  if (!s.enabled) return [];
  const out: PlannedNotification[] = [];
  const start = new Date(nowMs);
  start.setHours(0, 0, 0, 0);
  for (let d = 0; d <= horizonDays; d++) {
    const at = new Date(start);
    at.setDate(start.getDate() + d);
    at.setHours(Math.floor(s.timeOfDayMin / 60), s.timeOfDayMin % 60, 0, 0);
    const fireAt = at.getTime();
    if (fireAt <= nowMs) continue;
    if (glucoseTs.some((ts) => ts >= fireAt - 3 * HOUR && ts <= fireAt)) continue;
    const dayNumber = Math.floor(fireAt / (24 * HOUR));
    out.push({
      id: `greeting:${fireAt}`,
      kind: 'greeting',
      fireAt,
      title: `${name} te saluda`,
      body: pick(GREETING_MSGS, dayNumber),
      url: '/',
    });
  }
  return out;
}

/**
 * Consejito que da la mascota en cada pantalla al tocarla (cuando está todo tranquilo).
 * Con glucemia baja o alta se muestra su mensaje de seguridad en lugar de esto.
 */
const SCREEN_TIPS: [RegExp, readonly string[]][] = [
  [/^\/glucemia/, ['Anotá el momento (ayunas, antes de comer…): me ayuda a entenderte.', '¡Cada medición cuenta!']],
  [/^\/voy-a-comer/, ['Contá bien los carbos y la calculadora hace el resto.', 'Si dudás de una porción, mejor pesala.']],
  [/^\/insulina/, ['Rotá las zonas: tu piel te lo agradece.', 'Registrar cada dosis me ayuda a calcular la insulina activa.']],
  [/^\/alimentos/, ['¿Sabías que podés escanear el código de barras?', 'Guardá tus comidas de siempre y cargarlas es un toque.']],
  [/^\/reportes/, ['Mirá la tendencia, no un número suelto.', 'Podés armar un PDF para llevarle a tu médico.']],
  [/^\/historial/, ['Tocá un registro para corregirlo o borrarlo.']],
  [/^\/registro/, ['Corregí con calma: los datos buenos ayudan a decidir mejor.']],
  [/^\/perfil/, ['Estos valores los define tu médico. Yo solo hago las cuentas.']],
  [/^\/ajustes\/mascota/, ['¡Acá me podés cambiar el sonido y el saludo!']],
  [/^\/ajustes\/recordatorios/, ['Yo te aviso, vos te cuidás. ¡Trato hecho!']],
  [/^\/ajustes/, ['Desde Mascota me podés cambiar el sonido.', 'Hacé un backup de vez en cuando, por las dudas.']],
];
const FALLBACK_TIPS = ['¡Jaja, cosquillas!', '¡Estamos juntos en esto!', 'Vos podés.', 'Un día a la vez.'] as const;

export function screenTip(path: string, seed: number): string {
  for (const [re, tips] of SCREEN_TIPS) if (re.test(path)) return pick(tips, seed);
  return pick(FALLBACK_TIPS, seed);
}

/** Lo que dice al tocarla en cualquier pantalla: si hay algo importante (baja o alta), eso primero. */
export function tapMessage(state: MascotState, path: string, seed: number): string {
  if (state.mood === 'worried' || state.mood === 'tired') return state.message;
  return screenTip(path, seed);
}
