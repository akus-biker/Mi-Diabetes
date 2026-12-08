/**
 * Códigos de barras de productos (EAN-13, EAN-8, UPC-A, UPC-E).
 * El último dígito es de control: sirve para descartar lecturas falladas de la cámara.
 */

export function isValidBarcode(code: string): boolean {
  if (!/^\d+$/.test(code)) return false;
  // UPC-E (8 dígitos que empiezan con 0 o 1) tiene otro cálculo: lo aceptamos si EAN-8 no valida.
  if (![8, 12, 13, 14].includes(code.length)) return false;
  if (checksumOk(code)) return true;
  return code.length === 8 && upcEOk(code);
}

function checksumOk(code: string): boolean {
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  // Desde la derecha: pesos 3, 1, 3, 1...
  let sum = 0;
  digits.reverse().forEach((d, i) => {
    sum += d * (i % 2 === 0 ? 3 : 1);
  });
  return (10 - (sum % 10)) % 10 === check;
}

function upcEOk(code: string): boolean {
  if (code[0] !== '0' && code[0] !== '1') return false;
  const a = upcEToUpcA(code);
  return a !== null && checksumOk(a);
}

/** Expande UPC-E (8 dígitos) a UPC-A (12). */
export function upcEToUpcA(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const [ns, d1, d2, d3, d4, d5, d6, check] = code.split('');
  let body: string;
  if (d6 <= '2') body = `${d1}${d2}${d6}0000${d3}${d4}${d5}`;
  else if (d6 === '3') body = `${d1}${d2}${d3}00000${d4}${d5}`;
  else if (d6 === '4') body = `${d1}${d2}${d3}${d4}00000${d5}`;
  else body = `${d1}${d2}${d3}${d4}${d5}0000${d6}`;
  return `${ns}${body}${check}`;
}

/**
 * Todas las formas en que el mismo producto puede estar guardado.
 * Un UPC-A de 12 dígitos es el mismo EAN-13 con un 0 adelante, y viceversa.
 */
export function barcodeVariants(code: string): string[] {
  const out = new Set<string>([code]);
  if (code.length === 12) out.add(`0${code}`);
  if (code.length === 13 && code.startsWith('0')) out.add(code.slice(1));
  if (code.length === 8) {
    const a = upcEToUpcA(code);
    if (a) {
      out.add(a);
      out.add(`0${a}`);
    }
  }
  return [...out];
}
