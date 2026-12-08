/**
 * Explicaciones cortas que aparecen al tocar el "?" al lado de cada casillero de "Mi tratamiento".
 * Explican QUÉ es cada valor; nunca sugieren cuánto poner (eso lo indica el médico).
 */
export const HELP = {
  target: (unit: string) =>
    `La glucemia a la que querés llegar. Si estás por encima, la calculadora suma insulina de corrección para bajarte hasta este número. Ej.: si tu objetivo es 120 ${unit} y estás en 200, corrige 80 ${unit}.`,
  range:
    'Entre el mínimo y el máximo se considera que estás "en rango": se pinta en verde y cuenta para el tiempo en rango de los reportes. No cambia la cuenta del bolo.',
  rapidName: 'El nombre de la insulina que usás para las comidas y las correcciones (la de acción rápida). Es solo para que figure en el registro.',
  basalName: 'El nombre de la insulina lenta, la que te ponés una o dos veces por día. Es solo para que figure en el registro.',
  duration:
    'Cuántas horas sigue haciendo efecto la insulina rápida después de aplicarla. La app la usa para saber cuánta insulina tenés todavía "activa" y no sumarte una corrección encima de otra.',
  model:
    'Cómo se va gastando la insulina activa. "Curva": hace más efecto al principio y después se va apagando (es lo más parecido a la realidad). "Lineal": se descuenta parejo, hora a hora. Si no sabés, dejá "Curva".',
  pen: 'De a cuánto marca tu lapicera. La app redondea el bolo sugerido a lo que tu lapicera puede marcar (al más cercano).',
  maxBolus:
    'Un tope de seguridad: si la cuenta da más que este número, la app no te deja confirmar el bolo. Sirve para frenar un error de tipeo (por ejemplo, poner 300 g en vez de 30 g).',
  start:
    'La hora en que empieza esta comida. Dura hasta que empieza la siguiente. Ej.: si el almuerzo arranca 11:00 y la merienda 16:00, lo que comas entre las 11 y las 16 usa el ratio y la sensibilidad del almuerzo.',
  colacion: 'Para algo que comés entre comidas. No tiene horario: la elegís a mano en "Voy a comer".',
} as const;

/** Explicación del ratio, con un ejemplo de cada forma en que lo suelen indicar. */
export const RATIO_HELP = [
  'RATIO = cuántos GRAMOS de carbohidratos cubre 1 UNIDAD de insulina rápida.',
  'Ej.: si tu médico te dijo "1 unidad cada 10 gramos", poné 10. Con ese ratio, un plato de 60 g de carbos lleva 6 unidades.',
  'Cuanto MÁS ALTO el número, MENOS insulina te pone (cada unidad cubre más comida).',
  'Si te lo dieron al revés (por ejemplo "1,5 unidades por porción" o "2 unidades cada 30 gramos"), usá la cuenta de acá abajo y te dice qué número poner.',
];

export const SENSITIVITY_HELP = (unit: string) => [
  `SENSIBILIDAD (o "factor de corrección") = cuánto te BAJA la glucemia 1 UNIDAD de insulina rápida, en ${unit}.`,
  `Ej.: si 1 unidad te baja de 200 a 150, la sensibilidad es 50. Con eso, para bajar de 220 a un objetivo de 120 (100 ${unit}) la app sugiere 2 unidades de corrección.`,
  'Cuanto MÁS ALTO el número, MENOS insulina de corrección te pone.',
  'Se usa solo para corregir cuando estás por encima del objetivo, no para la comida.',
];
