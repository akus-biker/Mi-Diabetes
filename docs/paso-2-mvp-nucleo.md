# Paso 2: MVP núcleo

Qué incluye esta versión y cómo probarla en tu celular.

## Qué hace

- **Aviso legal** la primera vez que abrís la app.
- **Mi tratamiento**: objetivo, rango, insulinas, duración de la insulina activa, lapicera (0,5 o 1 U),
  dosis máxima, y ratio (ICR) y sensibilidad (FSI) para desayuno, almuerzo, merienda, cena, noche y colación.
  La app no trae valores médicos: los cargás vos. Cada vez que guardás se crea una versión nueva.
- **Inicio**: última glucemia (verde en rango, naranja alta, roja hipo), insulina activa, botón grande
  "Voy a comer", carga rápida de glucemia y últimos registros.
- **Cargar glucemia**: el teclado ya abierto, el "momento" sugerido por la hora, etiquetas y nota.
  Valores imposibles se rechazan y los raros piden confirmación. Si es una hipo, te muestra tu mensaje (regla 15/15).
- **Voy a comer** en 3 pasos:
  1. Qué vas a comer: buscador con ~85 alimentos argentinos, por porción o por gramos, "a ojo",
     y "Repetir una comida" con las que más repetís.
  2. Glucemia: si mediste hace menos de 15 min te ofrece usar esa; si no, cargás una nueva.
     Con menos de 70 no se sugiere bolo hasta que vuelvas a medir.
  3. Bolo sugerido con el desglose completo y los avisos. Podés cambiar las unidades que te vas a
     poner. Al confirmar se guardan juntas la comida, la glucemia, el cálculo y la dosis.
- **Alimentos**: buscar, marcar favoritos y cargar productos propios desde la etiqueta (por porción o cada 100 g).
- **Ajustes**: mg/dL o mmol/L, gramos o porciones (15 g), carbos totales o netos, umbrales de hipo/hiper,
  tu mensaje ante una hipo y modo oscuro.

Todo se guarda solo en el celular, en una base cifrada (SQLCipher) con la clave en el Keystore de Android.

## Qué todavía NO hace (paso 3)

- Registro manual de insulina (basal o rápida suelta) y mapa de zonas de aplicación.
- Notificaciones: recordatorio de basal, control 2 h después del bolo y control 15 min después de una hipo.

## Cómo probarlo en tu celular (Android)

Necesitás una computadora una sola vez para generar el instalador (APK). Expo Go no sirve porque la base está cifrada.

1. Creá una cuenta gratis en https://expo.dev/signup.
2. En la computadora, con [Node.js](https://nodejs.org) instalado, abrí una terminal y ejecutá:
   ```sh
   git clone https://github.com/akus-biker/Mi-Diabetes.git
   cd Mi-Diabetes
   npm install
   npx eas-cli@latest login
   npx eas-cli@latest build --platform android --profile preview
   ```
   La primera vez te pregunta si crear el proyecto en Expo y una clave para firmar la app: respondé que sí a todo.
3. Tarda entre 10 y 20 minutos. Al terminar te da un link y un código QR. Abrilo desde el celular y descargá el APK.
4. Instalalo. Android te va a pedir permiso para "instalar apps de origen desconocido": aceptalo para tu navegador.

Si preferís, pedímelo y te lo dejo listo para que lo genere una sesión en tu computadora.

## Qué probar (lista)

1. Abrí la app: tiene que aparecer el aviso legal. Aceptalo.
2. Cargá tu tratamiento completo y guardá. Probá poner un ratio en 0: no te tiene que dejar.
3. En Inicio, tocá "Cargar glucemia", escribí 120 y guardá. Tiene que aparecer arriba en verde.
4. Probá 2000: te tiene que decir que es imposible. Probá 450: te tiene que pedir confirmación.
5. "Voy a comer": elegí pan francés 1 mignon + banana. Fijate el total de carbos.
6. Usá la glucemia de recién y mirá el desglose: comida, corrección, insulina activa, total y redondeo.
7. Confirmá. En Inicio la insulina activa tiene que mostrar lo que te pusiste.
8. Hacé "Voy a comer" de nuevo enseguida con un postre: la insulina activa **no** tiene que descontar del postre,
   solo de la corrección.
9. Cargá una glucemia de 60 en el paso 2: no tiene que sugerir bolo y te tiene que mostrar tu mensaje de hipo.
10. Poné una comida enorme (ej. 3 platos de fideos) hasta pasar tu dosis máxima: el botón tiene que quedar bloqueado.
11. Volvé a "Voy a comer": arriba tiene que aparecer "Repetir una comida".
12. En Ajustes cambiá a mmol/L y a porciones, y fijate que todo se vea en esas unidades.

## Para desarrolladores

```sh
npm test          # tests de la calculadora, IOB, franjas, validaciones y base de datos
npm run typecheck
```

Cambios respecto de `docs/arquitectura.md`:
- Sin Drizzle ni Zustand por ahora: SQL directo con migraciones numeradas (`src/data/db/migrations.ts`)
  y un store mínimo para el flujo "Voy a comer". Menos dependencias y menos código para mantener; se puede sumar después.
- La confirmación del bolo está en la misma pantalla del bolo (no hay `confirmar.tsx` aparte).
- La tabla `reminders` se agrega en el paso 3 con su propia migración.
