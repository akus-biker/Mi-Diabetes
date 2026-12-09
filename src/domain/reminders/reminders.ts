/**
 * Planificación de recordatorios (lógica pura, sin notificaciones reales).
 * El servicio de notificaciones toma estos planes y los agenda en el celular.
 */

export interface BasalReminder {
  id: string;
  enabled: boolean;
  /** Minuto del día (0–1439) en hora local. */
  timeOfDayMin: number;
  /** Días de la semana: bit 0 = domingo … bit 6 = sábado. 127 = todos. */
  daysMask: number;
  /** Si no registraste la basal, vuelve a avisar a los X minutos. null = no insiste. */
  nagAfterMin: number | null;
}

export interface FollowUpSettings {
  postBolusEnabled: boolean;
  /** Minutos después del bolo para medir (por defecto 120). */
  postBolusMin: number;
  hypoEnabled: boolean;
  /** Minutos después de una hipo para volver a medir (por defecto 15). */
  hypoMin: number;
}

export type PlannedKind = 'basal' | 'post_bolus' | 'hypo_recheck' | 'pre_meal' | 'no_glucose' | 'greeting';

/** Recordatorio "antes de comer": misma forma que el de basal, sin segundo aviso. */
export type PreMealReminder = Omit<BasalReminder, 'nagAfterMin'>;

export interface NoGlucoseSettings {
  enabled: boolean;
  /** Avisa si pasaron estas horas sin cargar una glucemia. */
  hours: number;
}

/** Horario de silencio para el aviso de "no medís": de 23:00 a 07:00 no suena. */
export const QUIET_START_MIN = 23 * 60;
export const QUIET_END_MIN = 7 * 60;

export interface PlannedNotification {
  /** Identificador estable: sirve para cancelar o no duplicar. */
  id: string;
  kind: PlannedKind;
  fireAt: number;
  title: string;
  body: string;
  /** Pantalla a abrir al tocar la notificación. */
  url: string;
}

export const ALL_DAYS = 127;
export const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export const dayInMask = (mask: number, weekday: number) => (mask & (1 << weekday)) !== 0;

export function describeDays(mask: number): string {
  if ((mask & ALL_DAYS) === ALL_DAYS) return 'Todos los días';
  if (mask === 0) return 'Ningún día';
  return DAY_NAMES.filter((_, i) => dayInMask(mask, i)).join(', ');
}

/** "21:30" o "9:05" → minuto del día. null si está mal escrito. */
export function parseTimeOfDay(text: string): number | null {
  const m = /^\s*(\d{1,2})\s*[:.hH]\s*(\d{2})\s*$/.exec(text) ?? /^\s*(\d{1,2})\s*$/.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] !== undefined ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

const HOUR = 3600_000;

/**
 * Recordatorios de basal para los próximos `horizonDays` días.
 * Se agendan uno por uno (no "todos los días") para poder saltear el de hoy si ya
 * registraste la basal: si hay una dosis basal dentro de ±`skipWindowH` horas del
 * horario del recordatorio, ese día no se avisa.
 */
export function planBasalReminders(
  reminders: BasalReminder[],
  basalDoseTs: number[],
  nowMs: number,
  horizonDays = 14,
  skipWindowH = 8,
): PlannedNotification[] {
  const out: PlannedNotification[] = [];
  const start = new Date(nowMs);
  start.setHours(0, 0, 0, 0);
  for (const r of reminders) {
    if (!r.enabled) continue;
    for (let d = 0; d <= horizonDays; d++) {
      const day = new Date(start);
      day.setDate(start.getDate() + d);
      if (!dayInMask(r.daysMask, day.getDay())) continue;
      const at = new Date(day);
      at.setHours(Math.floor(r.timeOfDayMin / 60), r.timeOfDayMin % 60, 0, 0);
      const base = at.getTime();
      const taken = basalDoseTs.some((ts) => Math.abs(ts - base) <= skipWindowH * HOUR);
      if (taken) continue;
      const hhmm = formatHHMMLocal(at);
      if (base > nowMs) {
        out.push({
          id: `basal:${r.id}:${base}`,
          kind: 'basal',
          fireAt: base,
          title: '💉 Insulina basal',
          body: `Son las ${hhmm}: es la hora de tu basal. Tocá para registrarla.`,
          url: '/insulina/nueva?kind=basal',
        });
      }
      if (r.nagAfterMin !== null && r.nagAfterMin > 0) {
        const nag = base + r.nagAfterMin * 60_000;
        if (nag > nowMs) {
          out.push({
            id: `basal:${r.id}:${base}:nag`,
            kind: 'basal',
            fireAt: nag,
            title: '💉 ¿Ya te pusiste la basal?',
            body: `No registraste la basal de las ${hhmm}. Si ya te la pusiste, registrala para que no te vuelva a avisar.`,
            url: '/insulina/nueva?kind=basal',
          });
        }
      }
    }
  }
  return out.sort((a, b) => a.fireAt - b.fireAt);
}

export interface PendingNotification {
  id: string;
  kind: PlannedKind;
  fireAt: number;
}

export interface FollowUpPlan {
  cancel: string[];
  schedule: PlannedNotification[];
}

/**
 * Después de registrar insulina rápida: control de glucemia a las X horas.
 * Si había otro control post-bolo pendiente (ej. te pusiste más para el postre),
 * se reemplaza por uno solo, contado desde el último bolo.
 */
export function planAfterRapidDose(
  dose: { id: string; ts: number },
  settings: FollowUpSettings,
  pending: PendingNotification[],
  nowMs: number,
): FollowUpPlan {
  if (!settings.postBolusEnabled) return { cancel: [], schedule: [] };
  const fireAt = dose.ts + settings.postBolusMin * 60_000;
  const cancel = pending.filter((p) => p.kind === 'post_bolus').map((p) => p.id);
  if (fireAt <= nowMs) return { cancel, schedule: [] };
  return {
    cancel,
    schedule: [{
      id: `post_bolus:${dose.id}`,
      kind: 'post_bolus',
      fireAt,
      title: '🩸 Control después del bolo',
      body: `Pasaron ${humanMinutes(settings.postBolusMin)} desde tu bolo: medite la glucemia.`,
      url: '/glucemia/nueva',
    }],
  };
}

/**
 * Después de registrar una glucemia:
 * - si medís, los avisos de "volvé a medir" por hipo pendientes ya no hacen falta;
 * - si el control post-bolo iba a sonar en los próximos 45 min, también se cancela;
 * - si es una hipo, se agenda el control a los X minutos.
 */
export function planAfterGlucose(
  reading: { id: string; ts: number; valueMgdl: number },
  hypoThresholdMgdl: number,
  settings: FollowUpSettings,
  pending: PendingNotification[],
  nowMs: number,
): FollowUpPlan {
  const cancel = pending
    .filter((p) => p.kind === 'hypo_recheck' || (p.kind === 'post_bolus' && p.fireAt - nowMs <= 45 * 60_000))
    .map((p) => p.id);
  const schedule: PlannedNotification[] = [];
  if (settings.hypoEnabled && reading.valueMgdl < hypoThresholdMgdl) {
    const fireAt = reading.ts + settings.hypoMin * 60_000;
    if (fireAt > nowMs) {
      schedule.push({
        id: `hypo_recheck:${reading.id}`,
        kind: 'hypo_recheck',
        fireAt,
        title: '⚠️ Volvé a medir',
        body: `Pasaron ${humanMinutes(settings.hypoMin)} desde la hipo. Medite de nuevo; si seguís bajo, repetí los 15 g de azúcar.`,
        url: '/glucemia/nueva',
      });
    }
  }
  return { cancel, schedule };
}

export function validateFollowUps(s: FollowUpSettings): string | null {
  if (!Number.isInteger(s.postBolusMin) || s.postBolusMin < 60 || s.postBolusMin > 300) {
    return 'El control después del bolo tiene que ser entre 60 y 300 minutos.';
  }
  if (!Number.isInteger(s.hypoMin) || s.hypoMin < 10 || s.hypoMin > 30) {
    return 'El control después de una hipo tiene que ser entre 10 y 30 minutos.';
  }
  return null;
}

export function validateBasalReminder(r: Pick<BasalReminder, 'timeOfDayMin' | 'daysMask' | 'nagAfterMin'>): string | null {
  if (!Number.isInteger(r.timeOfDayMin) || r.timeOfDayMin < 0 || r.timeOfDayMin >= 1440) return 'Hora inválida.';
  if ((r.daysMask & ALL_DAYS) === 0) return 'Elegí al menos un día.';
  if (r.nagAfterMin !== null && (r.nagAfterMin < 10 || r.nagAfterMin > 180)) {
    return 'El segundo aviso tiene que ser entre 10 y 180 minutos después.';
  }
  return null;
}

/**
 * Recordatorios "antes de comer" de los próximos `horizonDays` días.
 * Si ya registraste una comida en las 2 horas antes del horario (o hasta 1 h después),
 * ese día no avisa. `mealName` devuelve el nombre de la comida para ese horario (ej. "el almuerzo").
 */
export function planPreMealReminders(
  reminders: PreMealReminder[],
  mealTs: number[],
  nowMs: number,
  mealName: (minuteOfDay: number) => string | null = () => null,
  horizonDays = 14,
): PlannedNotification[] {
  const out: PlannedNotification[] = [];
  const start = new Date(nowMs);
  start.setHours(0, 0, 0, 0);
  for (const r of reminders) {
    if (!r.enabled) continue;
    for (let d = 0; d <= horizonDays; d++) {
      const at = new Date(start);
      at.setDate(start.getDate() + d);
      if (!dayInMask(r.daysMask, at.getDay())) continue;
      at.setHours(Math.floor(r.timeOfDayMin / 60), r.timeOfDayMin % 60, 0, 0);
      const base = at.getTime();
      if (base <= nowMs) continue;
      if (mealTs.some((ts) => ts >= base - 2 * HOUR && ts <= base + HOUR)) continue;
      const name = mealName(r.timeOfDayMin);
      out.push({
        id: `pre_meal:${r.id}:${base}`,
        kind: 'pre_meal',
        fireAt: base,
        title: name ? `🍽 Se acerca ${name}` : '🍽 ¿Vas a comer?',
        body: 'Antes de comer, medite la glucemia y calculá el bolo con "Voy a comer".',
        url: '/voy-a-comer/carbos',
      });
    }
  }
  return out.sort((a, b) => a.fireAt - b.fireAt);
}

/** true si el minuto del día cae en el horario de silencio (23:00 a 07:00). */
export const isQuietMinute = (minute: number) => minute >= QUIET_START_MIN || minute < QUIET_END_MIN;

/**
 * Aviso "hace X horas que no medís": uno solo, a las `hours` horas de la última glucemia.
 * Si cae de noche (23 a 7) se corre a las 7:00. Si ya pasó (por ej. abriste la app tarde),
 * no se agenda: el aviso lo ves en la pantalla de inicio.
 */
export function planNoGlucoseAlert(
  lastGlucoseTs: number | null,
  s: NoGlucoseSettings,
  nowMs: number,
): PlannedNotification | null {
  if (!s.enabled || lastGlucoseTs === null) return null;
  const at = new Date(lastGlucoseTs + s.hours * HOUR);
  const minute = at.getHours() * 60 + at.getMinutes();
  if (isQuietMinute(minute)) {
    if (minute >= QUIET_START_MIN) at.setDate(at.getDate() + 1);
    at.setHours(QUIET_END_MIN / 60, 0, 0, 0);
  }
  const fireAt = at.getTime();
  if (fireAt <= nowMs) return null;
  const h = Math.floor((fireAt - lastGlucoseTs) / HOUR);
  return {
    id: 'no_glucose',
    kind: 'no_glucose',
    fireAt,
    title: '🩸 Hace rato que no medís',
    body: `Hace ${h} horas que no cargás una glucemia. Tocá para medir.`,
    url: '/glucemia/nueva',
  };
}

/** Para la pantalla de inicio: horas sin medir si ya superaste el límite, si no null. */
export function hoursWithoutGlucose(lastGlucoseTs: number | null, s: NoGlucoseSettings, nowMs: number): number | null {
  if (!s.enabled || lastGlucoseTs === null) return null;
  const h = (nowMs - lastGlucoseTs) / HOUR;
  return h >= s.hours ? Math.floor(h) : null;
}

export const NO_GLUCOSE_HOURS = [4, 6, 8, 12];

export function validateNoGlucose(s: NoGlucoseSettings): string | null {
  if (!Number.isInteger(s.hours) || s.hours < 2 || s.hours > 24) return 'El aviso tiene que ser entre 2 y 24 horas.';
  return null;
}

function humanMinutes(min: number): string {
  if (min < 60) return `${min} minutos`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  const hs = h === 1 ? '1 hora' : `${h} horas`;
  return m ? `${hs} y ${m} minutos` : hs;
}

function formatHHMMLocal(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
