# Paso 3: insulina, zonas y recordatorios

Qué agrega esta versión y cómo probarla. Se instala igual que el paso 2 (ver `docs/paso-2-mvp-nucleo.md`):
hay que generar un APK nuevo porque se sumó un módulo nativo (notificaciones).

## Qué hace

- **Registrar insulina a mano** (botón "💉 Insulina" en Inicio):
  - Rápida o basal, con el nombre de tu insulina.
  - Cuándo: ahora, hace 15 min, 30 min, 1 h o 2 h (por si te olvidaste de anotarla).
  - Para la rápida, para qué fue: corrección, comida o las dos.
  - Antes de guardar te pide confirmar. Si parece un error, te avisa:
    otra basal hace menos de 12 h, otra rápida hace menos de 15 min, o una rápida por encima de tu dosis máxima.
    Nunca te bloquea: lo que te pusiste es lo que te pusiste.
  - La basal **no** cuenta como insulina activa (la IOB sigue usando solo la rápida).
- **Zonas de aplicación (rotación)**:
  - Abdomen, muslos, brazos y glúteos; cada uno con izquierda/derecha y arriba/abajo (16 lugares).
  - Cada lugar muestra cuándo lo usaste por última vez. La app marca con ⭐ el que usaste hace más tiempo
    y ya viene elegido. Si elegís uno que usaste en los últimos 3 días, te avisa.
  - También aparece en el paso 3 de "Voy a comer", antes de confirmar el bolo.
  - En Ajustes → Zonas elegís qué zonas usás para la rápida y cuáles para la basal.
- **Recordatorios** (Ajustes → Recordatorios):
  - **Basal**: a la hora que elijas, los días que elijas. Si ya registraste la basal ese día, no suena.
    Opcional: si no la registrás, vuelve a avisar a los 30 min o 1 h. Podés tener más de uno (ej. 9:00 y 21:00).
  - **Control después del bolo**: viene activado a las 2 h (podés poner 1 h 30 o 3 h, o apagarlo).
    Si te ponés otro bolo (ej. postre), se cuenta desde el último. Si medís un rato antes, no suena.
  - **Control después de una hipo**: viene activado a los 15 min (10 o 20 min, o apagado).
    Este suena como alarma, a horario, aunque el celular esté ahorrando batería.
  - Tocar la notificación abre directo la pantalla para cargar la glucemia o la basal.
  - Botón para mandarte una notificación de prueba.

Todo funciona sin internet: las notificaciones son locales, del propio celular.

## Qué probar (lista)

1. Al abrir la app, Android te pregunta si permitís notificaciones: aceptá.
2. Ajustes → Recordatorios → "Probar": en 5 segundos te tiene que llegar una notificación.
3. Agregá un recordatorio de basal para dentro de 2 minutos. Esperá: tiene que sonar. Tocala: abre "Registrar insulina" con Basal elegida.
4. Registrá la basal (ej. 20 U en muslo izquierdo arriba). En Inicio tiene que aparecer "💉 20 U basal · Muslos, izquierda arriba"
   y la insulina activa **no** tiene que cambiar.
5. Intentá registrar otra basal enseguida: te tiene que preguntar si es otra dosis.
6. Poné el recordatorio de basal para dentro de 2 minutos otra vez: como ya la registraste hoy, **no** tiene que sonar.
7. Hacé "Voy a comer" y confirmá un bolo: en el paso 3 tiene que aparecer el mapa de zonas con una ⭐ distinta a la de la basal.
8. Después de confirmar ese bolo, a las 2 h tiene que sonar "Control después del bolo". Si medís la glucemia
   un rato antes (menos de 45 min antes de que suene), no suena.
9. Cargá una glucemia de 60: tiene que mostrar tu mensaje de hipo y a los 15 min sonar "Volvé a medir".
   Si medís antes (ej. 90), el aviso se cancela.
10. Si en algún celular los avisos llegan tarde: en Recordatorios aparece un botón para permitir "Alarmas y recordatorios".
    Algunas marcas (Xiaomi, Samsung, Motorola) además tienen "ahorro de batería" por app: poné Mi Diabetes en "Sin restricciones".

## Para desarrolladores

```sh
npm test          # 165 tests (62 nuevos: zonas, controles de dosis, recordatorios, base y servicio de notificaciones)
npm run typecheck
```

- Lógica pura y testeada: `src/domain/injectionSites`, `src/domain/insulin/doseChecks.ts`, `src/domain/reminders`.
- Migración v2 (`src/data/db/migrations.ts`): tabla `reminders` + columnas `rapid_zones` / `basal_zones` en `app_settings`.
  En `reminders`, para `type = 'basal'` la columna `offset_min` es el "volver a avisar" (null = no insiste);
  para `post_bolus` y `hypo_recheck` son los minutos después.
- `src/services/notifications`: única capa que toca `expo-notifications`. Los avisos de basal se agendan uno por día,
  14 días hacia adelante (no como repetición diaria) para poder saltear el día en que ya la registraste;
  se re-agendan al abrir la app, al volver al frente y al registrar una basal.
  Los identificadores son estables (`basal:<id>:<ts>`, `post_bolus:<doseId>`, `hypo_recheck:<readingId>`).
- Si agendar falla, nunca impide guardar el registro (se loguea y sigue).
- Permiso `SCHEDULE_EXACT_ALARM` declarado en `app.json`; el control post-hipo usa `delivery: 'alarmClock'`.
- Todavía no: recordatorio antes de comer y "pasaron X horas sin registrar" (quedan para cuando lo pidas),
  y editar/borrar una dosis ya registrada.
