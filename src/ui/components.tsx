import { useState, type ReactNode } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePalette } from './theme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const p = usePalette();
  const body = <View style={styles.inner}>{children}</View>;
  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: p.bg }}>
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
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }, style]}>{children}</View>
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
        fontWeight: bold ? '700' : '400',
        textAlign: center ? 'center' : 'left',
      }}
    >
      {children}
    </Text>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'danger';
export function Button({
  title, onPress, kind = 'primary', big, disabled, accessibilityHint,
}: {
  title: string; onPress: () => void; kind?: ButtonKind; big?: boolean; disabled?: boolean; accessibilityHint?: string;
}) {
  const p = usePalette();
  const bg = kind === 'primary' ? p.primary : kind === 'danger' ? p.danger : p.card;
  const fg = kind === 'secondary' ? p.text : p.primaryText;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        big && styles.buttonBig,
        { backgroundColor: bg, borderColor: kind === 'secondary' ? p.border : bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
      ]}
    >
      <Text style={{ color: fg, fontSize: big ? 24 : 18, fontWeight: '700' }}>{title}</Text>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: selected ? p.primary : p.border, backgroundColor: selected ? p.primary : p.card },
      ]}
    >
      <Text style={{ color: selected ? p.primaryText : p.text, fontSize: 16 }}>{label}</Text>
    </Pressable>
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
      <Text style={{ color: open ? p.primaryText : p.primary, fontSize: 14, fontWeight: '700' }}>?</Text>
    </Pressable>
  );
}

export function HelpBox({ children }: { children: ReactNode }) {
  const p = usePalette();
  return (
    <View style={[styles.helpBox, { borderColor: p.primary, backgroundColor: p.bg }]}>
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
          { color: p.text, borderColor: p.border, backgroundColor: p.card },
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
  const bg = kind === 'danger' ? p.hypoBg : kind === 'warning' ? p.hyperBg : p.card;
  return (
    <View accessibilityRole="alert" style={[styles.banner, { borderColor: color, backgroundColor: bg }]}>
      {typeof children === 'string' ? <T color={p.text}>{children}</T> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  inner: { padding: 16, gap: 14 },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 8 },
  button: {
    minHeight: 52, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonBig: { minHeight: 76, borderRadius: 16 },
  chip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, minHeight: 40 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 18, minHeight: 48 },
  inputBig: { fontSize: 44, fontWeight: '700', textAlign: 'center', minHeight: 84 },
  helpBtn: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  helpBox: { borderLeftWidth: 4, borderRadius: 8, padding: 10, gap: 6 },
  banner: { borderLeftWidth: 5, borderRadius: 10, padding: 12, gap: 6 },
});

/** Una línea del historial que se puede tocar para editarla. */
export function HistoryRow({ time, text, onPress }: { time: string; text: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Abre el registro para corregirlo o borrarlo"
      onPress={onPress}
      style={({ pressed }) => [styles.card, { backgroundColor: p.card, borderColor: p.border, paddingVertical: 10, opacity: pressed ? 0.7 : 1 }]}
    >
      <Row gap={10}>
        <T muted size={14}>{time}</T>
        <View style={{ flex: 1 }}><T>{text}</T></View>
        <T muted size={18}>›</T>
      </Row>
    </Pressable>
  );
}
