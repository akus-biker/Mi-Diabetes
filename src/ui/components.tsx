import { useState, type ReactNode } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PressScale } from './motion';
import { cardShadow, FONT, RADIUS, usePalette, type Palette } from './theme';

export type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

/** Ícono de línea (Material Community Icons). */
export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const p = usePalette();
  return <MaterialCommunityIcons name={name} size={size} color={color ?? p.primary} />;
}

/** Ícono dentro de un círculo de color suave. */
export function IconBadge({ name, color, size = 40 }: { name: IconName; color?: string; size?: number }) {
  const p = usePalette();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: p.soft, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={size * 0.55} color={color} />
    </View>
  );
}

export function Screen({ children, scroll = true, top }: { children: ReactNode; scroll?: boolean; top?: boolean }) {
  const p = usePalette();
  const body = <View style={styles.inner}>{children}</View>;
  return (
    <SafeAreaView edges={top ? ['top', 'bottom', 'left', 'right'] : ['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: p.bg }}>
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  return (
    <View style={[styles.card, { backgroundColor: p.card }, cardShadow(p), style]}>{children}</View>
  );
}

export function T({
  children, muted, size = 16, bold, color, center,
}: { children: ReactNode; muted?: boolean; size?: number; bold?: boolean; color?: string; center?: boolean }) {
  const p = usePalette();
  return (
    <Text
      style={{
        color: color ?? (muted ? p.muted : p.text),
        fontSize: size,
        fontFamily: FONT,
        fontWeight: bold ? (size >= 28 ? '800' : '700') : '400',
        textAlign: center ? 'center' : 'left',
      }}
    >
      {children}
    </Text>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'danger';
export function Button({
  title, onPress, kind = 'primary', big, disabled, accessibilityHint, icon,
}: {
  title: string; onPress: () => void; kind?: ButtonKind; big?: boolean; disabled?: boolean; accessibilityHint?: string;
  icon?: IconName;
}) {
  const p = usePalette();
  const bg = kind === 'primary' ? p.primary : kind === 'danger' ? p.danger : p.card;
  const fg = kind === 'secondary' ? p.text : p.primaryText;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      haptic={big ? 'medium' : 'light'}
      style={[
        styles.button,
        big && styles.buttonBig,
        { backgroundColor: bg, borderColor: bg, opacity: disabled ? 0.4 : 1 },
        kind === 'secondary' ? cardShadow(p) : big ? cardShadow(p, true) : null,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {icon ? <Icon name={icon} size={big ? 28 : 22} color={kind === 'secondary' ? p.primary : fg} /> : null}
        <Text style={{ color: fg, fontSize: big ? 22 : 17, fontWeight: '700', fontFamily: FONT, textAlign: 'center', flexShrink: 1 }}>{title}</Text>
      </View>
    </PressScale>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      haptic="light"
      scaleTo={0.92}
      style={[
        styles.chip,
        { borderColor: selected ? p.primary : p.border, backgroundColor: selected ? p.primary : p.card },
      ]}
    >
      <Text style={{ color: selected ? p.primaryText : p.text, fontSize: 16, fontFamily: FONT, fontWeight: selected ? '600' : '400' }}>{label}</Text>
    </PressScale>
  );
}

export function Row({ children, gap = 8, wrap }: { children: ReactNode; gap?: number; wrap?: boolean }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: wrap ? 'wrap' : 'nowrap' }}>{children}</View>;
}

/**
 * Botón "ⓘ" que despliega una explicación corta. Sirve al lado de un título o casillero.
 */
export function HelpButton({ open, onPress, label }: { open: boolean; onPress: () => void; label: string }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ayuda: ${label}`}
      accessibilityState={{ expanded: open }}
      hitSlop={10}
      onPress={onPress}
      style={[styles.helpBtn, { borderColor: p.primary, backgroundColor: open ? p.primary : 'transparent' }]}
    >
      <Text style={{ color: open ? p.primaryText : p.primary, fontSize: 14, fontWeight: '700', fontFamily: FONT }}>?</Text>
    </Pressable>
  );
}

export function HelpBox({ children }: { children: ReactNode }) {
  const p = usePalette();
  return (
    <View style={[styles.helpBox, { borderColor: p.primary, backgroundColor: p.soft }]}>
      {typeof children === 'string' ? <T size={15}>{children}</T> : children}
    </View>
  );
}

/** Título con su botón de ayuda; al tocarlo muestra la explicación abajo. */
export function LabelWithHelp({ label, help, size = 14, bold, muted = true }: { label: string; help: ReactNode; size?: number; bold?: boolean; muted?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Row gap={8}>
        <View style={{ flexShrink: 1 }}><T muted={muted} size={size} bold={bold}>{label}</T></View>
        <HelpButton open={open} onPress={() => setOpen((o) => !o)} label={label} />
      </Row>
      {open ? <HelpBox>{help}</HelpBox> : null}
    </View>
  );
}

export function Field({
  label, hint, help, big, style, ...input
}: TextInputProps & { label?: string; hint?: string; help?: ReactNode; big?: boolean }) {
  const p = usePalette();
  return (
    <View style={{ gap: 4, flex: style ? undefined : undefined }}>
      {label && help ? <LabelWithHelp label={label} help={help} /> : label ? <T muted size={14}>{label}</T> : null}
      <TextInput
        placeholderTextColor={p.muted}
        {...input}
        style={[
          styles.input,
          big && styles.inputBig,
          { color: p.text, borderColor: p.border, backgroundColor: p.card, fontFamily: FONT },
          style,
        ]}
      />
      {hint ? <T muted size={12}>{hint}</T> : null}
    </View>
  );
}

export function Banner({ kind, children }: { kind: 'danger' | 'warning' | 'info'; children: ReactNode }) {
  const p = usePalette();
  const color = kind === 'danger' ? p.danger : kind === 'warning' ? p.warning : p.primary;
  const bg = kind === 'danger' ? p.hypoBg : kind === 'warning' ? p.hyperBg : p.soft;
  const icon: IconName = kind === 'info' ? 'information-outline' : 'alert-circle-outline';
  return (
    <View accessibilityRole="alert" style={[styles.banner, { borderColor: color, backgroundColor: bg }]}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Icon name={icon} size={24} color={color} />
        <View style={{ flex: 1, gap: 6 }}>
          {typeof children === 'string' ? <T color={p.text}>{children}</T> : children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  inner: { padding: 16, gap: 14 },
  card: { borderRadius: RADIUS, padding: 16, gap: 8 },
  button: {
    minHeight: 52, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonBig: { minHeight: 72, borderRadius: RADIUS },
  chip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, minHeight: 40 },
  input: { borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, fontSize: 18, minHeight: 48 },
  inputBig: { fontSize: 44, fontWeight: '700', textAlign: 'center', minHeight: 84 },
  helpBtn: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  helpBox: { borderLeftWidth: 4, borderRadius: 10, padding: 10, gap: 6 },
  banner: { borderLeftWidth: 4, borderRadius: 18, padding: 14, gap: 6 },
  tile: { borderRadius: RADIUS, padding: 14, gap: 12, minHeight: 72, flexDirection: 'row', alignItems: 'center' },
});

/** Título de tarjeta con ícono a la izquierda. */
export function CardTitle({ icon, children, color }: { icon: IconName; children: ReactNode; color?: string }) {
  return (
    <Row gap={10}>
      <IconBadge name={icon} color={color} size={36} />
      <View style={{ flex: 1 }}><T bold size={18}>{children}</T></View>
    </Row>
  );
}

/**
 * Una línea del historial que se puede tocar para editarla. El ícono marca el tipo y su color el estado.
 * Con `grouped` va sin tarjeta propia (varias líneas dentro de una misma tarjeta, separadas por una línea fina).
 */
export function HistoryRow({ time, text, onPress, icon, iconColor, grouped, first }: {
  time: string; text: string; onPress: () => void; icon?: IconName; iconColor?: string; grouped?: boolean; first?: boolean;
}) {
  const p = usePalette();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityHint="Abre el registro para corregirlo o borrarlo"
      onPress={onPress}
      scaleTo={0.98}
      style={grouped
        ? { paddingVertical: 12, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderTopColor: p.border }
        : [styles.card, { backgroundColor: p.card, paddingVertical: 12 }, cardShadow(p)]}
    >
      <Row gap={12}>
        {icon ? <IconBadge name={icon} color={iconColor} size={36} /> : null}
        <View style={{ flex: 1 }}><T size={15}>{text}</T></View>
        <T muted size={13}>{time}</T>
        <Icon name="chevron-right" size={20} color={p.muted} />
      </Row>
    </PressScale>
  );
}

/** Ícono dentro de un cuadrado redondeado de color (estilo Suave). */
export function IconSquircle({ name, color, bg, size = 42 }: { name: IconName; color: string; bg: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.33, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <MaterialCommunityIcons name={name} size={size * 0.52} color={color} />
    </View>
  );
}

/** Botón tipo mosaico con su ícono de color y el texto al lado (inicio). */
export function Tile({ title, icon, accent, onPress }: {
  title: string; icon: IconName; accent?: keyof Palette['accents']; onPress: () => void;
}) {
  const p = usePalette();
  const [fg, bg] = accent ? p.accents[accent] : [p.primary, p.soft];
  return (
    <PressScale
      accessibilityRole="button"
      onPress={onPress}
      haptic="light"
      outerStyle={{ flex: 1 }}
      style={[styles.tile, { backgroundColor: p.card }, cardShadow(p)]}
    >
      <IconSquircle name={icon} color={fg} bg={bg} />
      <View style={{ flex: 1 }}><T bold size={16}>{title}</T></View>
    </PressScale>
  );
}

/** Acceso chico con ícono y etiqueta, para una fila de atajos. */
export function Shortcut({ title, icon, onPress }: { title: string; icon: IconName; onPress: () => void }) {
  return (
    <PressScale
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={4}
      haptic="light"
      scaleTo={0.9}
      outerStyle={{ flex: 1 }}
      style={{ alignItems: 'center', gap: 6, paddingVertical: 4 }}
    >
      <IconBadge name={icon} size={46} />
      <T size={13} center>{title}</T>
    </PressScale>
  );
}
