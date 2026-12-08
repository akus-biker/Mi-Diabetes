import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import {
  carbsForGrams, countedCarbs, formatCarbs, formatNumber, isHighSugar, minuteOfDay, parseDecimal,
  portionsToGrams, selectSegment, suggestMealType, sumMealCarbs, validateMealCarbs,
} from '../../src/domain';
import { filterFoods, getFood, listFoods, type Food } from '../../src/data/repositories/foods';
import { pickedFood } from '../../src/features/foods/foodDraft';
import { listRepeatableMeals, type RepeatableMeal } from '../../src/data/repositories/meals';
import { useApp } from '../../src/features/app/AppContext';
import { mealFlow, useMealFlow } from '../../src/features/bolus/mealFlow';
import { MEAL_TYPES, SEGMENT_LABELS } from '../../src/i18n/es';
import { Banner, Button, Card, Chip, Field, Row, Screen, T } from '../../src/ui/components';
import { confirmAsync } from '../../src/ui/confirm';
import { usePalette } from '../../src/ui/theme';

export default function Carbos() {
  const db = useSQLiteContext();
  const { settings, profile } = useApp();
  const p = usePalette();
  const flow = useMealFlow();
  const [foods, setFoods] = useState<Food[]>([]);
  const [repeatable, setRepeatable] = useState<RepeatableMeal[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Food | null>(null);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<'servings' | 'grams'>('servings');
  const [manual, setManual] = useState('');

  useEffect(() => {
    listRepeatableMeals(db).then(setRepeatable);
  }, [db]);

  // Al volver del escáner o de "producto nuevo": recarga la lista y elige el producto.
  useFocusEffect(
    useCallback(() => {
      listFoods(db).then(setFoods);
      const id = pickedFood.take();
      if (id) getFood(db, id).then((f) => f && choose(f));
    }, [db]),
  );

  useEffect(() => {
    if (flow.mealType || !profile) return;
    const seg = selectSegment(profile.segments, minuteOfDay(new Date()));
    mealFlow.set({ mealType: suggestMealType(seg.label) });
  }, [flow.mealType, profile]);

  const results = useMemo(() => filterFoods(foods, query).slice(0, query ? 30 : 8), [foods, query]);
  const total = sumMealCarbs(flow.items, settings.useNetCarbs);
  const fmt = (g: number) => formatCarbs(g, settings.carbUnit, settings.gramsPerPortion);

  function choose(f: Food) {
    setSelected(f);
    setMode(f.servingG ? 'servings' : 'grams');
    setAmount(f.servingG ? '1' : '');
  }

  function addSelected() {
    if (!selected) return;
    const n = parseDecimal(amount);
    if (n === null || n <= 0) {
      Alert.alert('Cantidad', 'Escribí cuánto vas a comer.');
      return;
    }
    const grams = mode === 'servings' && selected.servingG ? n * selected.servingG : n;
    if (grams > 3000) {
      Alert.alert('Cantidad', 'Es demasiado. Revisá el número.');
      return;
    }
    const c = carbsForGrams(selected, grams);
    mealFlow.set({
      items: [...flow.items, { foodId: selected.id, name: selected.name, grams: Math.round(grams), ...c }],
      carbsConfirmed: false,
    });
    setSelected(null);
    setQuery('');
  }

  function addManual() {
    const n = parseDecimal(manual);
    if (n === null || n <= 0) return;
    const grams = settings.carbUnit === 'portions' ? portionsToGrams(n, settings.gramsPerPortion) : n;
    mealFlow.set({
      items: [...flow.items, { foodId: null, name: 'Carbohidratos a ojo', grams: null, carbsG: grams, fiberG: 0 }],
      carbsConfirmed: false,
    });
    setManual('');
  }

  async function next() {
    const v = validateMealCarbs(total);
    if (v.level === 'reject') {
      Alert.alert('Revisá los carbohidratos', v.message ?? '');
      return;
    }
    if (v.level === 'confirm') {
      const ok = await confirmAsync('Muchos carbohidratos', v.message ?? '');
      if (!ok) return;
      mealFlow.set({ carbsConfirmed: true });
    }
    router.push('/voy-a-comer/glucemia');
  }

  return (
    <Screen>
      <Row wrap>
        {MEAL_TYPES.map((m) => (
          <Chip key={m} label={SEGMENT_LABELS[m]} selected={flow.mealType === m} onPress={() => mealFlow.set({ mealType: m })} />
        ))}
      </Row>
      {flow.mealType === 'colacion' ? (
        <T muted size={14}>La colación usa su propio ratio y sensibilidad, sin importar la hora.</T>
      ) : null}

      {repeatable.length > 0 && flow.items.length === 0 ? (
        <>
          <T bold>Repetir una comida</T>
          {repeatable.map((r) => (
            <Pressable
              key={r.key}
              accessibilityRole="button"
              onPress={() => mealFlow.set({ items: r.items, carbsConfirmed: false })}
            >
              <Card style={{ paddingVertical: 10 }}>
                <T>{r.items.map((i) => i.name).join(' + ')}</T>
                <T muted size={14}>
                  {fmt(r.totalCarbsG)} · {SEGMENT_LABELS[r.mealType]} · {r.timesEaten > 1 ? `${r.timesEaten} veces` : 'la última vez'}
                </T>
              </Card>
            </Pressable>
          ))}
        </>
      ) : null}

      <Card>
        <T bold size={18}>Total: {fmt(total)}</T>
        {settings.useNetCarbs ? <T muted size={14}>Carbohidratos netos (sin fibra)</T> : null}
        {flow.items.map((it, idx) => (
          <Row key={idx} gap={8}>
            <View style={{ flex: 1 }}>
              <T>{it.name}{it.grams ? ` · ${it.grams} g` : ''}</T>
            </View>
            <T>{fmt(countedCarbs(it, settings.useNetCarbs))}</T>
            <Pressable
              accessibilityLabel={`Quitar ${it.name}`}
              hitSlop={12}
              onPress={() => mealFlow.set({ items: flow.items.filter((_, i) => i !== idx), carbsConfirmed: false })}
            >
              <T color={p.danger} bold>✕</T>
            </Pressable>
          </Row>
        ))}
      </Card>

      {selected ? (
        <Card>
          <T bold>{selected.name}</T>
          <T muted size={14}>
            {formatNumber(selected.carbsPer100g)} g de carbos cada 100 g
            {selected.source === 'local_ar' ? ' (valor aproximado)' : ''}
          </T>
          {isHighSugar(selected.sugarsPer100g) ? <Banner kind="warning">Tiene mucha azúcar: sube rápido.</Banner> : null}
          {selected.giLevel === 'high' ? <T color={p.warning} size={14}>Índice glucémico alto</T> : null}
          <Row wrap>
            {selected.servingG ? (
              <Chip
                label={`Porciones (${selected.servingLabel ?? ''} = ${selected.servingG} g)`}
                selected={mode === 'servings'}
                onPress={() => setMode('servings')}
              />
            ) : null}
            <Chip label="Gramos" selected={mode === 'grams'} onPress={() => setMode('grams')} />
          </Row>
          <Field
            autoFocus
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder={mode === 'grams' ? 'Gramos' : 'Cantidad'}
            onSubmitEditing={addSelected}
          />
          <Row>
            <View style={{ flex: 1 }}><Button kind="secondary" title="Cancelar" onPress={() => setSelected(null)} /></View>
            <View style={{ flex: 1 }}><Button title="Agregar" onPress={addSelected} /></View>
          </Row>
        </Card>
      ) : (
        <>
          <Row>
            <View style={{ flex: 1 }}>
              <Field value={query} onChangeText={setQuery} placeholder="Buscar alimento (ej. pan, banana)" />
            </View>
            <Button
              kind="secondary"
              title="▮▯▮ Escanear"
              accessibilityHint="Escanear el código de barras del paquete"
              onPress={() => router.push({ pathname: '/alimentos/escanear', params: { para: 'comida' } })}
            />
          </Row>
          {results.map((f) => (
            <Pressable key={f.id} accessibilityRole="button" onPress={() => choose(f)}>
              <Card style={{ paddingVertical: 10 }}>
                <T>{f.isFavorite ? '★ ' : ''}{f.name}{f.brand ? ` · ${f.brand}` : ''}</T>
                <T muted size={14}>
                  {f.servingG ? `${f.servingLabel}: ${fmt(carbsForGrams(f, f.servingG).carbsG)}` : `${formatNumber(f.carbsPer100g)} g c/100 g`}
                </T>
              </Card>
            </Pressable>
          ))}
          <Row>
            <View style={{ flex: 1 }}>
              <Field
                value={manual}
                onChangeText={setManual}
                keyboardType="decimal-pad"
                placeholder={settings.carbUnit === 'portions' ? 'Porciones a ojo' : 'Gramos de carbos a ojo'}
                onSubmitEditing={addManual}
              />
            </View>
            <Button kind="secondary" title="Sumar" onPress={addManual} />
          </Row>
        </>
      )}

      <Button big title={total > 0 ? 'Siguiente' : 'Sin comida (solo corregir)'} onPress={next} />
    </Screen>
  );
}
