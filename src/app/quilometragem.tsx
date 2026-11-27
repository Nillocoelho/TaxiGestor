import { useState } from 'react';
import { View } from 'react-native';
import { Between, Button, Card, Choice, EmptyState, ErrorBox, Field, Loading, Notice, Pill, Row, Screen, SectionLabel, T } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { DateField, dateFromInput, parseDecimal, parseIntOrNull } from '@/components/finance/shared';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { getActiveVehicle } from '@/database/repositories/vehicles';
import { addManualMileage, listMileage } from '@/database/repositories/vehicleCare';
import { endSession, openSession } from '@/database/repositories/gps';
import { gpsWasInterrupted, pauseGps, resumeGps, startGps, stopGps } from '@/services/location';
import { addDays, formatShortDate, todayISO } from '@/domain/dates';
import { metersToKm } from '@/domain/gps';
import { space } from '@/theme/theme';

const SOURCE_LABEL = { hodometro: 'Hodômetro', gps: 'GPS estimado', manual: 'Manual' } as const;

export default function Quilometragem() {
  const { colors: c } = useApp();
  const { run, error, setError } = useAction();
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<'hodometro' | 'km'>('hodometro');
  const [date, setDate] = useState(formatShortDate(todayISO()));
  const [startKm, setStartKm] = useState('');
  const [endKm, setEndKm] = useState('');
  const [km, setKm] = useState('');

  const q = useQuery(async (db) => {
    const v = await getActiveVehicle(db);
    if (!v) return null;
    const today = todayISO();
    const [session, records] = await Promise.all([openSession(db), listMileage(db, v.id, addDays(today, -30), today)]);
    const interrupted = session ? await gpsWasInterrupted(db).catch(() => false) : false;
    return { v, session, records, interrupted };
  });

  if (q.data === null) {
    return (
      <Screen title="Quilometragem" back>
        <EmptyState title="Nenhum veículo ativo" />
      </Screen>
    );
  }
  const d = q.data;

  const start = async () => {
    setNotice(null);
    const perm = await run((db) => startGps(db, d!.v.id, null), 'GPS ligado');
    if (perm === 'sem_permissao') setError('Sem permissão de localização. Libere nas configurações do Android para usar o GPS.');
    if (perm === 'sem_segundo_plano') setNotice('Sem permissão em segundo plano: o registro só funciona com o app aberto na tela.');
  };

  const saveManual = async () => {
    const iso = dateFromInput(date);
    if (!iso) return setError('Data inválida. Use dd/mm/aaaa.');
    const input =
      mode === 'hodometro'
        ? { startKm: parseIntOrNull(startKm), endKm: parseIntOrNull(endKm) }
        : { distanceKm: parseDecimal(km) };
    if (mode === 'hodometro' && (input.startKm == null || input.endKm == null)) return setError('Informe o hodômetro inicial e final');
    if (mode === 'km' && (input.distanceKm == null || input.distanceKm <= 0)) return setError('Informe os quilômetros rodados');
    const ok = await run((db) => addManualMileage(db, { vehicleId: d!.v.id, date: iso, ...input }), 'Quilometragem registrada');
    if (ok) {
      setStartKm('');
      setEndKm('');
      setKm('');
    }
  };

  return (
    <Screen title="Quilometragem" subtitle={d ? `${d.v.model} · ${d.v.currentKm.toLocaleString('pt-BR')} km` : undefined} back>
      <ErrorBox message={q.error ?? error} />
      {notice ? <Notice>{notice}</Notice> : null}
      {!d ? (
        <Loading />
      ) : (
        <>
          <SectionLabel>GPS</SectionLabel>
          <Card>
            {d.session ? (
              <>
                <Between>
                  <Row>
                    <Icon name="gauge" color={d.session.status === 'ativa' ? c.blue : c.ink2} />
                    <T v="bodyStrong">{d.session.status === 'ativa' ? 'Registrando' : 'Pausado'}</T>
                  </Row>
                  <Pill label={d.session.tripId ? 'Viagem' : 'Avulso'} tone={d.session.status === 'ativa' ? 'blue' : 'neutral'} />
                </Between>
                <T v="display">{metersToKm(d.session.distanceM).toLocaleString('pt-BR')} km</T>
                <T v="small">Desde {new Date(d.session.startedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</T>
                {d.interrupted ? (
                  <>
                    <Notice>
                      O Android parou o registro do GPS (economia de bateria ou app fechado). A distância pode estar incompleta. Encerre este registro e anote a
                      diferença abaixo, pelo hodômetro.
                    </Notice>
                    <Button
                      label="Encerrar como interrompido"
                      kind="danger"
                      onPress={() => run((db) => endSession(db, d.session!.id, 'interrompida'), 'Registro encerrado').then(() => undefined)}
                    />
                  </>
                ) : (
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    {d.session.status === 'ativa' ? (
                      <Button label="Pausar" kind="secondary" icon="pause" style={{ flex: 1 }} onPress={() => run((db) => pauseGps(db), 'GPS pausado').then(() => undefined)} />
                    ) : (
                      <Button label="Retomar" kind="secondary" icon="play" style={{ flex: 1 }} onPress={() => run((db) => resumeGps(db), 'GPS retomado').then(() => undefined)} />
                    )}
                    <Button
                      label="Encerrar"
                      icon="stop"
                      style={{ flex: 1 }}
                      onPress={async () => {
                        const r = await run((db) => stopGps(db));
                        if (r != null) setNotice(`Registro encerrado: ${r.toLocaleString('pt-BR')} km estimados.`);
                      }}
                    />
                  </View>
                )}
              </>
            ) : (
              <>
                <T v="small">Nenhum registro ligado. Viagens iniciadas pelo app podem ligar o GPS sozinhas.</T>
                <Button label="Iniciar registro avulso" icon="play" onPress={start} />
              </>
            )}
          </Card>
          <T v="small">Quilometragem por GPS é estimada. Quando a viagem tem hodômetro, o relatório usa o hodômetro.</T>
          <T v="small">A localização só é usada enquanto um registro estiver ligado.</T>

          <SectionLabel>Registrar manualmente</SectionLabel>
          <Card>
            <Choice
              options={[
                { value: 'hodometro', label: 'Pelo hodômetro' },
                { value: 'km', label: 'Km rodados' },
              ]}
              value={mode}
              onChange={setMode}
            />
            <DateField label="Data" value={date} onChange={setDate} quick={['ontem', 'hoje']} />
            {mode === 'hodometro' ? (
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Field label="Inicial (km)" value={startKm} onChangeText={setStartKm} keyboardType="number-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Final (km)" value={endKm} onChangeText={setEndKm} keyboardType="number-pad" />
                </View>
              </View>
            ) : (
              <Field label="Quilômetros rodados" value={km} onChangeText={setKm} keyboardType="decimal-pad" />
            )}
            <Button label="Salvar quilometragem" onPress={saveManual} />
          </Card>

          <SectionLabel>Últimos 30 dias</SectionLabel>
          {d.records.length === 0 ? (
            <EmptyState title="Nenhum registro" />
          ) : (
            <Card>
              {d.records.map((r) => (
                <Between key={r.id} style={{ paddingVertical: 4 }}>
                  <View style={{ flex: 1 }}>
                    <T v="bodyStrong">{r.distanceKm.toLocaleString('pt-BR')} km</T>
                    <T v="small">
                      {formatShortDate(r.date)}
                      {r.startKm != null && r.endKm != null ? ` · ${r.startKm.toLocaleString('pt-BR')} → ${r.endKm.toLocaleString('pt-BR')}` : ''}
                      {r.notes ? ` · ${r.notes}` : ''}
                    </T>
                  </View>
                  <Pill label={SOURCE_LABEL[r.source]} tone={r.source === 'gps' ? 'blue' : r.source === 'hodometro' ? 'green' : 'neutral'} />
                </Between>
              ))}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
