import { usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatGlucose, MASCOT_NAMES, tapMessage } from '../../domain';
import { useApp } from '../app/AppContext';
import { T } from '../../ui/components';
import { tap } from '../../ui/motion';
import { cardShadow, usePalette } from '../../ui/theme';
import { Mascot } from './Mascot';
import { useMascotState } from './useMascotState';

/**
 * La mascota chiquita arriba a la derecha de cada pantalla. Se mueve sola y, al tocarla,
 * hace una travesura y muestra un globito con un consejo de esa pantalla
 * (o el aviso importante si tu glucemia está baja o alta).
 */
export function HeaderMascot() {
  const { settings } = useApp();
  const p = usePalette();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { state, last } = useMascotState();
  const [bump, setBump] = useState(0);
  const [bubble, setBubble] = useState<string | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (hide.current) clearTimeout(hide.current); }, []);

  if (!settings.mascot.enabled) return null;
  const kind = settings.mascot.kind;
  const urgent = state.mood === 'worried' || state.mood === 'tired';
  const bubbleBg = state.mood === 'worried' ? p.hypoBg : state.mood === 'tired' ? p.hyperBg : p.card;

  const onPress = () => {
    tap('light');
    setBump((b) => b + 1);
    setBubble(tapMessage(state, path, bump + Math.floor(Date.now() / 1000)));
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => setBubble(null), urgent ? 8000 : 4500);
  };

  return (
    <>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${MASCOT_NAMES[kind]}: tocá para un consejo`}
        hitSlop={8}
        style={{ marginRight: 4 }}
      >
        <Mascot kind={kind} mood={state.mood} size={44} bump={bump} value={last ? formatGlucose(last.valueMgdl, settings.glucoseUnit) : undefined} />
      </Pressable>
      <Modal visible={bubble !== null} transparent animationType="fade" onRequestClose={() => setBubble(null)}>
        <Pressable style={{ flex: 1 }} onPress={() => setBubble(null)} accessibilityLabel="Cerrar">
          <View
            style={[
              {
                position: 'absolute', top: insets.top + 54, right: 12, maxWidth: 280,
                backgroundColor: bubbleBg, borderRadius: 18, borderTopRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10,
              },
              cardShadow(p, true),
            ]}
            accessibilityLiveRegion="polite"
          >
            <T size={13} bold color={p.primary}>{MASCOT_NAMES[kind]}</T>
            <T size={15}>{bubble}</T>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
