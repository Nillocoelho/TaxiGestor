import { useState } from 'react';
import { router } from 'expo-router';
import { Button, Card, ConfirmSheet, EmptyState, ErrorBox, Field, KeyValue, ListItem, Notice, Screen, SectionLabel, Sheet, Stack, T } from '@/components/ui';
import { useApp, useQuery } from '@/state/AppContext';
import { useAction } from '@/state/useAction';
import { useToast } from '@/state/Toast';
import { exportBackup, lastBackupDate, openBackup, pickBackupFile, restoreBackup } from '@/services/backup';
import { BackupError, MIN_PASSWORD_LENGTH, summarizeSnapshot, type Snapshot } from '@/services/backupCore';

const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};

const KIND_LABEL: Record<string, string> = { exportado: 'Backup feito', restaurado: 'Backup restaurado', seguranca: 'Cópia de segurança' };

export default function Backup() {
  const { invalidate, colors: c } = useApp();
  const toast = useToast();
  const { run, error, setError } = useAction();
  const q = useQuery(async (db) => ({
    last: await lastBackupDate(db),
    history: await db.all<{ id: string; created_at: string; kind: string; file_name: string | null }>(
      'SELECT id, created_at, kind, file_name FROM backup_history ORDER BY created_at DESC LIMIT 10',
    ),
  }));

  const [exporting, setExporting] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');

  const [fileText, setFileText] = useState<string | null>(null);
  const [rpw, setRpw] = useState('');
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [opening, setOpening] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const doExport = async () => {
    if (pw.length < MIN_PASSWORD_LENGTH) return setError(`A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres`);
    if (pw !== pw2) return setError('As duas senhas não são iguais');
    const r = await run((db) => exportBackup(db, pw), 'Backup criado');
    if (r) {
      setExporting(false);
      setPw('');
      setPw2('');
    }
  };

  const pick = async () => {
    setError(null);
    try {
      const t = await pickBackupFile();
      if (t) {
        setFileText(t);
        setSnap(null);
        setRpw('');
      }
    } catch {
      setError('Não foi possível ler o arquivo');
    }
  };

  const open = async () => {
    if (!fileText) return;
    setOpening(true);
    setError(null);
    try {
      setSnap((await openBackup(fileText, rpw)).snap);
    } catch (e) {
      setError(e instanceof BackupError ? e.message : 'Não foi possível abrir o backup');
    } finally {
      setOpening(false);
    }
  };

  const restore = async () => {
    if (!snap) return;
    setConfirm(false);
    const ok = await run((db) => restoreBackup(db, snap).then(() => true));
    if (ok) {
      invalidate();
      toast('Backup restaurado');
      router.replace('/');
    }
  };

  const summary = snap ? summarizeSnapshot(snap) : null;

  return (
    <Screen title="Backup e restauração" back>
      <ErrorBox message={error} />
      <Card>
        <T v="label">Último backup</T>
        <T v="big">{q.data?.last ? fmtDateTime(q.data.last) : 'Nenhum ainda'}</T>
        <T v="small">
          O backup junta clientes, viagens, fretes, finanças, veículos e fotos num arquivo protegido por senha. Salve-o fora do celular (Google Drive, e-mail ou
          computador) para não perder nada se trocar ou perder o aparelho.
        </T>
        <Button label="Fazer backup" icon="download" onPress={() => setExporting(true)} />
      </Card>

      <Card>
        <T v="label">Restaurar</T>
        <T v="small">Use para passar seus dados para outro celular ou recuperar um backup.</T>
        <Button label={fileText ? 'Escolher outro arquivo' : 'Escolher arquivo de backup'} icon="upload" kind="secondary" onPress={pick} />
        {fileText && !snap ? (
          <Stack>
            <Field label="Senha do backup" value={rpw} onChangeText={setRpw} secureTextEntry autoCapitalize="none" />
            <Button label="Abrir backup" onPress={open} loading={opening} disabled={!rpw} />
          </Stack>
        ) : null}
        {summary ? (
          <Stack>
            <KeyValue
              items={[
                ['Feito em', fmtDateTime(summary.createdAt)],
                ['Veículos', String(summary.vehicles)],
                ['Clientes', String(summary.customers)],
                ['Viagens', String(summary.trips)],
                ['Fretes', String(summary.deliveries)],
                ['Lançamentos', String(summary.entries)],
                ['Fotos', String(summary.photos)],
              ]}
            />
            <Button label="Restaurar estes dados" kind="danger" onPress={() => setConfirm(true)} />
          </Stack>
        ) : null}
      </Card>

      <SectionLabel>Histórico</SectionLabel>
      <Card>
        {q.data?.history.length ? (
          q.data.history.map((h) => <ListItem key={h.id} title={KIND_LABEL[h.kind] ?? h.kind} subtitle={`${fmtDateTime(h.created_at)}${h.file_name ? ` · ${h.file_name}` : ''}`} />)
        ) : (
          <EmptyState title="Nenhum backup registrado" />
        )}
      </Card>

      <Sheet visible={exporting} onClose={() => setExporting(false)} title="Senha do backup">
        <Notice>Guarde esta senha. Sem ela, o backup não pode ser aberto — nem por você, nem por ninguém.</Notice>
        <Field label={`Senha (mínimo ${MIN_PASSWORD_LENGTH} caracteres)`} value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" />
        <Field label="Repita a senha" value={pw2} onChangeText={setPw2} secureTextEntry autoCapitalize="none" />
        <ErrorBox message={error} />
        <Button label="Criar e salvar backup" onPress={doExport} />
        <T v="small" color={c.ink2}>
          Depois de criado, escolha onde salvar o arquivo.
        </T>
      </Sheet>

      <ConfirmSheet
        visible={confirm}
        title="Substituir todos os dados?"
        message="Isto substitui todos os dados atuais. Uma cópia de segurança dos dados atuais fica guardada no celular."
        confirmLabel="Restaurar"
        onConfirm={restore}
        onCancel={() => setConfirm(false)}
      />
    </Screen>
  );
}
