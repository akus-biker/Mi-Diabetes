import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { glucoseUnitLabel, minuteOfDay, suggestGlucoseContext, type GlucoseContext } from '../../src/domain';
import { addGlucoseReading, listTags } from '../../src/data/repositories/glucose';
import { getLastMealTs } from '../../src/data/repositories/meals';
import { useApp } from '../../src/features/app/AppContext';
import { mealFlow } from '../../src/features/bolus/mealFlow';
import { readGlucose } from '../../src/features/glucose/glucoseInput';
import { CONTEXT_LABELS } from '../../src/i18n/es';
import { Button, Chip, Field, Row, Screen, T } from '../../src/ui/components';
import { showError } from '../../src/ui/confirm';
import { afterGlucoseSaved } from '../../src/services/notifications/notifications';

const CONTEXTS = Object.keys(CONTEXT_LABELS) as GlucoseContext[];

export default function NuevaGlucemia() {
  const db = useSQLiteContext();
  const { settings, bumpData } = useApp();
  const [text, setText] = useState('');
  const [context, setContext] = useState<GlucoseContext>(() => suggestGlucoseContext(minuteOfDay(new Date()), null));
  const [tags, setTags] = useState<{ id: string; name: string }[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listTags(db).then(setTags);
    getLastMealTs(db).then((ts) => {
      if (ts) setContext(suggestGlucoseContext(minuteOfDay(new Date()), (Date.now() - ts) / 60_000));
    });
  }, [db]);

  async function save() {
    const g = await readGlucose(text, settings.glucoseUnit);
    if (!g) return;
    setSaving(true);
    try {
      const ts = Date.now();
      const id = await addGlucoseReading(db, {
        ts,
        valueMgdl: g.mgdl,
        context,
        tagIds: selectedTags,
        note: note.trim() || null,
        confirmed: g.confirmed,
      });
      await afterGlucoseSaved(db, { id, ts, valueMgdl: g.mgdl }, settings.hypoThreshold);
      bumpData();
      if (g.mgdl < settings.hypoThreshold) {
        Alert.alert('Hipoglucemia', settings.hypoMessage, [{ text: 'Entendido', onPress: () => router.back() }]);
      } else if (g.mgdl > settings.hyperThreshold) {
        Alert.alert('Glucemia alta', 'Seguí las indicaciones de tu médico para corregir.', [
          { text: 'Volver', onPress: () => router.back() },
          { text: 'Calcular corrección', onPress: () => { mealFlow.reset(); router.replace('/voy-a-comer/carbos'); } },
        ]);
      } else {
        router.back();
      }
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Field
        big
        autoFocus
        value={text}
        onChangeText={setText}
        keyboardType="decimal-pad"
        placeholder={settings.glucoseUnit === 'mg_dl' ? '120' : '6,7'}
        returnKeyType="done"
        onSubmitEditing={save}
        accessibilityLabel={`Glucemia en ${glucoseUnitLabel(settings.glucoseUnit)}`}
      />
      <T muted center>{glucoseUnitLabel(settings.glucoseUnit)}</T>
      <Button big title="Guardar" onPress={save} disabled={saving} />
      <T muted size={14}>Momento</T>
      <Row wrap>
        {CONTEXTS.map((c) => (
          <Chip key={c} label={CONTEXT_LABELS[c]} selected={c === context} onPress={() => setContext(c)} />
        ))}
      </Row>
      <T muted size={14}>Etiquetas (opcional)</T>
      <Row wrap>
        {tags.map((t) => (
          <Chip
            key={t.id}
            label={t.name}
            selected={selectedTags.includes(t.id)}
            onPress={() =>
              setSelectedTags((s) => (s.includes(t.id) ? s.filter((x) => x !== t.id) : [...s, t.id]))
            }
          />
        ))}
      </Row>
      <Field label="Nota (opcional)" value={note} onChangeText={setNote} placeholder="Ej.: después de caminar" />
    </Screen>
  );
}
