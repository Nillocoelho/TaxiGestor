# TaxiGestor

App Android para um taxista organizar o trabalho do dia a dia: viagens com mapa de assentos, passageiros, fretes, dinheiro recebido e a receber, combustível, manutenção, quilometragem por GPS e o histórico de cada carro que ele já usou.

Tudo fica no próprio celular: não precisa de internet para o uso principal, não tem login, mensalidade nem propaganda.

> Versão **0.1.0**: primeira versão funcional. Veja o que já está pronto e o que falta em [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md).

## O que o app faz

- **Início:** o carro ativo, a próxima viagem com as vagas livres, quanto já recebeu e quanto falta receber no dia, atalhos e alertas.
- **Viagens e assentos:** o interior do carro visto de cima. Cada banco é um botão para reservar, bloquear, confirmar embarque e desembarque, receber pagamento, trocar de banco ou transferir o passageiro para outra viagem.
- **Agenda:** visão por dia, semana e mês, com aviso de conflito de horário.
- **Clientes:** cadastro com busca, aviso de duplicidade, histórico de viagens e valores, ligação e WhatsApp num toque.
- **Fretes:** coleta, entrega, situação e pagamento. Podem ir sozinhos ou junto com uma viagem.
- **Google Maps:** abre endereços e rotas com várias paradas pelos links oficiais, sem chave de API.
- **Assistente de voz:** comandos como *"Agende Dona Maria amanhã às sete por quarenta reais"*. Mostra o que entendeu e só grava depois de confirmar. Também aceita comandos digitados.
- **Financeiro:** recebido, a receber, despesas por categoria, saldo operacional, gráficos, relatórios e exportação em CSV.
- **Combustível e manutenção:** consumo médio pelo método de tanque cheio e manutenções com lembrete por data ou km.
- **Minha Garagem:** foto real e cor do carro, troca de carro sem perder nada e comparação entre os carros.
- **Segurança e backup:** PIN, biometria e backup criptografado com senha, que dá para levar para outro celular.

## Como rodar no computador

Requisitos: Node.js 22 ou mais recente e Git. Para testar no celular é preciso um development build (veja abaixo).

```powershell
npm install
npm run typecheck
npm test
npx expo start
```

O Expo Go mostra as telas, mas **voz, GPS em segundo plano e biometria só funcionam no APK ou num development build**.

## Gerar o APK

O caminho mais simples é o EAS Build (o plano gratuito basta):

```powershell
npm install -g eas-cli
eas login
npm run build:apk
```

O passo a passo completo, incluindo o build local sem EAS, está em [`docs/ANDROID_BUILD.md`](docs/ANDROID_BUILD.md).

## Estrutura

```
src/
  app/            telas (Expo Router)
  components/     componentes visuais (ui.tsx, SeatMap, CarSide, ...)
  database/       SQLite: migrações e repositórios (regras de gravação)
  domain/         regras puras: dinheiro, datas, mapas, consumo, GPS, interpretador de voz
  services/       recursos do celular: backup, GPS, voz, notificações, fotos, segurança
  state/          contexto do app, consultas e ações
  theme/          cores, tamanhos e identidade (BRAND)
tests/            testes automatizados
docs/             documentação e protótipo aprovado
```

## Documentação

- [Arquitetura](docs/ARCHITECTURE.md)
- [Banco de dados](docs/DATABASE.md)
- [Requisitos](docs/REQUIREMENTS.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Veículos](docs/VEHICLES.md)
- [Comandos de voz](docs/VOICE_COMMANDS.md)
- [Google Maps](docs/MAPS_INTEGRATION.md)
- [Regras financeiras](docs/FINANCIAL_RULES.md)
- [Backup](docs/BACKUP.md)
- [Segurança](docs/SECURITY.md)
- [Testes](docs/TESTING.md)
- [Build Android](docs/ANDROID_BUILD.md)
- [Status da implementação](docs/IMPLEMENTATION_STATUS.md)
- [Changelog](docs/CHANGELOG.md)
