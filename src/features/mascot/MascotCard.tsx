import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  formatGlucose, MASCOT_NAMES, mascotState, reactionToNewReading, type GlucoseUnit, type MascotKind,
} from '../../domain';
import { T } from '../../ui/components';
import { PressScale, tap } from '../../ui/motion';
import { cardShadow, usePalette } from '../../ui/theme';
import { Mascot } from './Mascot';

/** Frases al tocarla (solo cuando está todo bien: con una baja o alta, el mensaje importante no se tapa). */
const TICKLES = ['¡Jaja, cosquillas!', '¡Estamos juntos en esto!', 'Vos podés.', '¡Qué lindo verte!', 'Un día a la vez.'];

type Reading = { valueMgdl: number; ts: number };

/**
 * La mascota en el inicio: su cara y un globito con lo que te dice según tu última glucemia.
 * Si recién cargaste una (hace menos de 2 minutos), te dice algo sobre esa medición.
 */
export function MascotCard({
  kind, last, recent, unit, hypo, hyper, low, high,
}: {
  kind: MascotKind; last: Reading | null; recent: Reading[]; unit: GlucoseUnit;
  hypo: number; hyper: number; low: number; high: number;
}) {
  const p = usePalette();
  const [taps, setTaps] = useState(0);
  const now = Date.now();
  const base = useMemo(
    () => mascotState({ last, recent, hypo, hyper, rangeLow: low, rangeHigh: high, nowMs: now }),
    [last, recent, hypo, hyper, low, high, Math.floor(now / 60_000)],
  );
  const justSaved = last && now - last.ts < 2 * 60_000 ? reactionToNewReading(last.valueMgdl, hypo, low, high, hyper) : null;
  const state = justSaved ? { ...base, ...justSaved } : base;
  const calm = state.mood === 'happy' || state.mood === 'proud' || state.mood === 'sleepy';
  const message = taps > 0 && calm ? TICKLES[(taps - 1) % TICKLES.length] : state.message;
  const bubbleBg = state.mood === 'worried' ? p.hypoBg : state.mood === 'tired' ? p.hyperBg : p.soft;

  return (
    <View style={[{ backgroundColor: p.card, borderRadius: 24, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }, cardShadow(p)]}>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={`Tocar a ${MASCOT_NAMES[kind]}`}
        scaleTo={0.92}
        onPress={() => {
          tap('light');
          setTaps((t) => t + 1);
        }}
      >
        <Mascot kind={kind} mood={state.mood} size={92} bump={taps} value={last ? formatGlucose(last.valueMgdl, unit) : undefined} />
      </PressScale>
      <View style={{ flex: 1, gap: 8 }}>
        <View style={{ backgroundColor: bubbleBg, borderRadius: 18, borderTopLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 10 }} accessibilityLiveRegion="polite">
          <T size={13} bold color={p.primary}>{MASCOT_NAMES[kind]}</T>
          <T size={15}>{message}</T>
        </View>
        {state.action ? (
          <PressScale
            accessibilityRole="button"
            onPress={() => router.push(state.action!.url as Href)}
            style={{ alignSelf: 'flex-start', backgroundColor: p.primary, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 }}
          >
            <T size={14} bold color={p.primaryText}>{state.action.label}</T>
          </PressScale>
        ) : null}
      </View>
    </View>
  );
}
