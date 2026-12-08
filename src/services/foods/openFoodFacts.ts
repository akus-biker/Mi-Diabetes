import { mapOffProduct, offProductUrl, type OffFood } from '../../domain/foods/openFoodFacts';

export type OffLookup =
  | { kind: 'found'; food: OffFood }
  | { kind: 'not_found' }
  | { kind: 'offline' };

/**
 * Busca un código en Open Food Facts. Nunca tira error: sin internet devuelve 'offline'.
 * Solo se manda el código de barras, ningún dato personal.
 */
export async function lookupOpenFoodFacts(barcode: string, timeoutMs = 8000): Promise<OffLookup> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(offProductUrl(barcode), {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'MiDiabetes/0.1 (app personal, Android)', Accept: 'application/json' },
    });
    if (res.status === 404) return { kind: 'not_found' };
    if (!res.ok) return { kind: 'offline' };
    const food = mapOffProduct(barcode, await res.json());
    return food ? { kind: 'found', food } : { kind: 'not_found' };
  } catch {
    return { kind: 'offline' };
  } finally {
    clearTimeout(timer);
  }
}
