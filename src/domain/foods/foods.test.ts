import { barcodeVariants, isValidBarcode, upcEToUpcA } from './barcode';
import { normalizeOcrLine, parseNutritionLabel } from './nutritionLabel';
import { mapOffProduct } from './openFoodFacts';

describe('código de barras', () => {
  it('valida el dígito de control', () => {
    expect(isValidBarcode('4006381333931')).toBe(true); // EAN-13
    expect(isValidBarcode('96385074')).toBe(true); // EAN-8
    expect(isValidBarcode('036000291452')).toBe(true); // UPC-A
    expect(isValidBarcode('4006381333932')).toBe(false);
    expect(isValidBarcode('abc')).toBe(false);
    expect(isValidBarcode('123')).toBe(false);
  });

  it('expande UPC-E y arma variantes', () => {
    expect(upcEToUpcA('01234565')).toBe('012345000065');
    expect(isValidBarcode('01234565')).toBe(true);
    expect(barcodeVariants('036000291452')).toEqual(['036000291452', '0036000291452']);
    expect(barcodeVariants('0036000291452')).toEqual(['0036000291452', '036000291452']);
  });
});

describe('Open Food Facts', () => {
  const ok = {
    status: 1,
    product: {
      product_name: 'Galletitas de agua',
      brands: 'Criollitas, Mondelez',
      serving_size: '3 galletitas (26 g)',
      serving_quantity: '26',
      nutriments: {
        carbohydrates_100g: 68.5, sugars_100g: '3.1', fiber_100g: 2.6,
        'energy-kcal_100g': 430, proteins_100g: 10, fat_100g: 13.2,
      },
    },
  };

  it('traduce un producto completo', () => {
    const f = mapOffProduct('7790040000000', ok)!;
    expect(f).toMatchObject({
      name: 'Galletitas de agua', brand: 'Criollitas', carbsPer100g: 68.5, sugarsPer100g: 3.1,
      fiberPer100g: 2.6, kcalPer100g: 430, servingG: 26, servingLabel: '3 galletitas (26 g)',
    });
    expect(f.warnings).toEqual([]);
  });

  it('prefiere el nombre en español', () => {
    const f = mapOffProduct('1', { status: 1, product: { product_name: 'Water crackers', product_name_es: 'Galletitas', nutriments: {} } })!;
    expect(f.name).toBe('Galletitas');
  });

  it('avisa si faltan los carbohidratos', () => {
    const f = mapOffProduct('1', { status: 1, product: { product_name: 'X', nutriments: { sugars_100g: 5 } } })!;
    expect(f.carbsPer100g).toBeNull();
    expect(f.warnings[0]).toMatch(/carbohidratos/);
  });

  it('descarta valores imposibles', () => {
    const f = mapOffProduct('1', {
      status: 1,
      product: { nutriments: { carbohydrates_100g: 20, sugars_100g: 40, fiber_100g: 150 }, serving_quantity: 5000 },
    })!;
    expect(f.sugarsPer100g).toBeNull();
    expect(f.fiberPer100g).toBeNull();
    expect(f.servingG).toBeNull();
    expect(f.warnings.length).toBe(1);
  });

  it('calcula kcal desde kJ', () => {
    const f = mapOffProduct('1', { status: 1, product: { nutriments: { carbohydrates_100g: 10, energy_100g: 418.4 } } })!;
    expect(f.kcalPer100g).toBe(100);
  });

  it('devuelve null si no existe', () => {
    expect(mapOffProduct('1', { status: 0, status_verbose: 'product not found' })).toBeNull();
    expect(mapOffProduct('1', null)).toBeNull();
    expect(mapOffProduct('1', 'html')).toBeNull();
  });
});

describe('etiqueta nutricional (OCR)', () => {
  it('normaliza errores típicos del OCR', () => {
    expect(normalizeOcrLine('Grasas trans O g')).toBe('grasas trans 0 g');
    expect(normalizeOcrLine('Fibra 1 , 5g')).toBe('fibra 1,5g');
    expect(normalizeOcrLine('Azúcares | 2g')).toBe('azucares 2g');
  });

  it('etiqueta argentina típica, por porción, en una sola columna de texto', () => {
    const r = parseNutritionLabel([
      'INFORMACIÓN NUTRICIONAL\nPorción 30 g (3 galletitas)',
      'Cantidad por porción %VD(*)',
      'Valor energético 130 kcal = 546 kJ 7\nCarbohidratos 20 g 7\nProteínas 2,4 g 3\nGrasas totales 4,5 g 8\nFibra alimentaria 1,2 g 5\nSodio 95 mg 4',
    ]);
    expect(r).toMatchObject({ basis: 'serving', servingG: 30, servingLabel: '3 galletitas (30 g)', carbs: 20, fiber: 1.2, sugars: null });
    expect(r.warnings).toEqual([]);
  });

  it('dos columnas: cada 100 g y por porción', () => {
    const r = parseNutritionLabel([
      'Porción: 40 g',
      'Cantidad por 100 g | por porción | %VD',
      'Hidratos de carbono 65 g 26 g 9%',
      'de los cuales azúcares 20 g 8 g',
      'Azúcares añadidos 18 g 7,2 g',
      'Fibra 5,0 g 2,0 g 8%',
    ]);
    expect(r).toMatchObject({ basis: '100g', servingG: 40, carbs: 65, sugars: 20, fiber: 5 });
  });

  it('dos columnas al revés (porción primero), se da cuenta por el encabezado', () => {
    const r = parseNutritionLabel([
      'Porción 25 g',
      'Por porción Por 100 g',
      'Carbohidratos 15 g 60 g',
    ]);
    expect(r).toMatchObject({ basis: '100g', carbs: 60 });
  });

  it('dos columnas sin encabezado: deduce cuál es cada 100 g con la porción', () => {
    const r = parseNutritionLabel(['Porción 25 g', 'Carbohidratos 15 g 60 g']);
    expect(r.carbs).toBe(60);
  });

  it('solo cada 100 g (producto importado)', () => {
    const r = parseNutritionLabel(['Valores medios por 100 g', 'Glúcidos 72,3 g', 'Azúcares 1,2 g']);
    expect(r).toMatchObject({ basis: '100g', carbs: 72.3, sugars: 1.2, servingG: null });
    expect(r.warnings).toEqual([]);
  });

  it('el OCR leyó la tabla por columnas', () => {
    const r = parseNutritionLabel([
      'Porción 200 ml (1 vaso)',
      'Valor energético\nCarbohidratos\nProteínas\nGrasas totales\nSodio',
      '120 kcal = 504 kJ\n18 g\n6,4 g\n2,6 g\n100 mg',
      '6\n6\n9\n5\n4',
    ]);
    expect(r).toMatchObject({ basis: 'serving', servingG: 200, servingLabel: '1 vaso (200 ml)', carbs: 18 });
    expect(r.warnings.join(' ')).toMatch(/columna/);
    expect(r.warnings.join(' ')).toMatch(/ml/);
  });

  it('carbohidratos sin unidad: toma el primer número, no el %VD', () => {
    const r = parseNutritionLabel(['Porción 50 g', 'Carbohidratos 35 12']);
    expect(r.carbs).toBe(35);
  });

  it('descarta números imposibles y avisa', () => {
    const r = parseNutritionLabel(['Porción 30 g', 'Carbohidratos 209 g', 'Azúcares 3 g']);
    expect(r.carbs).toBeNull();
    expect(r.warnings.join(' ')).toMatch(/no tienen sentido/);
    expect(r.warnings.join(' ')).toMatch(/No encontré los carbohidratos/);
  });

  it('azúcares mayores que carbohidratos: no los usa', () => {
    const r = parseNutritionLabel(['Porción 30 g', 'Carbohidratos 10 g', 'Azúcares 12 g']);
    expect(r.sugars).toBeNull();
    expect(r.carbs).toBe(10);
  });

  it('texto que no es una etiqueta', () => {
    const r = parseNutritionLabel(['Hola', 'mundo']);
    expect(r.carbs).toBeNull();
    expect(r.warnings.length).toBeGreaterThan(0);
  });
});
