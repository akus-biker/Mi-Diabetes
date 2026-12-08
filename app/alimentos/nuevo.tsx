import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { formatNumber, parseDecimal, parseNutritionLabel } from '../../src/domain';
import { createUserFood } from '../../src/data/repositories/foods';
import { foodDraft, pickedFood, type FoodDraft } from '../../src/features/foods/foodDraft';
import { photographLabel, type PhotoSource } from '../../src/services/ocr/labelOcr';
import { Banner, Button, Card, Chip, Field, Row, Screen, T } from '../../src/ui/components';
import { confirmAsync, showError } from '../../src/ui/confirm';

const str = (v: number | null | undefined) => (v == null ? '' : formatNumber(v));

/**
 * Producto nuevo: a mano, desde el escáner (Open Food Facts) o leyendo la foto de la etiqueta.
 * Parámetros: `para=comida` (al guardar vuelve a "Voy a comer" con el producto elegido),
 * `foto=camara` (abre la cámara apenas entra).
 */
export default function NuevoAlimento() {
  const db = useSQLiteContext();
  const params = useLocalSearchParams<{ para?: string; foto?: string }>();
  const [draft] = useState<FoodDraft | null>(() => foodDraft.take());

  const [name, setName] = useState(draft?.name ?? '');
  const [brand, setBrand] = useState(draft?.brand ?? '');
  const [per, setPer] = useState<'100g' | 'serving'>(draft?.carbsPer100g != null ? '100g' : 'serving');
  const [servingG, setServingG] = useState(str(draft?.servingG));
  const [servingLabel, setServingLabel] = useState(draft?.servingLabel ?? '');
  const [carbs, setCarbs] = useState(str(draft?.carbsPer100g));
  const [sugars, setSugars] = useState(str(draft?.sugarsPer100g));
  const [fiber, setFiber] = useState(str(draft?.fiberPer100g));
  // De dónde salieron los números: si no los tipeó la persona, pedimos confirmación al guardar.
  const [filledBy, setFilledBy] = useState<'off' | 'ocr' | null>(draft?.origin === 'off' ? 'off' : null);
  const [warnings, setWarnings] = useState<string[]>(draft?.warnings ?? []);
  const [ocrLines, setOcrLines] = useState<string[] | null>(null);
  const [showText, setShowText] = useState(false);
  const [reading, setReading] = useState(false);
  const autoOpened = useRef(false);

  useEffect(() => {
    if (params.foto === 'camara' && !autoOpened.current) {
      autoOpened.current = true;
      readLabel('camera');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function readLabel(source: PhotoSource) {
    setReading(true);
    const r = await photographLabel(source);
    setReading(false);
    if (r.kind === 'canceled') return;
    if (r.kind === 'no_permission') {
      Alert.alert('Cámara', 'Para sacar la foto, permití el uso de la cámara en los ajustes del teléfono.');
      return;
    }
    if (r.kind === 'unsupported' || r.kind === 'error') {
      Alert.alert('No se pudo leer', 'No pude leer la foto. Cargá los números a mano.');
      return;
    }
    const label = parseNutritionLabel(r.blocks);
    setOcrLines(label.lines);
    if (label.lines.length === 0) {
      Alert.alert('No vi texto', 'Probá de nuevo con más luz, de frente y recortando solo la tabla.');
      return;
    }
    setPer(label.basis);
    if (label.servingG != null) setServingG(str(label.servingG));
    if (label.servingLabel) setServingLabel(label.servingLabel);
    setCarbs(str(label.carbs));
    setSugars(str(label.sugars));
    setFiber(str(label.fiber));
    setWarnings(label.warnings);
    setFilledBy('ocr');
  }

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
    const r1 = (v: number) => Math.round(v * factor * 10) / 10;
    const s = opt(sugars);
    const f = opt(fiber);
    const carbsPer100g = r1(c);

    if (filledBy) {
      // Los números los puso la app (Open Food Facts o la foto): la persona confirma que coinciden.
      const where = filledBy === 'off' ? 'Open Food Facts' : 'la foto';
      const lines = [
        `Carbohidratos: ${formatNumber(c)} g ${per === 'serving' ? `por porción de ${formatNumber(sg!)} g` : 'cada 100 g'}`,
        per === 'serving' ? `(son ${formatNumber(carbsPer100g)} g cada 100 g)` : null,
        s !== null ? `Azúcares: ${formatNumber(s)} g` : null,
        f !== null ? `Fibra: ${formatNumber(f)} g` : null,
        '',
        `Estos números salieron de ${where}. ¿Coinciden con la etiqueta del paquete?`,
      ].filter((l) => l !== null);
      const ok = await confirmAsync('¿Está bien?', lines.join('\n'), 'Sí, coinciden');
      if (!ok) return;
    }

    try {
      const id = await createUserFood(db, {
        source: filledBy === 'off' ? 'off' : 'user',
        barcode: draft?.barcode ?? null,
        name, brand,
        carbsPer100g,
        sugarsPer100g: s === null ? null : r1(s),
        fiberPer100g: f === null ? null : r1(f),
        kcalPer100g: filledBy === 'off' ? draft?.kcalPer100g ?? null : null,
        proteinPer100g: filledBy === 'off' ? draft?.proteinPer100g ?? null : null,
        fatPer100g: filledBy === 'off' ? draft?.fatPer100g ?? null : null,
        servingG: sg,
        servingLabel: servingLabel || (sg ? `1 porción (${formatNumber(sg)} g)` : null),
      });
      if (params.para === 'comida') pickedFood.set(id);
      router.back();
    } catch (e) {
      showError(e);
    }
  }

  return (
    <Screen>
      {draft ? <DraftBanner draft={draft} /> : null}

      <Field label="Nombre" value={name} onChangeText={setName} placeholder="Ej.: Galletitas de avena" />
      <Field label="Marca (opcional)" value={brand} onChangeText={setBrand} />
      {draft?.barcode ? <T muted size={14}>Código de barras: {draft.barcode}</T> : null}

      <Card>
        <T bold>Leer la etiqueta con la cámara</T>
        <T muted size={14}>
          Sacale foto a la tabla nutricional, de frente y con buena luz. Después recortá solo la tabla.
          La foto no se guarda.
        </T>
        {reading ? (
          <Row gap={12}><ActivityIndicator /><T>Leyendo la etiqueta…</T></Row>
        ) : (
          <Row>
            <View style={{ flex: 1 }}><Button icon="camera-outline" title="Sacar foto" onPress={() => readLabel('camera')} /></View>
            <View style={{ flex: 1 }}><Button kind="secondary" title="De la galería" onPress={() => readLabel('gallery')} /></View>
          </Row>
        )}
      </Card>

      {filledBy === 'ocr' ? (
        <Banner kind="warning">
          <T bold>Revisá cada número contra la etiqueta.</T>
          <T>La lectura automática se puede equivocar. Corregí lo que haga falta antes de guardar.</T>
          {warnings.map((w) => <T key={w}>• {w}</T>)}
        </Banner>
      ) : null}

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

      {ocrLines && ocrLines.length > 0 ? (
        <Card>
          <Button kind="secondary" title={showText ? 'Ocultar el texto leído' : 'Ver el texto que leyó la cámara'} onPress={() => setShowText(!showText)} />
          {showText ? <T muted size={14}>{ocrLines.join('\n')}</T> : null}
        </Card>
      ) : null}

      <Button big title="Guardar" onPress={save} />
    </Screen>
  );
}

function DraftBanner({ draft }: { draft: FoodDraft }) {
  switch (draft.origin) {
    case 'off':
      return (
        <Banner kind="info">
          <T bold>Lo encontré en Open Food Facts.</T>
          <T>Es una base que carga la gente: compará los números con la etiqueta antes de guardar. Vienen cada 100 g.</T>
          {(draft.warnings ?? []).map((w) => <T key={w}>• {w}</T>)}
        </Banner>
      );
    case 'off_no_carbs':
      return (
        <Banner kind="warning">
          <T bold>Encontré el producto, pero sin los carbohidratos.</T>
          <T>Sacale una foto a la etiqueta o cargalos a mano.</T>
        </Banner>
      );
    case 'barcode_offline':
      return (
        <Banner kind="warning">
          <T bold>Sin internet: no lo pude buscar.</T>
          <T>Cargalo con una foto de la etiqueta o a mano. Queda guardado con su código y la próxima vez lo encontrás al toque, aunque no haya señal.</T>
        </Banner>
      );
    case 'barcode_unknown':
      return (
        <Banner kind="info">
          <T bold>Este código no está en Open Food Facts.</T>
          <T>Cargalo con una foto de la etiqueta o a mano. Queda guardado con su código para la próxima.</T>
        </Banner>
      );
  }
}
