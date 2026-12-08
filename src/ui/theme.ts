import { useColorScheme } from 'react-native';
import { useApp } from '../features/app/AppContext';

/**
 * Estética "Fresca": azul petróleo, encabezado de color en el inicio, letra Inter.
 * Los colores de alerta (danger = hipo, warning = fuera de rango, ok = en rango)
 * se mantienen siempre rojo, naranja y verde, bien distintos del color principal.
 */
export interface Palette {
  bg: string;
  card: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  primaryText: string;
  /** Fondo suave del color principal (círculos de íconos, chips). */
  soft: string;
  /** Encabezado de color del inicio y su texto. */
  header: string;
  headerText: string;
  headerMuted: string;
  danger: string;
  warning: string;
  ok: string;
  hypoBg: string;
  hyperBg: string;
  okBg: string;
}

export const light: Palette = {
  bg: '#F2F6F8', card: '#FFFFFF', text: '#0F1E25', muted: '#4F6A73', border: '#D3E0E5',
  primary: '#0B6E8A', primaryText: '#FFFFFF', soft: '#E1F0F4',
  header: '#0B6E8A', headerText: '#FFFFFF', headerMuted: '#D3ECF3',
  danger: '#C62828', warning: '#B45309', ok: '#2E7D32',
  hypoBg: '#FDECEA', hyperBg: '#FFF4E5', okBg: '#E8F5E9',
};
export const dark: Palette = {
  bg: '#0B1418', card: '#142228', text: '#E8F1F4', muted: '#93AEB7', border: '#22363D',
  primary: '#5CC3DE', primaryText: '#0B1418', soft: '#173540',
  header: '#123540', headerText: '#E8F1F4', headerMuted: '#A9C6CF',
  danger: '#FF7B78', warning: '#F5B451', ok: '#6FCF73',
  hypoBg: '#3A1716', hyperBg: '#3A2A10', okBg: '#16301A',
};

/** Familia tipográfica (embebida en el APK con el plugin de expo-font, ver app.json). */
export const FONT = 'Inter';
export const RADIUS = 16;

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
