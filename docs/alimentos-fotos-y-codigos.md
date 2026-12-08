# Cargar alimentos con código de barras y foto de la etiqueta

## Qué hace

- **Escanear código de barras** (Alimentos → "Escanear código de barras", o el botón "Escanear" en "Voy a comer").
  1. Primero busca en los productos guardados en el teléfono: funciona **sin internet**.
  2. Si no está, lo busca en [Open Food Facts](https://world.openfoodfacts.org) (solo se manda el código, nada personal).
  3. Lo que trae se muestra en el formulario para revisar. Al guardar pide confirmar que los números coinciden con el paquete.
  4. Queda guardado con su código: la próxima vez aparece al instante, sin señal.
  - Sin internet o si el producto no existe: abre el formulario con el código ya puesto, para cargarlo con foto o a mano.
- **Foto de la etiqueta** (Alimentos → "Foto de etiqueta", o dentro de "Nuevo producto").
  - Usa Google ML Kit en el teléfono (sin internet, gratis) vía `expo-text-extractor`. La foto no se guarda.
  - El texto se interpreta en `src/domain/foods/nutritionLabel.ts`: porción, carbohidratos ("Carbohidratos", "Hidratos de carbono", "Glúcidos"), azúcares totales (ignora "añadidos") y fibra; por porción, cada 100 g o las dos columnas; y tablas leídas "por columnas".
  - **Nunca guarda solo**: completa el formulario, marca qué revisar y pide confirmación.

## Archivos

- `src/domain/foods/` — código de barras (dígito de control, UPC/EAN), Open Food Facts, lectura de etiqueta. Con tests.
- `src/services/foods/openFoodFacts.ts` — la consulta a internet (timeout 8 s, nunca tira error).
- `src/services/ocr/labelOcr.ts` — cámara/galería + OCR.
- `app/alimentos/escanear.tsx`, `app/alimentos/nuevo.tsx`.

## Pendiente / ideas

- Tabla `ocr_scans` (guardar texto leído y correcciones para mejorar la lectura de etiquetas argentinas): no se hizo todavía.
- Necesita un APK nuevo (agrega módulos nativos: cámara y ML Kit).
