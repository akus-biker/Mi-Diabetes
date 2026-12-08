import type { InsulinKind } from '../types';
import type { ValidationResult } from '../validation/validation';

export interface PreviousDose {
  ts: number;
  kind: InsulinKind;
  units: number;
}

const HOUR = 3600_000;

/**
 * Controles antes de registrar una dosis a mano, para evitar duplicados o errores de tipeo.
 * Nunca bloquean (lo que te pusiste es lo que te pusiste): piden confirmación.
 */
export function checkManualDose(
  input: { kind: InsulinKind; units: number; ts: number },
  previous: PreviousDose[],
  maxBolusU: number | null,
): ValidationResult {
  const sameKind = previous
    .filter((d) => d.kind === input.kind && d.ts <= input.ts)
    .sort((a, b) => b.ts - a.ts);

  if (input.kind === 'basal') {
    const recent = sameKind.find((d) => input.ts - d.ts < 12 * HOUR);
    if (recent) {
      return {
        level: 'confirm',
        message: `Ya registraste ${fmt(recent.units)} U de basal ${hoursAgo(input.ts - recent.ts)}. ¿Seguro que es otra dosis?`,
      };
    }
    if (input.units > 80) return { level: 'confirm', message: `¿Seguro que son ${fmt(input.units)} U de basal?` };
    return { level: 'ok' };
  }

  const recent = sameKind.find((d) => input.ts - d.ts < 15 * 60_000);
  if (recent) {
    return {
      level: 'confirm',
      message: `Hace menos de 15 minutos registraste ${fmt(recent.units)} U de rápida. ¿Es otra dosis distinta?`,
    };
  }
  if (maxBolusU !== null && input.units > maxBolusU) {
    return {
      level: 'confirm',
      message: `${fmt(input.units)} U es más que tu dosis máxima (${fmt(maxBolusU)} U). ¿Es correcto?`,
    };
  }
  return { level: 'ok' };
}

const fmt = (u: number) => String(Math.round(u * 100) / 100).replace('.', ',');

function hoursAgo(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `hace ${h} h${m ? ` ${m} min` : ''}`;
}
