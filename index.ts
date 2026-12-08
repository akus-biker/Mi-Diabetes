import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { widgetTaskHandler } from './src/features/widget/widgetTaskHandler';

// Widget de la pantalla de inicio (Android). Tiene que registrarse antes de arrancar la app.
registerWidgetTaskHandler(widgetTaskHandler);

// Tiene que ir último.
import 'expo-router/entry';
