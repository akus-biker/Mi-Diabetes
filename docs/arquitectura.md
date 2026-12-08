# Mi Diabetes: arquitectura, modelo de datos y carpetas

> Paso 1 del plan. Documento para revisar **antes** de escribir código.
> Todo lo que está acá se puede cambiar: marcá lo que no te cierre.

---

## 0. Resumen en criollo

- La app vive **entera en tu celular**. No necesita internet ni cuenta para funcionar.
  Internet se usa solo para buscar productos por código de barras (Open Food Facts) y,
  más adelante, para el backup en la nube si lo activás.
- Los datos se guardan en una **base de datos local cifrada** (SQLite con clave).
  La clave la guarda el propio Android en su "caja fuerte" (Keystore).
- Separamos la app en tres capas, como un restaurante:
  1. **Pantallas** (el salón): lo que ves y tocás.
  2. **Lógica médica** (la cocina): las fórmulas del bolo, la insulina activa, las
     estadísticas. No sabe nada de pantallas, así que se puede probar con tests sola.
  3. **Datos** (la despensa): guardar y leer de la base de datos.
- La calculadora **sugiere, nunca decide**: siempre muestra el desglose y pide que
  confirmes. Los valores médicos (ratio, sensibilidad, objetivo, tope) los cargás vos
  según tu médico; la app no trae valores "por defecto" para eso.

---

## 1. Stack técnico

| Tema | Elección | Por qué |
|---|---|---|
| Base | **React Native + Expo** (TypeScript), Android primero | Lo pediste; una sola base de código para Android e iOS. |
| Navegación | **Expo Router** (pantallas = archivos en `app/`) | Simple y estándar en Expo. |
| Compilación | **Development build / EAS Build** (no Expo Go) | Necesitamos módulos nativos (base cifrada, OCR, widget). Te genera un APK para instalar. |
| Base de datos | **expo-sqlite** con **SQLCipher** (cifrado) | Offline-first y cifrada en el dispositivo. |
| Acceso a datos | **Drizzle ORM** + migraciones | Tablas tipadas y migraciones ordenadas cuando agreguemos cosas. |
| Clave de cifrado | **expo-secure-store** (Android Keystore) | La clave nunca queda en texto plano. |
| Estado de pantalla | **Zustand** (liviano) + consultas "en vivo" de Drizzle | Poco código, rápido en celulares de gama media. |
| Bloqueo opcional | **expo-local-authentication** (huella/PIN del sistema) | Sin logins propios. |
| Notificaciones | **expo-notifications** (locales, sin servidor) | Recordatorios de basal, post-bolo, hipo 15 min, etc. |
| Cámara / código de barras | **expo-camera** (lector de códigos integrado) | Etapa 2. |
| OCR | **Google ML Kit Text Recognition** en el dispositivo | Etapa 2. Funciona sin internet y gratis. |
| Gráficos | `react-native-svg` + librería de gráficos liviana (a elegir en Etapa 3) | Sin animaciones pesadas. |
| PDF / CSV | **expo-print** + **expo-sharing** + **expo-file-system** | Etapa 3. |
| Widget Android | **react-native-android-widget** (plugin de Expo) | Etapa 3. |
| Tests | **Jest** para la lógica médica | Tests de bolo e IOB con casos límite desde el MVP. |

> Las versiones exactas (SDK de Expo, librerías) se fijan al crear el proyecto en el paso 2,
> usando la última versión estable en ese momento.

---

## 2. Arquitectura por capas

```
┌──────────────────────────────────────────────┐
│  PANTALLAS (app/ + src/features/*/components)│  ← lo que ves
├──────────────────────────────────────────────┤
│  HOOKS de cada módulo (src/features/*/hooks) │  ← une pantalla con lógica y datos
├───────────────────────┬──────────────────────┤
│  LÓGICA MÉDICA        │  SERVICIOS           │
│  src/domain/          │  src/services/       │
│  (funciones puras,    │  (notificaciones,    │
│   con tests)          │   Open Food Facts,   │
│                       │   OCR, backup, etc.) │
├───────────────────────┴──────────────────────┤
│  DATOS (src/data/: esquema, repositorios)    │
│  SQLite cifrada en el celular                │
└──────────────────────────────────────────────┘
```

Reglas:

1. `src/domain/` **no importa nada de React ni de la base**. Recibe números, devuelve
   números y avisos. Eso permite testear la calculadora al 100 %.
2. Las pantallas **nunca** hacen cuentas médicas: siempre llaman a `domain/`.
3. Toda escritura en la base pasa por un **repositorio** (`src/data/repositories/`),
   que valida rangos antes de guardar.
4. Internamente se guarda **siempre en la misma unidad** (mg/dL, gramos, unidades de
   insulina). La conversión a mmol/L o porciones se hace **solo al mostrar**. Así nunca
   se mezclan unidades en los cálculos.

---

## 3. Lógica médica (cómo funciona la calculadora)

### 3.1 Bolo

```
Bolo comida     = carbohidratos (g) / ICR (g por unidad)
Corrección      = (glucemia actual − objetivo) / FSI (mg/dL por unidad)
IOB             = insulina rápida todavía activa (ver 3.2)
```

Pasos, en este orden:

1. Se toman ICR y FSI de la **franja horaria** actual (desayuno, almuerzo, merienda, cena,
   noche). La **colación** no tiene horario fijo: se elige a mano y usa sus propios ICR/FSI.
2. **Corrección positiva** (estás arriba del objetivo):
   `corrección neta = corrección − IOB`, sin bajar de 0. La IOB solo "come" la corrección,
   nunca la comida.
   - Si la IOB es mayor que la corrección, se avisa: *"Tenés X U activas; no hace falta corregir."*
3. **Corrección negativa** (estás abajo del objetivo):
   - **Con IOB > 0**: la corrección negativa se toma como 0 y se avisa (para no restar
     dos veces la misma "bajada").
   - **Sin IOB**: se resta del bolo de comida, pero **nunca más que el bolo de comida**
     (el total no puede dar menos de 0). Se avisa: *"Estás por debajo del objetivo: se
     redujo el bolo."*
4. `total sin redondear = bolo comida + corrección neta`, mínimo 0.
5. **Redondeo** al incremento de tu lapicera (0,5 o 1 U), **al valor más cercano**
   (decidido). Ej. con 0,5 U: 3,74 → 3,5 y 3,76 → 4. El tope del paso 6 se controla
   **después** de redondear, así el redondeo hacia arriba nunca lo saltea.
6. **Tope**: si el total redondeado supera la dosis máxima configurada, el botón
   "Registrar" queda **bloqueado** y se muestra el aviso. No se puede confirmar ese bolo
   desde la calculadora.
7. **Hipoglucemia** (glucemia < umbral de hipo, por defecto 70): **no se sugiere ningún
   bolo** (decidido). Se muestra tu mensaje de qué hacer (regla 15/15), se agenda el control
   a los 15 min y la calculadora vuelve a habilitarse recién con una **nueva medición**
   por encima del umbral.
8. Se muestra el **desglose completo** y se pide **confirmación manual**. Recién ahí se
   guarda la dosis.

> **Decidido:** la IOB descuenta solo la corrección. **Sobre la fórmula de tu spec** (`total = comida + corrección − IOB`): es la misma idea,
> pero aplicando la IOB solo contra la corrección. Así, si te pusiste insulina hace 1 h
> para el almuerzo y ahora comés un postre, la IOB del almuerzo no te "descuenta" el postre,
> que es el error más común de estas calculadoras.

Cada cálculo se guarda con **todos los valores que usó** (ICR, FSI, objetivo, IOB, avisos),
para que vos o tu médico puedan ver después por qué la app sugirió eso.

### 3.2 Insulina activa (IOB)

Se calcula con las dosis de insulina **rápida** (no basal) de las últimas *D* horas
(*D* = duración de insulina activa que cargás, ej. 4 h).

- **Lineal**: `IOB = dosis × (1 − t / D)` para cada dosis, donde *t* es el tiempo
  transcurrido.
- **Curvilínea** (recomendada): curva exponencial con pico de acción (por defecto 75 min
  para análogos rápidos tipo lispro/aspart, configurable). Es el modelo que usan los
  sistemas de código abierto conocidos (Loop / OpenAPS).

En ambos casos: si *t* ≥ *D* la dosis ya no cuenta; si *t* < 0 (dosis con hora futura)
se rechaza.

### 3.3 Validaciones (rangos imposibles)

| Dato | Normal | Pide confirmación | Rechaza |
|---|---|---|---|
| Glucemia (mg/dL) | 40–400 | 20–39 o 401–600 | < 20 o > 600 |
| Carbos por comida (g) | 0–200 | 201–400 | > 400 |
| Dosis rápida (U) | hasta el tope | — | > tope en calculadora |
| ICR (g/U) | 2–50 | 1–2 o 50–100 | fuera de 1–100 |
| FSI (mg/dL por U) | 10–200 | 5–10 o 200–400 | fuera de 5–400 |

(Los números finales los confirmás vos; son solo para evitar errores de tipeo.)

### 3.4 Estadísticas (Etapa 3)

- Promedio, desvío estándar, % tiempo en rango, cantidad de hipos e hipers.
- HbA1c estimada (ADAG): `(promedio mg/dL + 46,7) / 28,7`, **solo con 30 días o más** de datos
  y con la aclaración de que es aproximada.
- Los "días" se cuentan en **hora local** del momento del registro (sirve si viajás).

---

## 4. Modelo de datos (tablas SQLite)

Convenciones para todas las tablas:

- `id`: texto tipo UUID (sirve para el backup y para no pisar datos al restaurar).
- `ts`: fecha/hora del evento en milisegundos UTC + `tz_offset_min` (huso horario de ese momento).
- `created_at`, `updated_at`: auditoría y backup.
- `deleted_at`: borrado "suave" (se puede deshacer y no rompe el historial).
- Glucemia siempre en **mg/dL**, carbos en **gramos**, insulina en **unidades**.

### 4.1 Perfil y configuración médica

**`app_settings`** (una sola fila)

| columna | tipo | nota |
|---|---|---|
| glucose_unit | TEXT | `mg_dl` / `mmol_l` (solo para mostrar) |
| carb_unit | TEXT | `grams` / `portions` |
| grams_per_portion | REAL | por defecto 15 |
| use_net_carbs | INTEGER | 0/1: restar fibra |
| hypo_threshold | INTEGER | por defecto 70 |
| hyper_threshold | INTEGER | por defecto 250 |
| hypo_message | TEXT | tu texto de regla 15/15 |
| lock_enabled | INTEGER | huella/PIN |
| theme | TEXT | `system` / `dark` / `light` |
| disclaimer_accepted_at | INTEGER | aviso legal aceptado |

**`therapy_profiles`** (cada vez que cambiás valores médicos se crea una versión nueva; la anterior queda para el historial)

| columna | tipo | nota |
|---|---|---|
| id | TEXT PK | |
| is_active | INTEGER | solo uno activo |
| target_mgdl | INTEGER | glucemia objetivo |
| range_low_mgdl / range_high_mgdl | INTEGER | rango objetivo (ej. 70–180) |
| insulin_duration_min | INTEGER | ej. 240 |
| iob_model | TEXT | `linear` / `exponential` |
| iob_peak_min | INTEGER | pico para modelo curvilíneo |
| rapid_insulin_name | TEXT | ej. "Lispro" |
| basal_insulin_name | TEXT | ej. "Glargina" |
| pen_increment_u | REAL | 0,5 o 1 |
| max_bolus_u | REAL | tope de seguridad |
| created_at | INTEGER | |

**`therapy_segments`** (franjas horarias de cada perfil)

| columna | tipo | nota |
|---|---|---|
| id | TEXT PK | |
| profile_id | TEXT FK → therapy_profiles | |
| label | TEXT | desayuno / almuerzo / merienda / cena / noche / colación |
| start_minute | INTEGER | minuto del día en que arranca (0–1439); null para colación (sin horario) |
| icr_g_per_u | REAL | gramos por unidad |
| isf_mgdl_per_u | REAL | mg/dL que baja 1 unidad |

### 4.2 Glucemia

**`glucose_readings`**

| columna | tipo | nota |
|---|---|---|
| id, ts, tz_offset_min | | |
| value_mgdl | INTEGER | |
| context | TEXT | `fasting`, `before_meal`, `after_meal`, `bedtime`, `night`, `other` |
| source | TEXT | `manual` / `meter_photo` |
| note | TEXT | |
| created_at, updated_at, deleted_at | | |

**`tags`** (ejercicio, enfermedad, estrés + las que agregues) y **`glucose_reading_tags`** (relación muchos a muchos: `reading_id`, `tag_id`).

### 4.3 Alimentos y comidas

**`foods`**

| columna | tipo | nota |
|---|---|---|
| id | TEXT PK | |
| source | TEXT | `local_ar` (base argentina), `off` (Open Food Facts), `user` (propio) |
| barcode | TEXT | índice, para el escáner |
| name, brand | TEXT | |
| carbs_per_100g | REAL | |
| sugars_per_100g, fiber_per_100g | REAL | |
| kcal_per_100g, protein_per_100g, fat_per_100g | REAL | opcionales |
| serving_g | REAL | tamaño de la porción de la etiqueta |
| serving_label | TEXT | ej. "1 vaso", "2 galletitas" |
| gi_level | TEXT | `low` / `medium` / `high` / null |
| is_favorite | INTEGER | |
| use_count, last_used_at | | para "recientes" y "más usados" |
| fetched_at | INTEGER | cuándo se bajó de Open Food Facts |
| created_at, updated_at, deleted_at | | |

**`meals`** (una comida que comiste)

| columna | tipo | nota |
|---|---|---|
| id, ts, tz_offset_min | | |
| meal_type | TEXT | desayuno / almuerzo / merienda / cena / colación |
| total_carbs_g | REAL | suma (o neta si está activado) |
| favorite_name | TEXT | si la guardás como favorita ("Mi desayuno de siempre") |
| repeated_from_meal_id | TEXT | si fue "repetir comida" |
| note | TEXT | |
| created_at, updated_at, deleted_at | | |

**`meal_items`**

| columna | tipo | nota |
|---|---|---|
| id | TEXT PK | |
| meal_id | TEXT FK → meals | |
| food_id | TEXT FK → foods (puede ser null) | null = carga "a ojo" |
| name_snapshot | TEXT | nombre al momento de comer |
| grams | REAL | |
| carbs_g, fiber_g | REAL | **copia** de lo calculado, para que el historial no cambie si después editás el alimento |

### 4.4 Bolo e insulina

**`bolus_calculations`** (cada sugerencia de la calculadora, la hayas aceptado o no)

| columna | tipo | nota |
|---|---|---|
| id, ts | | |
| profile_id | TEXT FK | perfil usado |
| meal_id | TEXT FK (null) | |
| glucose_reading_id | TEXT FK (null) | |
| carbs_g, glucose_mgdl | | entradas |
| icr_used, isf_used, target_used, iob_used_u | REAL | snapshot de parámetros |
| meal_bolus_u, correction_raw_u, correction_applied_u | REAL | desglose |
| total_raw_u, total_rounded_u | REAL | |
| exceeded_max | INTEGER | si se bloqueó por tope |
| warnings | TEXT (JSON) | lista de avisos mostrados |
| status | TEXT | `suggested` / `confirmed` / `discarded` |
| insulin_dose_id | TEXT FK (null) | dosis que finalmente registraste |

**`insulin_doses`**

| columna | tipo | nota |
|---|---|---|
| id, ts, tz_offset_min | | |
| kind | TEXT | `rapid` / `basal` |
| insulin_name | TEXT | |
| units | REAL | lo que realmente te pusiste (puede diferir de lo sugerido) |
| purpose | TEXT | `meal` / `correction` / `meal_and_correction` / `basal` |
| site_zone | TEXT | código de zona (ver abajo) |
| bolus_calculation_id | TEXT FK (null) | |
| note | TEXT | |
| created_at, updated_at, deleted_at | | |

Las **zonas de aplicación** no son una tabla: son una lista fija en el código
(`abdomen_izq`, `abdomen_der`, `muslo_izq`, `muslo_der`, `brazo_izq`, `brazo_der`,
`gluteo_izq`, `gluteo_der`, con subzonas). La rotación sugiere la zona usada hace más tiempo.

### 4.5 Recordatorios

**`reminders`**

| columna | tipo | nota |
|---|---|---|
| id | TEXT PK | |
| type | TEXT | `basal`, `pre_meal`, `post_bolus`, `hypo_recheck`, `no_log` |
| enabled | INTEGER | |
| time_of_day_min | INTEGER | para los de hora fija (basal, antes de comer) |
| days_mask | INTEGER | días de la semana |
| offset_min | INTEGER | para los relativos (post-bolo 120, hipo 15) |
| hours_without_log | INTEGER | para "pasaron X horas sin registrar" |

### 4.6 Etapas futuras (se agregan con migraciones, sin tocar lo anterior)

- **`daily_stats`** (Etapa 3): resumen por día local (promedio, % en rango, hipos, insulina basal y bolo). Hace rápidos los gráficos, el widget y las rachas.
- **`ocr_scans`** (Etapa 2): foto, texto detectado y valores corregidos, para mejorar el reconocimiento de etiquetas argentinas.
- **`backups`** (Etapa 4): fecha, destino, tamaño y resultado de cada respaldo.

### 4.7 Diagrama de relaciones

```
therapy_profiles 1──* therapy_segments
therapy_profiles 1──* bolus_calculations
glucose_readings *──* tags
glucose_readings 1──* bolus_calculations
meals 1──* meal_items *──1 foods
meals 1──* bolus_calculations 1──0..1 insulin_doses
```

---

## 5. Estructura de carpetas

```
Mi-Diabetes/
├── app/                         # PANTALLAS (cada archivo = una pantalla, Expo Router)
│   ├── _layout.tsx              # tema oscuro/claro, bloqueo, aviso legal
│   ├── index.tsx                # INICIO: última glucemia, IOB, "Voy a comer"
│   ├── bienvenida.tsx           # aviso legal + configuración inicial
│   ├── voy-a-comer/             # flujo: carbos → glucemia → bolo → registrar
│   │   ├── carbos.tsx
│   │   ├── glucemia.tsx
│   │   ├── bolo.tsx
│   │   └── confirmar.tsx
│   ├── glucemia/nueva.tsx       # carga rápida (< 5 s)
│   ├── insulina/nueva.tsx       # registro de dosis + mapa de zonas
│   ├── alimentos/               # buscador, detalle, alta de producto propio
│   ├── registros/               # historial (y estadísticas en Etapa 3)
│   ├── perfil/                  # ICR, FSI, objetivo, tope, insulinas
│   └── ajustes/                 # unidades, recordatorios, bloqueo, backup
│
├── src/
│   ├── domain/                  # LÓGICA MÉDICA PURA (sin React, sin base) + tests
│   │   ├── bolus/               # calculateBolus, redondeo, tope, avisos
│   │   ├── iob/                 # modelos lineal y exponencial
│   │   ├── units/               # mg/dL ↔ mmol/L, gramos ↔ porciones
│   │   ├── validation/          # rangos imposibles
│   │   ├── stats/               # promedio, desvío, tiempo en rango, HbA1c (Etapa 3)
│   │   ├── suggestions/         # "antes de almorzar" según la hora, más usados
│   │   └── injectionSites/      # zonas y rotación
│   │
│   ├── data/                    # DATOS
│   │   ├── db/                  # conexión cifrada, esquema Drizzle, migraciones
│   │   ├── repositories/        # glucose, foods, meals, insulin, profile, reminders
│   │   └── seed/                # base local de alimentos argentinos (JSON)
│   │
│   ├── features/                # UI de cada módulo (componentes + hooks)
│   │   ├── home/
│   │   ├── glucose/
│   │   ├── carbs/
│   │   ├── bolus/
│   │   ├── insulin/
│   │   └── profile/
│   │
│   ├── services/                # cosas "de afuera" o del sistema
│   │   ├── notifications/
│   │   ├── openFoodFacts/       # búsqueda por código de barras (con caché local)
│   │   ├── security/            # clave de la base, huella/PIN
│   │   ├── camera/ y ocr/       # Etapa 2
│   │   ├── export/              # PDF/CSV (Etapa 3)
│   │   ├── widget/              # Etapa 3
│   │   └── backup/              # Etapa 4
│   │
│   ├── ui/                      # botones grandes, teclado numérico, tema, colores de alerta
│   └── i18n/                    # textos en español (Argentina)
│
├── docs/                        # este documento y los siguientes
├── app.json / app.config.ts     # configuración de Expo
└── package.json
```

---

## 6. Uso diario: decisiones que lo hacen rápido

- La app abre **directo en Inicio**. El bloqueo con huella es opcional.
- **Glucemia en < 5 s**: botón en Inicio → teclado numérico grande ya abierto → el
  "momento" viene sugerido según la hora → Guardar.
- **"Voy a comer" en < 30 s**: arriba aparecen las comidas más repetidas y "Repetir la
  última"; un toque carga todos los alimentos. Después glucemia, desglose del bolo,
  confirmar, y la zona sugerida ya marcada.
- Al registrar un bolo se agenda solo el **control a las 2 h**; al registrar una hipo,
  el **control a los 15 min**.
- Sin animaciones pesadas, listas virtualizadas y estadísticas precalculadas por día.

---

## 7. Seguridad y privacidad

- **Aviso legal** obligatorio la primera vez (y accesible desde Ajustes).
- **Base cifrada** (SQLCipher); clave aleatoria guardada en el Keystore de Android.
- **Nada sale del celular** salvo: el código de barras que buscás en Open Food Facts (no
  se manda ningún dato tuyo) y el backup en la nube, que se cifra **antes** de subirlo
  (Etapa 4) y solo si lo activás.
- Sin analíticas ni publicidad.
- Tests obligatorios de la calculadora e IOB antes de cada versión.

---

## 8. Tests de la calculadora (lista inicial para el MVP)

- Bolo solo de comida (sin corrección, sin IOB).
- Corrección positiva sin IOB; con IOB menor; con IOB mayor (debe dar 0 de corrección).
- Corrección negativa sin IOB: resta, pero el total nunca < 0.
- Corrección negativa con IOB: se ignora y avisa.
- Glucemia en hipo: no sugiere bolo; se habilita con una nueva medición sobre el umbral.
- Franja horaria: elegir el ICR/FSI correcto en los bordes (ej. 10:59 vs 11:00) y pasando la medianoche.
- Redondeo al más cercano a 0,5 y a 1 U (ej. 3,74 → 3,5; 3,75 → 4; 3,76 → 4 con 0,5), incluido el caso en que redondear hacia arriba pasa el tope.
- Colación: usa sus propios ICR/FSI aunque sea a la hora de otra franja.
- Tope: igual al máximo (permite) y apenas por encima (bloquea).
- IOB lineal y exponencial: en t = 0, a mitad, al final y después de la duración; varias dosis superpuestas; basal no cuenta; dosis borradas no cuentan.
- Entradas inválidas: ICR o FSI en 0 o negativos, carbos negativos, glucemia fuera de rango.
- Conversión mmol/L ↔ mg/dL sin errores de redondeo en el cálculo.

---

## 9. Cómo vas a probarlo

Expo Go no alcanza porque usamos módulos nativos. Para probar en tu celular:

1. Generamos un **APK** con EAS Build (servicio de Expo; necesita una cuenta gratuita de Expo).
2. Lo descargás en tu Android y lo instalás (hay que permitir "instalar apps de origen desconocido").
3. Cada etapa trae una lista de "qué probar" paso a paso.

---

## 10. Decisiones tomadas y pendientes

Decidido por Leonel (8/12/2026):

1. Redondeo del bolo: **al más cercano**.
2. La IOB descuenta **solo la corrección**.
3. Con glucemia < 70: **no se sugiere bolo** hasta una nueva medición.
4. Porción de carbos: **15 g** (configurable).
5. Franjas: desayuno, almuerzo, merienda, cena, **noche** y **colación**.

Pendiente:

6. **Uso personal o publicarla** en Play Store: cambia temas legales y de privacidad.
7. **Cuenta de Expo** (gratis) para generar el APK.
