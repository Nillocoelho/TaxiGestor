import { router } from 'expo-router';
import Constants from 'expo-constants';
import { View } from 'react-native';
import { Card, ListItem, Screen, T } from '@/components/ui';
import type { IconName } from '@/components/Icon';
import { BRAND, space } from '@/theme/theme';

const ITEMS: { title: string; subtitle: string; icon: IconName; href: string }[] = [
  { title: 'Clientes', subtitle: 'Passageiros e contatos', icon: 'users', href: '/clientes' },
  { title: 'Minha Garagem', subtitle: 'Carro atual e anteriores', icon: 'garage', href: '/garagem' },
  { title: 'Manutenções', subtitle: 'Histórico e próximas', icon: 'wrench', href: '/manutencao' },
  { title: 'Abastecimentos', subtitle: 'Combustível e consumo', icon: 'fuel', href: '/combustivel' },
  { title: 'Quilometragem e GPS', subtitle: 'Hodômetro e registro automático', icon: 'gauge', href: '/quilometragem' },
  { title: 'Relatórios', subtitle: 'Períodos, veículos e CSV', icon: 'chart', href: '/relatorios' },
  { title: 'Backup e restauração', subtitle: 'Cópia segura dos seus dados', icon: 'cloud', href: '/backup' },
  { title: 'Configurações', subtitle: 'Lembretes, tema e segurança', icon: 'settings', href: '/configuracoes' },
];

export default function More() {
  return (
    <Screen title="Mais opções" back>
      <Card>
        {ITEMS.map((i) => (
          <ListItem key={i.href} title={i.title} subtitle={i.subtitle} icon={i.icon} onPress={() => router.push(i.href as never)} />
        ))}
      </Card>
      <View style={{ alignItems: 'center', paddingVertical: space.lg }}>
        <T v="bodyStrong">{BRAND.name}</T>
        <T v="small">Versão {Constants.expoConfig?.version ?? '—'}</T>
      </View>
    </Screen>
  );
}
