import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import { formatNumber, isValidBarcode } from '../../src/domain';
import { findFoodByBarcode, type Food } from '../../src/data/repositories/foods';
import { foodDraft, pickedFood } from '../../src/features/foods/foodDraft';
import { lookupOpenFoodFacts } from '../../src/services/foods/openFoodFacts';
import { Banner, Button, Card, Row, Screen, T } from '../../src/ui/components';

type Phase =
  | { kind: 'scanning' }
  | { kind: 'searching'; code: string }
  | { kind: 'saved'; food: Food };

/**
 * Escáner de código de barras.
 * 1) Busca en los productos guardados en el teléfono (anda sin internet).
 * 2) Si no está, lo busca en Open Food Facts y lo manda al formulario para revisarlo.
 * Parámetro `para=comida`: al elegir el producto, vuelve a "Voy a comer" con él.
 */
export default function Escanear() {
  const db = useSQLiteContext();
  const { para } = useLocalSearchParams<{ para?: string }>();
  const forMeal = para === 'comida';
  const [permission, requestPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>({ kind: 'scanning' });
  const [torch, setTorch] = useState(false);
  const busy = useRef(false);

  async function onScanned(r: BarcodeScanningResult) {
    const code = r.data.trim();
    if (busy.current || !isValidBarcode(code)) return; // lectura fallada: sigue mirando
    busy.current = true;
    setPhase({ kind: 'searching', code });
    try {
      await handleCode(code);
    } catch {
      scanAgain();
    }
  }

  async function handleCode(code: string) {
    const saved = await findFoodByBarcode(db, code);
    if (saved) {
      if (forMeal) {
        pickedFood.set(saved.id);
        router.back();
        return;
      }
      setPhase({ kind: 'saved', food: saved });
      return;
    }

    const off = await lookupOpenFoodFacts(code);
    if (off.kind === 'found') {
      const f = off.food;
      foodDraft.set({
        origin: f.carbsPer100g === null ? 'off_no_carbs' : 'off',
        barcode: code, name: f.name, brand: f.brand,
        carbsPer100g: f.carbsPer100g, sugarsPer100g: f.sugarsPer100g, fiberPer100g: f.fiberPer100g,
        kcalPer100g: f.kcalPer100g, proteinPer100g: f.proteinPer100g, fatPer100g: f.fatPer100g,
        servingG: f.servingG, servingLabel: f.servingLabel, warnings: f.warnings,
      });
    } else {
      foodDraft.set({ origin: off.kind === 'offline' ? 'barcode_offline' : 'barcode_unknown', barcode: code });
    }
    router.replace({ pathname: '/alimentos/nuevo', params: forMeal ? { para: 'comida' } : {} });
  }

  function scanAgain() {
    busy.current = false;
    setPhase({ kind: 'scanning' });
  }

  if (!permission) return <Screen><ActivityIndicator /></Screen>;

  if (!permission.granted) {
    return (
      <Screen>
        <T>Para leer el código de barras, la app necesita usar la cámara.</T>
        {permission.canAskAgain ? (
          <Button big title="Permitir la cámara" onPress={requestPermission} />
        ) : (
          <>
            <T muted>Lo negaste antes. Activalo en los ajustes del teléfono: Permisos → Cámara.</T>
            <Button title="Abrir ajustes" onPress={() => Linking.openSettings()} />
          </>
        )}
      </Screen>
    );
  }

  if (phase.kind === 'saved') {
    const f = phase.food;
    return (
      <Screen>
        <Banner kind="info">Ya lo tenías guardado en el teléfono.</Banner>
        <Card>
          <T bold size={18}>{f.name}{f.brand ? ` · ${f.brand}` : ''}</T>
          <T>{formatNumber(f.carbsPer100g)} g de carbohidratos cada 100 g</T>
          {f.servingG ? <T muted>{f.servingLabel}</T> : null}
        </Card>
        <Button big title="Escanear otro" onPress={scanAgain} />
        <Button kind="secondary" title="Listo" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
        onBarcodeScanned={phase.kind === 'scanning' ? onScanned : undefined}
      />
      <View style={[styles.frameWrap, { pointerEvents: 'none' }]}>
        <View style={styles.frame} />
      </View>
      <View style={styles.bottom}>
        {phase.kind === 'searching' ? (
          <Card>
            <Row gap={12}>
              <ActivityIndicator />
              <T>Buscando {phase.code}…</T>
            </Row>
          </Card>
        ) : (
          <Card>
            <T>Apuntá al código de barras del paquete. Se lee solo.</T>
            <Row>
              <View style={{ flex: 1 }}>
                <Button kind="secondary" title={torch ? 'Apagar linterna' : 'Linterna'} onPress={() => setTorch(!torch)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  kind="secondary"
                  title="Cargar a mano"
                  onPress={() => router.replace({ pathname: '/alimentos/nuevo', params: forMeal ? { para: 'comida' } : {} })}
                />
              </View>
            </Row>
          </Card>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frameWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { width: '80%', height: 160, borderWidth: 3, borderColor: '#fff', borderRadius: 16 },
  bottom: { position: 'absolute', left: 16, right: 16, bottom: 32 },
});
