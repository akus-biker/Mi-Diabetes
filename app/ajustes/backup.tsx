import { getDocumentAsync } from 'expo-document-picker';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { exportBackup, importBackup } from '../../src/data/backup/backupData';
import { useApp } from '../../src/features/app/AppContext';
import {
  backupFileName, MIN_PASSWORD_LENGTH, needsPassword, parseBackup, serializeBackup, WrongPasswordError,
} from '../../src/services/backup/backupFile';
import { syncScheduledReminders } from '../../src/services/notifications/notifications';
import { readPickedFile, shareTextFile } from '../../src/services/share/shareFile';
import { Banner, Button, Card, CardTitle, Field, Screen, T } from '../../src/ui/components';
import { confirmAsync, showError } from '../../src/ui/confirm';

/** Deja que se dibuje la ruedita antes de una cuenta pesada (la contraseña tarda 1–2 s). */
const nextFrame = () => new Promise((r) => setTimeout(r, 50));

export default function Backup() {
  const db = useSQLiteContext();
  const { reload, bumpData } = useApp();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [restorePw, setRestorePw] = useState('');

  async function doExport() {
    if (pw && pw.length < MIN_PASSWORD_LENGTH) {
      Alert.alert('Contraseña corta', `Usá al menos ${MIN_PASSWORD_LENGTH} caracteres, o dejala vacía.`);
      return;
    }
    if (pw !== pw2) {
      Alert.alert('Las contraseñas no coinciden', 'Escribí la misma contraseña en los dos casilleros.');
      return;
    }
    if (!pw) {
      const ok = await confirmAsync(
        '¿Backup sin contraseña?',
        'Cualquiera que tenga el archivo va a poder ver tus datos de salud. ¿Seguir igual?',
        'Sí, sin contraseña',
      );
      if (!ok) return;
    }
    setBusy('Preparando el backup…');
    try {
      await nextFrame();
      const text = await serializeBackup(await exportBackup(db), pw || null);
      await shareTextFile(text, backupFileName(), 'application/json', 'Guardar backup');
      setPw('');
      setPw2('');
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  }

  async function pick() {
    try {
      const res = await getDocumentAsync({ type: ['application/json', 'text/plain', 'application/octet-stream'], copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.[0]) return;
      const text = await readPickedFile(res.assets[0].uri);
      if (needsPassword(text)) {
        setPending(text);
        setRestorePw('');
        return;
      }
      await restore(text, null);
    } catch (e) {
      showError(e);
    }
  }

  async function restore(text: string, password: string | null) {
    setBusy('Leyendo el backup…');
    try {
      await nextFrame();
      const payload = await parseBackup(text, password);
      const d = new Date(payload.createdAt);
      setBusy(null);
      const ok = await confirmAsync(
        'Restaurar backup',
        `Backup del ${d.toLocaleDateString('es-AR')}.\n\nSe suman los registros que falten (no se duplica nada) ` +
          'y tu tratamiento, ajustes y recordatorios quedan como estaban en el backup.',
        'Restaurar',
      );
      if (!ok) return;
      setBusy('Restaurando…');
      const summary = await importBackup(db, payload);
      await reload();
      bumpData();
      syncScheduledReminders(db);
      setPending(null);
      Alert.alert('Listo', summary.totalChanged > 0
        ? `Se restauraron ${summary.totalChanged} datos.`
        : 'Ya tenías todo lo que había en el backup.');
    } catch (e) {
      if (e instanceof WrongPasswordError) Alert.alert('Contraseña incorrecta', 'Revisala y probá de nuevo.');
      else showError(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <Banner kind="info">
        Tus datos están solo en este celular. Si lo perdés, se rompe o desinstalás la app, se pierden.
        Hacé un backup seguido y guardalo fuera del celular (Drive, mail o la compu).
      </Banner>

      <Card>
        <CardTitle icon="cloud-upload-outline">Hacer un backup</CardTitle>
        <T muted size={14}>
          Te recomendamos ponerle contraseña: el archivo queda cifrado y nadie más puede leerlo.
          Anotala en un lugar seguro: si te la olvidás, el backup no se puede abrir.
        </T>
        <Field label="Contraseña (opcional)" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" />
        <Field label="Repetí la contraseña" value={pw2} onChangeText={setPw2} secureTextEntry autoCapitalize="none" />
        <Button title="Crear backup y guardarlo" onPress={doExport} disabled={!!busy} />
      </Card>

      <Card>
        <T bold size={18}>♻️ Restaurar un backup</T>
        <T muted size={14}>Por ejemplo, en un celular nuevo. Lo que ya tenés cargado no se borra.</T>
        {pending ? (
          <>
            <Field label="Este backup tiene contraseña" value={restorePw} onChangeText={setRestorePw} secureTextEntry autoCapitalize="none" />
            <Button title="Restaurar" onPress={() => restore(pending, restorePw)} disabled={!!busy || !restorePw} />
            <Button kind="secondary" title="Cancelar" onPress={() => setPending(null)} />
          </>
        ) : (
          <Button kind="secondary" title="Elegir archivo de backup" onPress={pick} disabled={!!busy} />
        )}
      </Card>

      {busy ? (
        <>
          <ActivityIndicator size="large" />
          <T center muted>{busy}</T>
        </>
      ) : null}
    </Screen>
  );
}
