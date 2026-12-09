import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { glucoseForInput, parseDecimal, toMgdl, type CarbUnit, type GlucoseUnit } from '../../src/domain';
import { saveSettings, type AppSettings } from '../../src/data/repositories/settings';
import { DEFAULT_HYPO_MESSAGE } from '../../src/data/db/migrations';
import { useApp } from '../../src/features/app/AppContext';
import { DISCLAIMER } from '../../src/i18n/es';
import { Button, Card, Chip, Field, Row, Screen, T } from '../../src/ui/components';
import { showError } from '../../src/ui/confirm';

export default function Ajustes() {
  const db = useSQLiteContext();
  const { settings, reload } = useApp();
  const [glucoseUnit, setGlucoseUnit] = useState<GlucoseUnit>(settings.glucoseUnit);
  const [carbUnit, setCarbUnit] = useState<CarbUnit>(settings.carbUnit);
  const [gpp, setGpp] = useState(String(settings.gramsPerPortion));
  const [net, setNet] = useState(settings.useNetCarbs);
  // Los umbrales se muestran en la unidad que estaba guardada al abrir la pantalla.
  const [hypo, setHypo] = useState(glucoseForInput(settings.hypoThreshold, settings.glucoseUnit));
  const [hyper, setHyper] = useState(glucoseForInput(settings.hyperThreshold, settings.glucoseUnit));
  const [msg, setMsg] = useState(settings.hypoMessage);
  const [theme, setTheme] = useState<AppSettings['theme']>(settings.theme);

  async function save() {
    const g = parseDecimal(gpp);
    const ho = parseDecimal(hypo);
    const he = parseDecimal(hyper);
    if (g === null || ho === null || he === null) {
      Alert.alert('Revisá los datos', 'Hay un número mal escrito.');
      return;
    }
    try {
      await saveSettings(db, {
        glucoseUnit, carbUnit, gramsPerPortion: g, useNetCarbs: net,
        hypoThreshold: toMgdl(ho, settings.glucoseUnit),
        hyperThreshold: toMgdl(he, settings.glucoseUnit),
        hypoMessage: msg.trim() || DEFAULT_HYPO_MESSAGE,
        theme,
      });
      await reload();
      router.back();
    } catch (e) {
      showError(e);
    }
  }

  return (
    <Screen>
      <Row gap={8}>
        <View style={{ flex: 1 }}><Button kind="secondary" icon="bell-outline" title="Recordatorios" onPress={() => router.push('/ajustes/recordatorios')} /></View>
        <View style={{ flex: 1 }}><Button kind="secondary" icon="map-marker-outline" title="Zonas" onPress={() => router.push('/ajustes/zonas')} /></View>
      </Row>
      <Row gap={8}>
        <View style={{ flex: 1 }}><Button kind="secondary" icon="emoticon-happy-outline" title="Mascota" onPress={() => router.push('/ajustes/mascota')} /></View>
        <View style={{ flex: 1 }}><Button kind="secondary" icon="cloud-upload-outline" title="Backup" onPress={() => router.push('/ajustes/backup')} /></View>
      </Row>
      <Card>
        <T bold size={18}>Unidades</T>
        <T muted size={14}>Glucemia</T>
        <Row>
          <Chip label="mg/dL" selected={glucoseUnit === 'mg_dl'} onPress={() => setGlucoseUnit('mg_dl')} />
          <Chip label="mmol/L" selected={glucoseUnit === 'mmol_l'} onPress={() => setGlucoseUnit('mmol_l')} />
        </Row>
        <T muted size={14}>Carbohidratos</T>
        <Row>
          <Chip label="Gramos" selected={carbUnit === 'grams'} onPress={() => setCarbUnit('grams')} />
          <Chip label="Porciones" selected={carbUnit === 'portions'} onPress={() => setCarbUnit('portions')} />
        </Row>
        <Field label="Gramos por porción" value={gpp} onChangeText={setGpp} keyboardType="decimal-pad" />
        <T muted size={14}>Contar carbohidratos</T>
        <Row>
          <Chip label="Totales" selected={!net} onPress={() => setNet(false)} />
          <Chip label="Netos (sin fibra)" selected={net} onPress={() => setNet(true)} />
        </Row>
      </Card>

      <Card>
        <T bold size={18}>Alertas</T>
        <Row>
          <View style={{ flex: 1 }}><Field label="Hipo por debajo de" value={hypo} onChangeText={setHypo} keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Field label="Hiper por encima de" value={hyper} onChangeText={setHyper} keyboardType="decimal-pad" /></View>
        </Row>
        <Field label="Qué hacer ante una hipo" value={msg} onChangeText={setMsg} multiline style={{ minHeight: 100, textAlignVertical: 'top' }} />
      </Card>

      <Card>
        <T bold size={18}>Pantalla</T>
        <Row>
          <Chip label="Automático" selected={theme === 'system'} onPress={() => setTheme('system')} />
          <Chip label="Oscuro" selected={theme === 'dark'} onPress={() => setTheme('dark')} />
          <Chip label="Claro" selected={theme === 'light'} onPress={() => setTheme('light')} />
        </Row>
      </Card>

      <Button big title="Guardar" onPress={save} />
      <Button kind="secondary" title="Ver aviso legal" onPress={() => Alert.alert('Aviso legal', DISCLAIMER)} />
    </Screen>
  );
}
