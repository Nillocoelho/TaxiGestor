import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Button, Card, ErrorBox, Field, Notice, Row, Screen, Stack, T, Toggle } from '@/components/ui';
import { VehicleForm, formToDraft, suggestedForm, type VehicleFormState } from '@/components/vehicle/VehicleForm';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { getDriver, saveDriver, setDriverPhoto } from '@/database/repositories/settings';
import { createFirstVehicle, getActiveVehicle } from '@/database/repositories/vehicles';
import { pickPhoto, photoSource } from '@/services/files';
import { ensureNotificationPermission, rescheduleAll } from '@/services/notifications';
import { biometricsAvailable, isValidPin, setBiometricsEnabled, setPin } from '@/services/security';
import { BRAND, space } from '@/theme/theme';

export default function Onboarding() {
  const { db, setPrefs, colors: c } = useApp();
  const { run, error, setError } = useAction();
  const existing = useQuery(async (d) => ({ driver: await getDriver(d), vehicle: await getActiveVehicle(d) }));
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [vehicle, setVehicle] = useState<VehicleFormState>(suggestedForm());
  const [notify, setNotify] = useState(true);
  const [pin, setPinText] = useState('');
  const [pin2, setPin2] = useState('');
  const [bioAvail, setBioAvail] = useState(false);
  const [bio, setBio] = useState(false);

  useEffect(() => {
    if (existing.data?.driver?.name && !name) setName(existing.data.driver.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing.data]);

  useEffect(() => {
    biometricsAvailable().then(setBioAvail).catch(() => setBioAvail(false));
  }, []);

  const hasVehicle = !!existing.data?.vehicle;

  const choosePhoto = async (src: 'camera' | 'galeria') => {
    try {
      const p = await pickPhoto(src);
      if (p) setPhoto(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível usar a foto');
    }
  };

  const next1 = () => {
    if (!name.trim()) return setError('Informe seu nome');
    setError(null);
    setStep(hasVehicle ? 3 : 2);
  };

  const next2 = () => {
    const r = formToDraft(vehicle);
    if (r.error) return setError(r.error);
    setError(null);
    setStep(3);
  };

  const finish = async () => {
    if (pin || pin2) {
      if (!isValidPin(pin)) return setError('O PIN deve ter de 4 a 8 números');
      if (pin !== pin2) return setError('Os dois PINs não são iguais');
    }
    const ok = await run(async (d) => {
      if (!(await getActiveVehicle(d))) {
        const r = formToDraft(vehicle);
        if (!r.draft) throw new Error(r.error);
        await createFirstVehicle(d, r.draft);
      }
      if (pin) {
        await setPin(pin);
        if (bio) await setBiometricsEnabled(true);
      }
      await saveDriver(d, { name, onboardingDone: true });
      if (photo) await setDriverPhoto(d, photo);
      return true;
    }, 'Tudo pronto!');
    if (!ok) return;
    await setPrefs({ notifyTrips: notify, notifyDeliveries: notify, notifyMaintenance: notify, notifyBackupDays: notify ? 7 : 0 });
    if (notify) {
      const granted = await ensureNotificationPermission().catch(() => false);
      if (granted) rescheduleAll(db).catch(() => undefined);
    }
    router.replace('/');
  };

  return (
    <Screen
      title={step === 1 ? `Bem-vindo ao ${BRAND.name}` : step === 2 ? 'Seu carro' : 'Preferências'}
      subtitle={`Passo ${step} de 3`}
      footer={
        <Row>
          {step > 1 ? <Button label="Voltar" kind="secondary" onPress={() => setStep(step === 3 && hasVehicle ? 1 : step - 1)} style={{ flex: 1 }} /> : null}
          {step === 1 ? <Button label="Continuar" onPress={next1} style={{ flex: 1 }} /> : null}
          {step === 2 ? <Button label="Continuar" onPress={next2} style={{ flex: 1 }} /> : null}
          {step === 3 ? <Button label="Começar a usar" onPress={finish} style={{ flex: 1 }} /> : null}
        </Row>
      }>
      <ErrorBox message={error} />
      {step === 1 ? (
        <Stack>
          <T>Organize suas viagens, passageiros, fretes e finanças num só lugar. Tudo fica guardado no seu celular.</T>
          <Field label="Seu nome" value={name} onChangeText={setName} autoCapitalize="words" placeholder="Como quer ser chamado" />
          <Card>
            <T v="bodyStrong">Foto (opcional)</T>
            {photo ? (
              <View style={{ alignItems: 'center' }}>
                <Image source={photoSource(photo)} style={{ width: 96, height: 96, borderRadius: 48 }} accessibilityLabel="Sua foto" />
              </View>
            ) : null}
            <Row>
              <Button label="Câmera" icon="camera" kind="secondary" onPress={() => choosePhoto('camera')} style={{ flex: 1 }} />
              <Button label="Galeria" kind="secondary" onPress={() => choosePhoto('galeria')} style={{ flex: 1 }} />
            </Row>
          </Card>
          <Button label="Já tenho um backup" kind="ghost" icon="cloud" onPress={() => router.push('/backup')} />
        </Stack>
      ) : null}

      {step === 2 ? (
        <Stack>
          <Notice tone="green">Sugerimos o Toyota Corolla Hybrid. Ajuste o que for diferente.</Notice>
          <VehicleForm value={vehicle} onChange={setVehicle} />
        </Stack>
      ) : null}

      {step === 3 ? (
        <Stack>
          <Card>
            <Toggle label="Lembretes" hint="Avisos de viagens, fretes, manutenção e backup" value={notify} onChange={setNotify} />
          </Card>
          <Card>
            <T v="bodyStrong">PIN de acesso (opcional)</T>
            <T v="small">Protege os dados dos passageiros se o celular for perdido.</T>
            <Field label="PIN (4 a 8 números)" value={pin} onChangeText={(s) => setPinText(s.replace(/\D/g, ''))} keyboardType="number-pad" secureTextEntry maxLength={8} />
            <Field label="Repita o PIN" value={pin2} onChangeText={(s) => setPin2(s.replace(/\D/g, ''))} keyboardType="number-pad" secureTextEntry maxLength={8} />
            {bioAvail && pin ? <Toggle label="Desbloquear com biometria" value={bio} onChange={setBio} /> : null}
          </Card>
          <T v="small" color={c.ink2} style={{ paddingHorizontal: space.xs }}>
            Você pode mudar tudo isso depois em Configurações.
          </T>
        </Stack>
      ) : null}
    </Screen>
  );
}
