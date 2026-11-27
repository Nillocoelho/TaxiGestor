import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { Button, Card, Choice, ConfirmSheet, ErrorBox, Field, Row, Screen, SectionLabel, Sheet, Stack, T, Toggle } from '@/components/ui';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { useToast } from '@/state/Toast';
import { getDriver, saveDriver, setDriverPhoto, type AppPreferences } from '@/database/repositories/settings';
import { deletePhoto, pickPhoto, photoSource } from '@/services/files';
import { ensureNotificationPermission, rescheduleAll } from '@/services/notifications';
import { biometricsAvailable, biometricsEnabled, checkPin, hasPin, isValidPin, removePin, setBiometricsEnabled, setPin } from '@/services/security';
import { BRAND, space } from '@/theme/theme';
import { databaseStatus } from '@/database/openDatabase';

export default function Settings() {
  const { db, prefs, setPrefs } = useApp();
  const toast = useToast();
  const { run, error, setError } = useAction();
  const driver = useQuery((d) => getDriver(d));
  const [name, setName] = useState('');
  const [pinOn, setPinOn] = useState(false);
  const [bioAvail, setBioAvail] = useState(false);
  const [bioOn, setBioOn] = useState(false);
  const [pinSheet, setPinSheet] = useState<'definir' | 'remover' | null>(null);
  const [cur, setCur] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [sheetErr, setSheetErr] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Fill the name once; later reloads must not overwrite what the driver is typing.
  const [nameLoaded, setNameLoaded] = useState(false);
  useEffect(() => {
    if (driver.data && !nameLoaded) {
      setName(driver.data.name);
      setNameLoaded(true);
    }
  }, [driver.data, nameLoaded]);

  const refreshSecurity = async () => {
    setPinOn(await hasPin());
    setBioAvail(await biometricsAvailable().catch(() => false));
    setBioOn(await biometricsEnabled());
  };
  useEffect(() => {
    refreshSecurity();
  }, []);

  const updatePrefs = async (p: Partial<AppPreferences>) => {
    await setPrefs(p);
    const touchesReminders = ['notifyTrips', 'tripReminderMinutes', 'notifyDeliveries', 'notifyMaintenance', 'notifyBackupDays'].some((k) => k in p);
    if (touchesReminders) {
      const turningOn = Object.values(p).some((v) => v === true || (typeof v === 'number' && v > 0));
      if (turningOn) await ensureNotificationPermission().catch(() => false);
      rescheduleAll(db).catch(() => undefined);
    }
  };

  const changePhoto = async (src: 'camera' | 'galeria' | null) => {
    try {
      const rel = src ? await pickPhoto(src) : null;
      if (src && !rel) return;
      const old = driver.data?.photoUri;
      const ok = await run((d) => setDriverPhoto(d, rel).then(() => true), rel ? 'Foto salva' : 'Foto removida');
      if (ok) deletePhoto(old);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível usar a foto');
    }
  };

  const openPinSheet = (mode: 'definir' | 'remover') => {
    setCur('');
    setP1('');
    setP2('');
    setSheetErr(null);
    setPinSheet(mode);
  };

  const verifyCurrent = async (): Promise<boolean> => {
    if (!pinOn) return true;
    const r = await checkPin(cur);
    if (!r.ok) setSheetErr(r.waitSeconds > 0 ? `Muitas tentativas. Aguarde ${r.waitSeconds} segundos.` : 'PIN atual incorreto');
    return r.ok;
  };

  const savePin = async () => {
    if (!(await verifyCurrent())) return;
    if (!isValidPin(p1)) return setSheetErr('O PIN deve ter de 4 a 8 números');
    if (p1 !== p2) return setSheetErr('Os dois PINs não são iguais');
    await setPin(p1);
    setPinSheet(null);
    await refreshSecurity();
    toast('PIN salvo');
  };

  const doRemove = async () => {
    setConfirmRemove(false);
    if (!(await verifyCurrent())) return;
    await removePin();
    setPinSheet(null);
    await refreshSecurity();
    toast('PIN removido');
  };

  const toggleBio = async (on: boolean) => {
    await setBiometricsEnabled(on);
    setBioOn(on);
  };

  return (
    <Screen title="Configurações" back>
      <ErrorBox message={error} />

      <SectionLabel>Motorista</SectionLabel>
      <Card>
        <Row>
          {driver.data?.photoUri ? (
            <Image source={photoSource(driver.data.photoUri)} style={{ width: 64, height: 64, borderRadius: 32 }} accessibilityLabel="Sua foto" />
          ) : null}
          <View style={{ flex: 1 }}>
            <Field label="Nome" value={name} onChangeText={setName} autoCapitalize="words" />
          </View>
        </Row>
        <Button label="Salvar nome" kind="secondary" onPress={() => run((d) => saveDriver(d, { name }), 'Nome salvo')} disabled={!name.trim()} />
        <Row>
          <Button label="Foto: câmera" icon="camera" kind="secondary" onPress={() => changePhoto('camera')} style={{ flex: 1 }} />
          <Button label="Galeria" kind="secondary" onPress={() => changePhoto('galeria')} style={{ flex: 1 }} />
        </Row>
        {driver.data?.photoUri ? <Button label="Remover foto" kind="ghost" onPress={() => changePhoto(null)} /> : null}
      </Card>

      <SectionLabel>Aparência</SectionLabel>
      <Card>
        <Choice
          label="Tema"
          options={[
            { value: 'sistema', label: 'Igual ao celular' },
            { value: 'claro', label: 'Claro' },
            { value: 'escuro', label: 'Escuro' },
          ]}
          value={prefs.theme}
          onChange={(v) => updatePrefs({ theme: v })}
        />
        <Toggle label="Vibração ao tocar" value={prefs.haptics} onChange={(v) => updatePrefs({ haptics: v })} />
        <Toggle label="Respostas faladas" hint="O assistente lê as respostas em voz alta" value={prefs.voiceFeedback} onChange={(v) => updatePrefs({ voiceFeedback: v })} />
      </Card>

      <SectionLabel>Lembretes</SectionLabel>
      <Card>
        <Toggle label="Próximas viagens" value={prefs.notifyTrips} onChange={(v) => updatePrefs({ notifyTrips: v })} />
        {prefs.notifyTrips ? (
          <Choice
            label="Avisar antes da saída"
            options={[
              { value: '15', label: '15 min' },
              { value: '30', label: '30 min' },
              { value: '60', label: '1 hora' },
            ]}
            value={String(prefs.tripReminderMinutes) as '15' | '30' | '60'}
            onChange={(v) => updatePrefs({ tripReminderMinutes: Number(v) })}
          />
        ) : null}
        <Toggle label="Fretes pendentes" value={prefs.notifyDeliveries} onChange={(v) => updatePrefs({ notifyDeliveries: v })} />
        <Toggle label="Manutenção próxima" value={prefs.notifyMaintenance} onChange={(v) => updatePrefs({ notifyMaintenance: v })} />
        <Choice
          label="Lembrete de backup"
          options={[
            { value: '0', label: 'Desligado' },
            { value: '7', label: '7 dias' },
            { value: '15', label: '15 dias' },
            { value: '30', label: '30 dias' },
          ]}
          value={String(prefs.notifyBackupDays) as '0' | '7' | '15' | '30'}
          onChange={(v) => updatePrefs({ notifyBackupDays: Number(v) })}
        />
      </Card>

      <SectionLabel>Segurança</SectionLabel>
      <Card>
        <T v="bodyStrong">{pinOn ? 'PIN ativado' : 'Sem PIN'}</T>
        <T v="small">O PIN protege os dados dos passageiros se o celular for perdido.</T>
        <Row>
          <Button label={pinOn ? 'Trocar PIN' : 'Criar PIN'} icon="lock" kind="secondary" onPress={() => openPinSheet('definir')} style={{ flex: 1 }} />
          {pinOn ? <Button label="Remover" kind="danger" onPress={() => openPinSheet('remover')} style={{ flex: 1 }} /> : null}
        </Row>
        {pinOn && bioAvail ? <Toggle label="Desbloquear com biometria" value={bioOn} onChange={toggleBio} /> : null}
        {pinOn ? (
          <Choice
            label="Bloquear depois de"
            options={[
              { value: '1', label: '1 min' },
              { value: '5', label: '5 min' },
              { value: '15', label: '15 min' },
            ]}
            value={String(prefs.autoLockMinutes) as '1' | '5' | '15'}
            onChange={(v) => updatePrefs({ autoLockMinutes: Number(v) })}
          />
        ) : null}
      </Card>

      <SectionLabel>Privacidade</SectionLabel>
      <Card>
        <T v="small">• Seus dados ficam só neste celular. O app não tem servidor, propaganda nem rastreamento.</T>
        <T v="small">
          {databaseStatus().encrypted
            ? '• Os dados do app ficam criptografados no celular (SQLCipher), com uma chave guardada no cofre do Android. Os backups têm senha própria.'
            : '• Atenção: esta versão do app está rodando sem criptografia do banco (Expo Go ou build sem SQLCipher). Os backups continuam protegidos com senha.'}
        </T>
        <T v="small">• Endereços só vão para o Google Maps quando você toca em “Abrir no Maps”.</T>
        <T v="small">• A localização só é usada durante um registro de GPS que você iniciar.</T>
        <T v="small">• O microfone só fica ligado enquanto o assistente está ouvindo. Nada é gravado.</T>
      </Card>

      <SectionLabel>Sobre</SectionLabel>
      <Card>
        <T v="bodyStrong">{BRAND.name}</T>
        <T v="small">Versão {Constants.expoConfig?.version ?? '—'}</T>
      </Card>

      <Sheet visible={pinSheet !== null} onClose={() => setPinSheet(null)} title={pinSheet === 'remover' ? 'Remover PIN' : pinOn ? 'Trocar PIN' : 'Criar PIN'}>
        <Stack gap={space.md}>
          {pinOn ? <Field label="PIN atual" value={cur} onChangeText={(s) => setCur(s.replace(/\D/g, ''))} keyboardType="number-pad" secureTextEntry maxLength={8} /> : null}
          {pinSheet === 'definir' ? (
            <>
              <Field label="Novo PIN (4 a 8 números)" value={p1} onChangeText={(s) => setP1(s.replace(/\D/g, ''))} keyboardType="number-pad" secureTextEntry maxLength={8} />
              <Field label="Repita o novo PIN" value={p2} onChangeText={(s) => setP2(s.replace(/\D/g, ''))} keyboardType="number-pad" secureTextEntry maxLength={8} />
            </>
          ) : null}
          <ErrorBox message={sheetErr} />
          {pinSheet === 'definir' ? <Button label="Salvar PIN" onPress={savePin} /> : <Button label="Remover PIN" kind="danger" onPress={() => setConfirmRemove(true)} />}
        </Stack>
      </Sheet>
      <ConfirmSheet
        visible={confirmRemove}
        title="Remover o PIN?"
        message="O app vai abrir sem pedir PIN nem biometria."
        confirmLabel="Remover"
        onConfirm={doRemove}
        onCancel={() => setConfirmRemove(false)}
      />
    </Screen>
  );
}
