/**
 * Lee el texto de una foto de la tabla nutricional (lo que devuelve el OCR) y trata de
 * sacar la porción, los carbohidratos, los azúcares y la fibra.
 *
 * Las etiquetas argentinas varían mucho (por porción, cada 100 g, o las dos columnas;
 * "Carbohidratos", "Hidratos de carbono", "Glúcidos"...) y el OCR se equivoca. Por eso
 * esto es una AYUDA: el resultado siempre va a un formulario que la persona revisa
 * y confirma antes de guardar.
 */

export type LabelBasis = 'serving' | '100g';

export interface LabelReading {
  /** Si los números leídos son por porción o cada 100 g. */
  basis: LabelBasis;
  servingG: number | null;
  servingLabel: string | null;
  carbs: number | null;
  sugars: number | null;
  fiber: number | null;
  /** Cosas a revisar con más cuidado. */
  warnings: string[];
  /** El texto tal como se leyó, para mostrarlo. */
  lines: string[];
}

type Unit = 'g' | 'mg' | 'ml' | 'kcal' | 'kj' | '%' | null;
interface NumToken { value: number; unit: Unit; index: number }

/** Sin tildes, minúscula, y arreglos típicos del OCR ("O g" → "0 g"). */
export function normalizeOcrLine(s: string): string {
  return s
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[|]/g, ' ')
    .replace(/(^|[\s(])[o](?=\s?(g|gr)\b)/g, '$10')
    .replace(/(\d)\s*[o](?=\s?(g|gr)\b)/g, '$10')
    .replace(/(\d)\s*[,.]\s*(\d)/g, '$1,$2')
    .replace(/\s+/g, ' ')
    .trim();
}

const NUM_RE = /(\d+(?:,\d+)?)\s*(kcal|kj|mcg|mg|gr|g|ml|%)?(?![a-z])/g;

function numbers(norm: string, from = 0): NumToken[] {
  const out: NumToken[] = [];
  const re = new RegExp(NUM_RE);
  re.lastIndex = from;
  let m: RegExpExecArray | null;
  while ((m = re.exec(norm))) {
    const raw = m[2] ?? null;
    const unit: Unit = raw === 'gr' ? 'g' : raw === 'mcg' ? 'mg' : (raw as Unit);
    out.push({ value: Number(m[1].replace(',', '.')), unit, index: m.index });
  }
  return out;
}

/** Valores en gramos de una fila (ignora %VD, kcal, mg). */
function gramValues(norm: string, from: number): number[] {
  const toks = numbers(norm, from);
  const withG = toks.filter((t) => t.unit === 'g');
  if (withG.length > 0) return withG.map((t) => t.value);
  // "Carbohidratos 20 7" → el primero es el valor y el segundo el %VD.
  const bare = toks.filter((t) => t.unit === null);
  return bare.length > 0 ? [bare[0].value] : [];
}

const ROWS = {
  carbs: /(carbo\s?hidrat|hidratos?\s+de\s+carbono|glucidos)/,
  sugars: /azucar/,
  fiber: /fibra/,
} as const;
type RowKey = keyof typeof ROWS;

function matchRow(norm: string, key: RowKey): RegExpExecArray | null {
  const m = ROWS[key].exec(norm);
  if (!m) return null;
  if (key === 'sugars' && /(anadid|agregad)/.test(norm)) return null; // queremos los totales
  if (key === 'carbs' && /azucar/.test(norm) && m.index > norm.indexOf('azucar')) return null;
  return m;
}

const SERVING_RE = /porcion/;
const HEADER_100_RE = /(por|cada|en|x|c\/)?\s*100\s*(g|gr|ml)\b/;
const PER_SERVING_RE = /(por|x)\s+porcion|cantidad\s+por\s+porcion/;

function isValueLine(norm: string): boolean {
  return /^[<≤]?\s*\d/.test(norm);
}

export function parseNutritionLabel(blocks: string[]): LabelReading {
  const blockLines = blocks.map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean));
  const lines = blockLines.flat();
  const norms = lines.map(normalizeOcrLine);
  const warnings: string[] = [];

  // ---- Porción ----
  let servingG: number | null = null;
  let servingLabel: string | null = null;
  for (let i = 0; i < norms.length; i++) {
    const n = norms[i];
    if (!SERVING_RE.test(n) || PER_SERVING_RE.test(n)) continue;
    const tok = numbers(n.slice(n.search(SERVING_RE))).find((t) => (t.unit === 'g' || t.unit === 'ml') && t.value > 0 && t.value <= 2000);
    if (tok) {
      servingG = tok.value;
      if (tok.unit === 'ml') warnings.push('La porción está en ml: la tomé como gramos (para bebidas es casi igual).');
      const paren = /\(([^)]*[a-z][^)]*)\)/i.exec(lines[i])?.[1]?.trim();
      const unit = tok.unit === 'ml' ? 'ml' : 'g';
      servingLabel = paren && !/^\d+([.,]\d+)?\s*(g|gr|ml)$/i.test(paren)
        ? `${paren} (${servingG} ${unit})`
        : `1 porción (${servingG} ${unit})`;
      break;
    }
  }

  // ---- Encabezado: ¿cada 100 g, por porción, o las dos columnas? ----
  const isServingLine = (n: string) => /^porcion\b/.test(n);
  const hasHeader100 = norms.some((n) => HEADER_100_RE.test(n) && !isServingLine(n));
  const hasPerServing = norms.some((n) => PER_SERVING_RE.test(n));
  // Orden de columnas si un mismo encabezado nombra las dos.
  let first100: boolean | null = null;
  const both = norms.find((n) => /100\s*(g|gr|ml)\b/.test(n) && /porcion/.test(n) && !isServingLine(n));
  if (both) first100 = both.search(/100\s*(g|gr|ml)\b/) < both.search(/porcion/);

  // ---- Filas ----
  const found: Record<RowKey, number[] | null> = { carbs: null, sugars: null, fiber: null };
  let byColumn = false;

  for (const key of Object.keys(ROWS) as RowKey[]) {
    for (let bi = 0; bi < blockLines.length && !found[key]; bi++) {
      for (let li = 0; li < blockLines[bi].length; li++) {
        const norm = normalizeOcrLine(blockLines[bi][li]);
        const m = matchRow(norm, key);
        if (!m) continue;
        const vals = gramValues(norm, m.index + m[0].length);
        if (vals.length > 0) {
          found[key] = vals;
          break;
        }
        // La fila sin número: probablemente el OCR leyó la tabla por columnas.
        const col = valueFromColumn(blockLines, bi, li);
        if (col) {
          found[key] = col;
          byColumn = true;
          break;
        }
      }
    }
  }
  if (byColumn) warnings.push('Algunos números los acomodé por columna: revisalos bien.');

  // ---- Decidir la base y elegir el valor de cada fila ----
  const twoCols = (Object.values(found) as (number[] | null)[]).some((v) => v && v.length >= 2);
  let basis: LabelBasis;
  let pickIdx = 0;
  if (twoCols) {
    // Hay columna "cada 100 g" y "por porción": nos quedamos con la de 100 g (más precisa).
    basis = '100g';
    let is100First = first100;
    if (is100First === null) {
      const c = found.carbs;
      if (c && c.length >= 2 && servingG) {
        // La columna de 100 g es la que, dividida por la otra, da 100 / porción.
        const want = 100 / servingG;
        const r01 = c[1] > 0 ? c[0] / c[1] : Infinity;
        const r10 = c[0] > 0 ? c[1] / c[0] : Infinity;
        is100First = Math.abs(Math.log(r01 / want)) <= Math.abs(Math.log(r10 / want));
      } else {
        is100First = true;
        warnings.push('Hay dos columnas y no supe cuál es "cada 100 g": revisalo.');
      }
    }
    pickIdx = is100First ? 0 : 1;
  } else if (hasHeader100 && !hasPerServing) {
    basis = '100g';
  } else {
    basis = 'serving';
    if (hasHeader100 && hasPerServing) warnings.push('No quedó claro si es por porción o cada 100 g: fijate.');
  }

  const pick = (v: number[] | null): number | null => {
    if (!v || v.length === 0) return null;
    return v.length >= 2 ? v[pickIdx] : v[0];
  };

  let carbs = pick(found.carbs);
  let sugars = pick(found.sugars);
  let fiber = pick(found.fiber);

  // ---- Controles de sentido común ----
  const max = basis === '100g' ? 100 : servingG ?? 2000;
  const sane = (v: number | null, label: string) => {
    if (v === null) return null;
    if (v < 0 || v > max) {
      warnings.push(`Los ${label} leídos (${v}) no tienen sentido: cargalos a mano.`);
      return null;
    }
    return v;
  };
  carbs = sane(carbs, 'carbohidratos');
  sugars = sane(sugars, 'azúcares');
  fiber = sane(fiber, 'fibra');
  if (carbs !== null && sugars !== null && sugars > carbs) {
    warnings.push('Los azúcares dieron más que los carbohidratos: revisá los dos.');
    sugars = null;
  }
  if (carbs === null) warnings.push('No encontré los carbohidratos. Cargalos a mano.');
  if (basis === 'serving' && servingG === null) warnings.push('No encontré de cuántos gramos es la porción.');

  return { basis, servingG, servingLabel, carbs, sugars, fiber, warnings, lines };
}

/**
 * Cuando el OCR separa la tabla en un bloque de nombres y otro de números,
 * busca el bloque de números con la misma cantidad de renglones y toma el mismo renglón.
 */
function valueFromColumn(blockLines: string[][], bi: number, li: number): number[] | null {
  const labels = blockLines[bi];
  const candidates = blockLines
    .map((lines, i) => ({ i, lines, norms: lines.map(normalizeOcrLine) }))
    .filter((b) => b.i !== bi && b.lines.length > li)
    .filter((b) => b.norms.filter(isValueLine).length / b.norms.length >= 0.6)
    .sort((a, b) => {
      const sameA = a.lines.length === labels.length ? 0 : 1;
      const sameB = b.lines.length === labels.length ? 0 : 1;
      return sameA - sameB || Math.abs(a.i - bi) - Math.abs(b.i - bi);
    });
  for (const c of candidates) {
    // Si la columna tiene menos renglones, solo confiamos cuando coincide la cantidad.
    if (c.lines.length !== labels.length) continue;
    const vals = gramValues(c.norms[li], 0);
    if (vals.length > 0) return vals;
  }
  return null;
}
