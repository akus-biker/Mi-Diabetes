import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { formatGlucose, glucoseUnitLabel } from '../../src/domain';
import { addGlucoseReading, getLatestGlucose, type GlucoseReading } from '../../src/data/repositories/glucose';
import { useApp } from '../../src/features/app/AppContext';
import { mealFlow } from '../../src/features/bolus/mealFlow';
import { readGlucose } from '../../src/features/glucose/glucoseInput';
import { timeAgo } from '../../src/i18n/es';
import { Banner, Button, Field, Screen, T } from '../../src/ui/components';
import { showError } from '../../src/ui/confirm';
import { afterGlucoseSaved } from '../../src/services/notifications/notifications';

/** Una medición sirve para el bolo si tiene menos de 15 minutos. */
const FRESH_MS = 15 * 60_000;

export default function GlucemiaPaso() {
  const db = useSQLiteContext();
  const { settings, bumpData } = useApp();
  const [recent, setRecent] = useState<GlucoseReading | null>(null);
  const [text, setText] = useState('');
  const [hypo, setHypo] = useState(false);

  useEffect(() => {
    getLatestGlucose(db).then((g) => {
      if (g && Date.now() - g.ts < FRESH_MS) {
        setRecent(g);
        if (g.valueMgdl < settings.hypoThreshold) setHypo(true);
      }
    });
  }, [db, settings.hypoThreshold]);

  const unit = settings.glucoseUnit;

  async function useTyped() {
    const g = await readGlucose(text, unit);
    if (!g) return;
    if (g.mgdl < settings.hypoThreshold) {
      // La hipo se guarda enseguida y la calculadora queda bloqueada hasta una nueva medición.
      try {
        const ts = Date.now();
        const id = await addGlucoseReading(db, {
          ts, valueMgdl: g.mgdl, context: 'before_meal', confirmed: g.confirmed,
        });
        await afterGlucoseSaved(db, { id, ts, valueMgdl: g.mgdl }, settings.hypoThreshold);
        bumpData();
      } catch (e) {
        showError(e);
        return;
      }
      setHypo(true);
      setRecent(null);
      setText('');
      return;
    }
    setHypo(false);
    mealFlow.set({ glucose: { kind: 'new', valueMgdl: g.mgdl, confirmed: g.confirmed } });
    router.push('/voy-a-comer/bolo');
  }

  return (
    <Screen>
      {hypo ? (
        <Banner kind="danger">
          <T bold>Hipoglucemia: no se sugiere bolo</T>
          <T>{settings.hypoMessage}</T>
          <T>Cuando vuelvas a medir y estés por encima de {formatGlucose(settings.hypoThreshold, unit)}, cargá la nueva medición acá.</T>
        </Banner>
      ) : null}

      {recent && !hypo ? (
        <Button
          big
          title={`Usar ${formatGlucose(recent.valueMgdl, unit)} (${timeAgo(recent.ts)})`}
          onPress={() => {
            mealFlow.set({ glucose: { kind: 'existing', id: recent.id, valueMgdl: recent.valueMgdl, ts: recent.ts } });
            router.push('/voy-a-comer/bolo');
          }}
        />
      ) : null}

      <T muted>{hypo ? 'Nueva medición' : recent ? 'O cargá una nueva medición' : '¿Cuánto te dio el glucómetro?'}</T>
      <Field
        big
        autoFocus={!recent}
        value={text}
        onChangeText={setText}
        keyboardType="decimal-pad"
        placeholder={unit === 'mg_dl' ? '120' : '6,7'}
        onSubmitEditing={useTyped}
        accessibilityLabel={`Glucemia en ${glucoseUnitLabel(unit)}`}
      />
      <T muted center>{glucoseUnitLabel(unit)}</T>
      <Button big title="Siguiente" onPress={useTyped} />
      {!hypo ? (
        <Button
          kind="secondary"
          title="No medí (calcular sin corrección)"
          onPress={() => {
            mealFlow.set({ glucose: { kind: 'none' } });
            router.push('/voy-a-comer/bolo');
          }}
        />
      ) : null}
    </Screen>
  );
}
