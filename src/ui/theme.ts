import { useColorScheme } from 'react-native';
import { useApp } from '../features/app/AppContext';

/**
 * Estética "Suave": fondo gris azulado claro, tarjetas blancas que flotan con sombra suave,
 * una tarjeta principal con degradé azul petróleo y un color propio para cada acción.
 * Los colores de alerta (danger = hipo, warning = fuera de rango, ok = en rango)
 * se mantienen siempre rojo, naranja y verde, bien distintos del color principal.
 */
export interface Palette {
  bg: string;
  card: string;
  text: string;
  muted: string;
  /** Líneas divisorias y bordes finos (casilleros). */
  border: string;
  primary: string;
  primaryText: string;
  /** Fondo suave del color principal (círculos de íconos, chips). */
  soft: string;
  /** Degradé de la tarjeta principal del inicio y su texto. */
  heroFrom: string;
  heroTo: string;
  headerText: string;
  headerMuted: string;
  /** Color de la sombra de las tarjetas. */
  shadow: string;
  danger: string;
  warning: string;
  ok: string;
  hypoBg: string;
  hyperBg: string;
  okBg: string;
  /** Colores de las acciones del inicio (ícono y su fondo). */
  accents: { glucose: [string, string]; insulin: [string, string]; foods: [string, string]; reports: [string, string] };
}

export const light: Palette = {
  bg: '#EEF3F6', card: '#FFFFFF', text: '#10212A', muted: '#5D727B', border: '#DCE6EB',
  primary: '#0B6E8A', primaryText: '#FFFFFF', soft: '#E1F0F4',
  heroFrom: '#0B6E8A', heroTo: '#14A3A0', headerText: '#FFFFFF', headerMuted: '#D6F0F2',
  shadow: '#0B3A4A',
  danger: '#D64545', warning: '#C2690A', ok: '#2E9E5B',
  hypoBg: '#FDECEA', hyperBg: '#FFF4E5', okBg: '#E8F5E9',
  accents: {
    glucose: ['#E5484D', '#FCE8E9'], insulin: ['#0B8AA8', '#E0F1F5'],
    foods: ['#D97706', '#FCEFDF'], reports: ['#7C5CD6', '#EEE9FA'],
  },
};
export const dark: Palette = {
  bg: '#0B1418', card: '#14222A', text: '#E8F1F4', muted: '#93AEB7', border: '#22363D',
  primary: '#5CC3DE', primaryText: '#06171C', soft: '#173540',
  heroFrom: '#0F4F63', heroTo: '#0E6F6C', headerText: '#E8F1F4', headerMuted: '#B5D5DA',
  shadow: '#000000',
  danger: '#FF7B78', warning: '#F5B451', ok: '#5ED38A',
  hypoBg: '#3A1716', hyperBg: '#3A2A10', okBg: '#16301A',
  accents: {
    glucose: ['#FF7B78', '#3A1E22'], insulin: ['#5CC3DE', '#15323B'],
    foods: ['#F5B451', '#3A2C14'], reports: ['#A78BFA', '#2A2340'],
  },
};

/** Sombra suave de las tarjetas (iOS usa shadow*, Android elevation). */
export function cardShadow(p: Palette, strong = false) {
  return {
    shadowColor: p.shadow, shadowOpacity: strong ? 0.22 : 0.07, shadowRadius: strong ? 18 : 12,
    shadowOffset: { width: 0, height: strong ? 10 : 4 }, elevation: strong ? 6 : 2,
  };
}

/** Familia tipográfica (embebida en el APK con el plugin de expo-font, ver app.json). */
export const FONT = 'Inter';
export const RADIUS = 22;

export function useIsDark(): boolean {
  const scheme = useColorScheme();
  const { settings } = useApp();
  if (settings.theme === 'dark') return true;
  if (settings.theme === 'light') return false;
  return scheme === 'dark';
}

export function usePalette(): Palette {
  return useIsDark() ? dark : light;
}

/** Color según la glucemia: rojo hipo, naranja hiper, verde en rango. */
export function glucoseColor(p: Palette, mgdl: number, hypo: number, hyper: number, low: number, high: number) {
  if (mgdl < hypo) return p.danger;
  if (mgdl > hyper) return p.warning;
  if (mgdl < low || mgdl > high) return p.warning;
  return p.ok;
}

/** Texto corto del estado, para no depender solo del color. */
export function glucoseStatusLabel(mgdl: number, hypo: number, hyper: number, low: number, high: number): string {
  if (mgdl < hypo) return 'Hipo';
  if (mgdl > hyper) return 'Muy alta';
  if (mgdl < low) return 'Baja';
  if (mgdl > high) return 'Alta';
  return 'En rango';
}
