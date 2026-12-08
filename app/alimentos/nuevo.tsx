import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { parseDecimal } from '../../src/domain';
import { createUserFood } from '../../src/data/repositories/foods';
import { Button, Card, Chip, Field, Row, Screen, T } from '../../src/ui/components';
import { showError } from '../../src/ui/confirm';

export default function NuevoAlimento() {
  const db = useSQLiteContext();
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [per, setPer] = useState<'100g' | 'serving'>('serving');
  const [servingG, setServingG] = useState('');
  const [servingLabel, setServingLabel] = useState('');
  const [carbs, setCarbs] = useState('');
  const [sugars, setSugars] = useState('');
  const [fiber, setFiber] = useState('');

  async function save() {
    const opt = (t: string) => (t.trim() === '' ? null : parseDecimal(t));
    const c = parseDecimal(carbs);
    const sg = opt(servingG);
    if (c === null) {
      Alert.alert('Falta un dato', 'Cargá los carbohidratos.');
      return;
    }
    if (per === 'serving' && !sg) {
      Alert.alert('Falta un dato', 'Para cargar por porción, poné cuántos gramos tiene la porción.');
      return;
    }
    // Todo se guarda cada 100 g.
    const factor = per === 'serving' && sg ? 100 / sg : 1;
    const s = opt(sugars);
    const f = opt(fiber);
    try {
      await createUserFood(db, {
        name, brand,
        carbsPer100g: Math.round(c * factor * 10) / 10,
        sugarsPer100g: s === null ? null : Math.round(s * factor * 10) / 10,
        fiberPer100g: f === null ? null : Math.round(f * factor * 10) / 10,
        servingG: sg,
        servingLabel: servingLabel || (sg ? `1 porción (${sg} g)` : null),
      });
      router.back();
    } catch (e) {
      showError(e);
    }
  }

  return (
    <Screen>
      <Field label="Nombre" value={name} onChangeText={setName} placeholder="Ej.: Galletitas de avena" />
      <Field label="Marca (opcional)" value={brand} onChangeText={setBrand} />
      <Card>
        <T bold>Porción</T>
        <Row>
          <View style={{ flex: 1 }}><Field label="Gramos" value={servingG} onChangeText={setServingG} keyboardType="decimal-pad" /></View>
          <View style={{ flex: 2 }}><Field label="Cómo la llamás" value={servingLabel} onChangeText={setServingLabel} placeholder="Ej.: 3 galletitas" /></View>
        </Row>
      </Card>
      <Card>
        <T bold>Tabla nutricional</T>
        <T muted size={14}>Copiá los valores de la etiqueta. ¿Están por porción o cada 100 g?</T>
        <Row>
          <Chip label="Por porción" selected={per === 'serving'} onPress={() => setPer('serving')} />
          <Chip label="Cada 100 g" selected={per === '100g'} onPress={() => setPer('100g')} />
        </Row>
        <Field label="Carbohidratos (g)" value={carbs} onChangeText={setCarbs} keyboardType="decimal-pad" />
        <Row>
          <View style={{ flex: 1 }}><Field label="Azúcares (g)" value={sugars} onChangeText={setSugars} keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Field label="Fibra (g)" value={fiber} onChangeText={setFiber} keyboardType="decimal-pad" /></View>
        </Row>
      </Card>
      <Button big title="Guardar" onPress={save} />
    </Screen>
  );
}
