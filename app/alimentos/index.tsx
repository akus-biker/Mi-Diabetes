import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { carbsForGrams, formatCarbs, formatNumber, isHighSugar } from '../../src/domain';
import { filterFoods, listFoods, toggleFavoriteFood, type Food } from '../../src/data/repositories/foods';
import { useApp } from '../../src/features/app/AppContext';
import { Button, Card, Field, Row, Screen, T } from '../../src/ui/components';
import { usePalette } from '../../src/ui/theme';

export default function Alimentos() {
  const db = useSQLiteContext();
  const { settings } = useApp();
  const p = usePalette();
  const [foods, setFoods] = useState<Food[]>([]);
  const [query, setQuery] = useState('');

  const load = useCallback(() => {
    listFoods(db).then(setFoods);
  }, [db]);
  useFocusEffect(load);

  const results = useMemo(() => filterFoods(foods, query).slice(0, 60), [foods, query]);
  const fmt = (g: number) => formatCarbs(g, settings.carbUnit, settings.gramsPerPortion);

  return (
    <Screen>
      <Button title="▮▯▮ Escanear código de barras" onPress={() => router.push('/alimentos/escanear')} />
      <Row>
        <View style={{ flex: 1 }}>
          <Button kind="secondary" icon="camera-outline" title="Foto de etiqueta" onPress={() => router.push({ pathname: '/alimentos/nuevo', params: { foto: 'camara' } })} />
        </View>
        <View style={{ flex: 1 }}>
          <Button kind="secondary" title="+ A mano" onPress={() => router.push('/alimentos/nuevo')} />
        </View>
      </Row>
      <Field value={query} onChangeText={setQuery} placeholder="Buscar" />
      {results.map((f) => {
        const carbs = settings.useNetCarbs ? f.carbsPer100g - (f.fiberPer100g ?? 0) : f.carbsPer100g;
        return (
          <Card key={f.id} style={{ paddingVertical: 10 }}>
            <Row gap={10}>
              <View style={{ flex: 1, gap: 2 }}>
                <T>{f.name}{f.brand ? ` · ${f.brand}` : ''}</T>
                <T muted size={14}>
                  {formatNumber(carbs)} g {settings.useNetCarbs ? 'netos ' : ''}c/100 g
                  {f.servingG ? ` · ${f.servingLabel}: ${fmt(carbsForGrams(f, f.servingG).carbsG)}` : ''}
                </T>
                <Row gap={8}>
                  {f.source === 'user' ? <T size={12} color={p.primary}>Propio</T> : null}
                  {f.source === 'local_ar' ? <T size={12} muted>Aproximado</T> : null}
                  {f.source === 'off' ? <T size={12} color={p.primary}>Open Food Facts</T> : null}
                  {f.barcode ? <T size={12} muted>Con código</T> : null}
                  {isHighSugar(f.sugarsPer100g) ? <T size={12} color={p.warning}>Mucha azúcar</T> : null}
                  {f.giLevel === 'high' ? <T size={12} color={p.warning}>IG alto</T> : null}
                </Row>
              </View>
              <Pressable
                hitSlop={12}
                accessibilityLabel={f.isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
                onPress={async () => {
                  await toggleFavoriteFood(db, f.id, !f.isFavorite);
                  load();
                }}
              >
                <T size={26} color={f.isFavorite ? p.warning : p.muted}>{f.isFavorite ? '★' : '☆'}</T>
              </Pressable>
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
