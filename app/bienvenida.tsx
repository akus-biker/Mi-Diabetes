import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { acceptDisclaimer } from '../src/data/repositories/settings';
import { useApp } from '../src/features/app/AppContext';
import { DISCLAIMER } from '../src/i18n/es';
import { Button, Card, Screen, T } from '../src/ui/components';

export default function Bienvenida() {
  const db = useSQLiteContext();
  const { reload } = useApp();
  return (
    <Screen>
      <T size={26} bold>Aviso importante</T>
      <Card>
        <T size={17}>{DISCLAIMER}</T>
      </Card>
      <T muted>Tus datos se guardan solo en este celular, cifrados. No se comparten con nadie.</T>
      <Button
        big
        title="Entendido, empezar"
        onPress={async () => {
          await acceptDisclaimer(db);
          await reload();
          router.replace('/perfil');
        }}
      />
    </Screen>
  );
}
