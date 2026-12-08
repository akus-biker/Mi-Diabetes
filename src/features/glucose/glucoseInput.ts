import { Alert } from 'react-native';
import { parseDecimal, toMgdl, validateGlucose, type GlucoseUnit } from '../../domain';
import { confirmAsync } from '../../ui/confirm';

/**
 * Convierte lo tipeado a mg/dL y valida el rango.
 * Devuelve { mgdl, confirmed } o null si es inválido o el usuario quiso corregir.
 */
export async function readGlucose(text: string, unit: GlucoseUnit): Promise<{ mgdl: number; confirmed: boolean } | null> {
  const n = parseDecimal(text);
  if (n === null) {
    Alert.alert('Falta la glucemia', 'Escribí el valor que te dio el glucómetro.');
    return null;
  }
  const mgdl = toMgdl(n, unit);
  const v = validateGlucose(mgdl);
  if (v.level === 'reject') {
    Alert.alert('Valor imposible', v.message ?? '');
    return null;
  }
  if (v.level === 'confirm') {
    const ok = await confirmAsync('Valor poco habitual', v.message ?? '');
    if (!ok) return null;
    return { mgdl, confirmed: true };
  }
  return { mgdl, confirmed: false };
}
