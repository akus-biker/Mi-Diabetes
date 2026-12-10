import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DATABASE_NAME, initDatabase } from '../src/data/db/init';
import { AppProvider } from '../src/features/app/AppContext';
import { HeaderMascot } from '../src/features/mascot/HeaderMascot';
import { NotificationBridge } from '../src/features/notifications/NotificationBridge';
import { FONT, useIsDark, usePalette } from '../src/ui/theme';

export { ErrorBoundary } from 'expo-router';

// Si la app se abre desde el widget directo en "Nueva glucemia", al volver se llega al inicio.
export const unstable_settings = { initialRouteName: 'index' };

function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator size="large" />
    </View>
  );
}

function Navigator() {
  const isDark = useIsDark();
  const p = usePalette();
  const base = isDark ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{ ...base, colors: { ...base.colors, background: p.bg, card: p.card, text: p.text, primary: p.primary, border: p.border } }}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <NotificationBridge />
      <Stack
        screenOptions={{
          headerTitleStyle: { fontSize: 20, fontFamily: FONT, fontWeight: '700' },
          headerStyle: { backgroundColor: p.bg },
          headerTintColor: p.text,
          headerShadowVisible: false,
          animation: 'ios_from_right',
          // La mascota acompaña en todas las pantallas (arriba a la derecha).
          headerRight: () => <HeaderMascot />,
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Mi Diabetes', headerShown: false }} />
        <Stack.Screen name="bienvenida" options={{ title: 'Antes de empezar', headerBackVisible: false, headerRight: undefined }} />
        <Stack.Screen name="glucemia/nueva" options={{ title: 'Nueva glucemia' }} />
        <Stack.Screen name="voy-a-comer/carbos" options={{ title: '1 · ¿Qué vas a comer?' }} />
        <Stack.Screen name="voy-a-comer/glucemia" options={{ title: '2 · Tu glucemia' }} />
        <Stack.Screen name="voy-a-comer/bolo" options={{ title: '3 · Bolo sugerido' }} />
        <Stack.Screen name="alimentos/index" options={{ title: 'Alimentos' }} />
        <Stack.Screen name="alimentos/nuevo" options={{ title: 'Nuevo producto' }} />
        <Stack.Screen name="alimentos/escanear" options={{ title: 'Escanear código' }} />
        <Stack.Screen name="perfil/index" options={{ title: 'Mi tratamiento' }} />
        <Stack.Screen name="ajustes/index" options={{ title: 'Ajustes' }} />
        <Stack.Screen name="ajustes/recordatorios" options={{ title: 'Recordatorios' }} />
        <Stack.Screen name="ajustes/zonas" options={{ title: 'Zonas de aplicación' }} />
        <Stack.Screen name="ajustes/mascota" options={{ title: 'Mascota' }} />
        <Stack.Screen name="insulina/nueva" options={{ title: 'Registrar insulina' }} />
        <Stack.Screen name="reportes/index" options={{ title: 'Reportes' }} />
        <Stack.Screen name="reportes/pdf" options={{ title: 'PDF para el médico' }} />
        <Stack.Screen name="ajustes/backup" options={{ title: 'Backup' }} />
        <Stack.Screen name="historial/index" options={{ title: 'Historial' }} />
        <Stack.Screen name="registro/editar" options={{ title: 'Corregir registro' }} />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <Suspense fallback={<Loading />}>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={initDatabase} useSuspense>
          <AppProvider fallback={<Loading />}>
            <Navigator />
          </AppProvider>
        </SQLiteProvider>
      </Suspense>
    </SafeAreaProvider>
  );
}
