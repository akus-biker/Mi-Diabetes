/**
 * Base local de alimentos comunes en Argentina.
 * VALORES APROXIMADOS por 100 g (o 100 ml en bebidas), tomados de valores de
 * referencia generales. Si tenés la etiqueta del producto, usá la etiqueta.
 *
 * [id, nombre, carbos/100g, azúcares/100g, fibra/100g, porción (g), etiqueta porción, IG]
 */
type Gi = 'low' | 'medium' | 'high' | null;
type Row = [string, string, number, number | null, number | null, number, string, Gi];

const rows: Row[] = [
  // Panadería y galletitas
  ['pan-frances', 'Pan francés', 58, 3, 2.5, 50, '1 mignon', 'high'],
  ['pan-lactal', 'Pan lactal blanco', 48, 5, 2.5, 25, '1 rebanada', 'high'],
  ['pan-lactal-integral', 'Pan lactal integral', 42, 5, 6, 25, '1 rebanada', 'medium'],
  ['pan-hamburguesa', 'Pan de hamburguesa', 50, 6, 2.5, 60, '1 pan', 'high'],
  ['galletitas-agua', 'Galletitas de agua', 72, 3, 3, 30, '5 galletitas', 'high'],
  ['galletitas-dulces', 'Galletitas dulces simples', 74, 22, 2, 30, '4 galletitas', 'high'],
  ['galletas-arroz', 'Galletas de arroz', 80, 1, 3, 9, '1 galleta', 'high'],
  ['medialuna', 'Medialuna de manteca', 45, 15, 1.5, 40, '1 medialuna', 'high'],
  ['factura', 'Factura (promedio)', 50, 18, 1.5, 50, '1 factura', 'high'],
  ['bizcochitos-grasa', 'Bizcochitos de grasa', 60, 2, 2, 30, '1 puñado', 'high'],
  ['sandwich-miga', 'Sándwich de miga jamón y queso', 30, 3, 1, 35, '1 sándwich simple', 'medium'],
  // Harinas, pastas, cereales
  ['arroz-blanco', 'Arroz blanco cocido', 28, 0, 0.4, 150, '1 taza', 'high'],
  ['arroz-integral', 'Arroz integral cocido', 23, 0, 1.8, 150, '1 taza', 'medium'],
  ['fideos', 'Fideos secos cocidos', 30, 1, 1.8, 200, '1 plato', 'medium'],
  ['noquis', 'Ñoquis de papa', 32, 1, 1.5, 200, '1 plato', 'high'],
  ['ravioles', 'Ravioles de ricota cocidos', 26, 1, 1.5, 200, '1 plato', 'medium'],
  ['polenta', 'Polenta cocida', 15, 0, 1, 200, '1 plato', 'high'],
  ['avena', 'Avena arrollada (cruda)', 60, 1, 10, 30, '3 cucharadas', 'medium'],
  ['copos-maiz', 'Copos de maíz', 84, 8, 3, 30, '1 taza', 'high'],
  ['granola', 'Granola', 64, 20, 7, 40, '1/2 taza', 'medium'],
  ['barrita-cereal', 'Barrita de cereal', 70, 28, 4, 23, '1 barrita', 'high'],
  ['harina-trigo', 'Harina de trigo', 72, 1, 3, 10, '1 cucharada', 'high'],
  // Comidas
  ['empanada-carne', 'Empanada de carne al horno', 30, 2, 1.5, 80, '1 empanada', 'medium'],
  ['empanada-jyq', 'Empanada de jamón y queso', 30, 2, 1.2, 80, '1 empanada', 'medium'],
  ['pizza-muzza', 'Pizza de muzzarella', 30, 3, 1.5, 120, '1 porción', 'high'],
  ['faina', 'Fainá', 25, 1, 3, 80, '1 porción', 'medium'],
  ['milanesa', 'Milanesa de carne al horno', 10, 1, 0.5, 150, '1 milanesa mediana', 'medium'],
  ['tarta-verdura', 'Tarta de verdura', 20, 2, 1.5, 150, '1 porción', 'medium'],
  ['tortilla-papa', 'Tortilla de papa', 12, 1, 1, 150, '1 porción', 'high'],
  ['choripan', 'Choripán', 20, 2, 1, 180, '1 choripán', 'medium'],
  ['locro', 'Locro', 12, 1, 2.5, 300, '1 plato', 'medium'],
  ['guiso-lentejas', 'Guiso de lentejas', 14, 2, 4, 300, '1 plato', 'low'],
  ['carne', 'Carne vacuna (asado, bife)', 0, 0, 0, 150, '1 porción', null],
  ['pollo', 'Pollo', 0, 0, 0, 150, '1 porción', null],
  ['huevo', 'Huevo', 0.7, 0.4, 0, 50, '1 huevo', null],
  // Verduras y legumbres
  ['papa', 'Papa hervida', 17, 1, 1.8, 150, '1 papa mediana', 'high'],
  ['pure-papa', 'Puré de papa', 15, 2, 1.5, 200, '1 plato chico', 'high'],
  ['papas-fritas', 'Papas fritas', 35, 0.5, 3, 100, '1 porción chica', 'high'],
  ['batata', 'Batata hervida', 20, 6, 3, 150, '1 batata chica', 'medium'],
  ['choclo', 'Choclo (granos cocidos)', 21, 4.5, 2.4, 100, '1/2 taza', 'medium'],
  ['mandioca', 'Mandioca hervida', 38, 1.7, 1.8, 100, '1 porción', 'high'],
  ['calabaza', 'Calabaza / zapallo hervido', 9, 3, 1.5, 150, '1 porción', null],
  ['zanahoria', 'Zanahoria cruda', 10, 4.7, 2.8, 80, '1 mediana', 'low'],
  ['remolacha', 'Remolacha hervida', 10, 8, 2, 100, '1 porción', 'medium'],
  ['tomate', 'Tomate', 3.9, 2.6, 1.2, 120, '1 mediano', 'low'],
  ['ensalada-verde', 'Ensalada de lechuga y tomate', 3, 2, 1.2, 150, '1 plato', 'low'],
  ['lentejas', 'Lentejas cocidas', 20, 1.8, 8, 150, '1 taza chica', 'low'],
  ['garbanzos', 'Garbanzos cocidos', 27, 4.8, 7.6, 150, '1 taza chica', 'low'],
  ['porotos', 'Porotos cocidos', 23, 0.3, 6.5, 150, '1 taza chica', 'low'],
  ['arvejas', 'Arvejas cocidas', 14, 5.5, 5, 100, '1/2 taza', 'low'],
  // Frutas
  ['banana', 'Banana', 23, 12, 2.6, 120, '1 mediana sin cáscara', 'medium'],
  ['manzana', 'Manzana', 14, 10, 2.4, 150, '1 mediana', 'low'],
  ['naranja', 'Naranja', 12, 9, 2.4, 150, '1 mediana', 'low'],
  ['mandarina', 'Mandarina', 13, 10.5, 1.8, 80, '1 mediana', 'low'],
  ['pera', 'Pera', 15, 10, 3, 150, '1 mediana', 'low'],
  ['durazno', 'Durazno', 10, 8, 1.5, 150, '1 mediano', 'low'],
  ['uvas', 'Uvas', 18, 16, 0.9, 100, '1 taza chica', 'medium'],
  ['frutillas', 'Frutillas', 7.7, 4.9, 2, 150, '1 taza', 'low'],
  ['sandia', 'Sandía', 7.6, 6.2, 0.4, 200, '1 tajada', 'high'],
  ['melon', 'Melón', 8, 8, 0.9, 200, '1 tajada', 'medium'],
  ['kiwi', 'Kiwi', 15, 9, 3, 75, '1 unidad', 'low'],
  // Lácteos
  ['leche-entera', 'Leche entera', 4.8, 4.8, 0, 200, '1 taza (200 ml)', 'low'],
  ['leche-descremada', 'Leche descremada', 5, 5, 0, 200, '1 taza (200 ml)', 'low'],
  ['yogur-natural', 'Yogur natural entero', 5, 5, 0, 190, '1 pote', 'low'],
  ['yogur-bebible', 'Yogur bebible saborizado', 13, 12, 0, 200, '1 vaso', 'medium'],
  ['queso-cremoso', 'Queso cremoso', 1, 0.5, 0, 30, '1 porción', null],
  // Dulces
  ['dulce-leche', 'Dulce de leche', 55, 50, 0, 20, '1 cucharada', 'medium'],
  ['mermelada', 'Mermelada común', 65, 60, 1, 20, '1 cucharada', 'medium'],
  ['azucar', 'Azúcar', 100, 100, 0, 5, '1 cucharadita', 'high'],
  ['miel', 'Miel', 82, 82, 0, 21, '1 cucharada', 'medium'],
  ['alfajor-chocolate', 'Alfajor de chocolate simple', 63, 38, 2, 50, '1 alfajor', 'high'],
  ['alfajor-triple', 'Alfajor triple', 63, 38, 2, 70, '1 alfajor', 'high'],
  ['chocolate-leche', 'Chocolate con leche', 57, 54, 2, 25, '1 barrita', 'medium'],
  ['helado-crema', 'Helado de crema', 24, 21, 0.5, 70, '1 bocha', 'medium'],
  ['flan', 'Flan casero', 22, 20, 0, 120, '1 porción', 'medium'],
  ['budin', 'Budín / bizcochuelo', 55, 30, 1, 60, '1 porción', 'high'],
  ['torta', 'Torta (promedio)', 45, 30, 1, 100, '1 porción', 'high'],
  // Frutos secos
  ['mani', 'Maní tostado', 16, 4, 8, 30, '1 puñado', 'low'],
  ['nueces', 'Nueces', 14, 2.6, 6.7, 30, '1 puñado', 'low'],
  // Bebidas (por 100 ml)
  ['jugo-naranja', 'Jugo de naranja exprimido', 10, 8.4, 0.2, 200, '1 vaso', 'medium'],
  ['gaseosa', 'Gaseosa común', 10.6, 10.6, 0, 250, '1 vaso (250 ml)', 'high'],
  ['gaseosa-zero', 'Gaseosa light / zero', 0, 0, 0, 250, '1 vaso (250 ml)', null],
  ['cerveza', 'Cerveza', 3.6, 0, 0, 350, '1 lata', 'high'],
  ['vino', 'Vino tinto', 2.6, 0.6, 0, 150, '1 copa', null],
];

export interface SeedFood {
  id: string;
  name: string;
  carbsPer100g: number;
  sugarsPer100g: number | null;
  fiberPer100g: number | null;
  servingG: number;
  servingLabel: string;
  giLevel: Gi;
}

export const FOODS_AR: SeedFood[] = rows.map(([id, name, carbs, sugars, fiber, servingG, servingLabel, gi]) => ({
  id: `ar-${id}`,
  name,
  carbsPer100g: carbs,
  sugarsPer100g: sugars,
  fiberPer100g: fiber,
  servingG,
  servingLabel,
  giLevel: gi,
}));
