import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import {
  configureNotifications, setMascotForNotifications, syncScheduledReminders,
} from '../../services/notifications/notifications';
import { useApp } from '../app/AppContext';
import { mealFlow } from '../bolus/mealFlow';

/**
 * - Configura las notificaciones al abrir la app.
 * - Re-agenda los avisos de basal, "antes de comer" y "no medís" al abrir y cada vez que la app vuelve al frente
 *   (se agendan de a 2 semanas, así nunca se cortan si usás la app seguido).
 * - Al tocar una notificación, abre la pantalla que corresponde.
 */
export function NotificationBridge() {
  const db = useSQLiteContext();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  const { settings } = useApp();
  const { enabled, kind, sound } = settings.mascot;

  // La mascota firma los recordatorios y les pone su sonido: si cambia, se re-agenda todo.
  useEffect(() => {
    setMascotForNotifications({ enabled, kind, sound });
  }, [enabled, kind, sound]);

  useEffect(() => {
    configureNotifications().then(() => syncScheduledReminders(db));
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') syncScheduledReminders(db);
    });
    return () => sub.remove();
  }, [db, enabled, kind, sound]);

  useEffect(() => {
    if (!response) return;
    const id = `${response.notification.request.identifier}:${response.notification.date}`;
    if (handled.current === id) return;
    handled.current = id;
    const url = response.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) {
      // "Antes de comer" arranca el flujo de cero.
      if (url.startsWith('/voy-a-comer')) mealFlow.reset();
      router.push(url as Href);
    }
    Notifications.clearLastNotificationResponse();
  }, [response]);

  return null;
}
