# AGENTS.md — instruções permanentes para agentes

Este é o **TaxiGestor**, um app Android pessoal para **um único taxista** (passageiros e fretes) gerenciar viagens, assentos, clientes, fretes, finanças, combustível, manutenção e o histórico dos carros que ele usa. Não é Uber, marketplace, SaaS nem gestão de frotas.

Leia antes de mudar qualquer coisa:

- `docs/IMPLEMENTATION_STATUS.md`: o que está pronto, o que falta e as limitações conhecidas.
- `docs/ARCHITECTURE.md`: camadas e onde cada coisa fica.
- `docs/prototipo/TaxiGestor.html`: protótipo visual aprovado pelo usuário. Abra no navegador e mantenha o app coerente com ele.

## Regras de produto (não negociáveis)

- Um motorista, **um veículo ativo por vez**. O carro é trocado a cada ~2 anos e o histórico **nunca** pode se perder.
- Offline-first: SQLite local, sem servidor, sem login, sem mensalidade e sem API paga.
- Interface 100% em português do Brasil, moeda BRL e fuso do celular.
- **Não inventar dados:** ano, cor, placa e quilometragem do carro, intervalos de manutenção, consumo, distâncias e trânsito. Quando faltar dado, diga isso na tela.
- O Toyota Corolla Hybrid é só a **sugestão inicial** editável. Nada nas regras de negócio pode depender do modelo.
- O assistente de voz nunca altera dados sem o toque em **Confirmar**, nunca acessa SQL diretamente e nunca deixa o microfone ligado continuamente.
- "Saldo operacional" não é "lucro". Mantenha essa distinção nos textos.

## Regras técnicas

- Dinheiro sempre em **centavos inteiros** (`src/domain/money.ts`).
- Datas no formato `YYYY-MM-DD` local e horários `HH:MM` (`src/domain/dates.ts`).
- Toda escrita passa pelos repositórios em `src/database/repositories/`. As telas não escrevem SQL de escrita.
- Operações compostas usam `db.transaction(...)`, que é reentrante (vira SAVEPOINT quando aninhada).
- Pagamentos são **idempotentes** (`idempotency_key`). Lançamentos automáticos têm `source_type`/`source_id` únicos. Estorno **marca** o registro como estornado e nunca apaga.
- Migrações: **nunca edite** uma migração que já foi publicada. Adicione uma nova em `src/database/migrations.ts`.
- Fotos ficam na pasta privada `Paths.document/fotos/` e são gravadas no banco como **caminho relativo**.
- Nas telas, leitura é feita com `useQuery(db => ...)` e escrita com `useAction().run(db => ..., 'mensagem')`. Isso atualiza as telas e reagenda os lembretes.
- Nunca use `Alert.alert`. Use `ConfirmSheet`/`Sheet` de `src/components/ui.tsx`.
- Cores e tamanhos vêm de `src/theme/theme.ts`. Nome e identidade do app ficam em `BRAND`.

## Expo SDK 58: não confie na memória

O Expo muda a cada SDK. Antes de usar uma API do Expo ou do React Native, consulte `https://docs.expo.dev/versions/v58.0.0/` ou `https://docs.expo.dev/llms.txt`.

- Instale pacotes com `npx expo install <pacote>`, nunca com `npm install` direto, para pacotes do ecossistema Expo.
- As rotas ficam em `src/app/` (Expo Router). Código que não é rota fica fora de `src/app/`.
- Não edite `android/`/`ios/`: são gerados (CNG). Configure pelo `app.json` e pelos config plugins.
- Voz, GPS em segundo plano e biometria exigem **development build** ou APK. Não funcionam no Expo Go.

## Comandos

```bash
npm run typecheck   # tsc --noEmit
npm test            # jest (domínio, SQLite real via better-sqlite3, backup, voz)
npm run lint        # expo lint
npx expo-doctor     # confere dependências
npm run build:apk   # APK pelo EAS (perfil preview)
```

Antes de dar uma tarefa por concluída: `npm run typecheck` e `npm test` sem erros. Depois, atualize `docs/IMPLEMENTATION_STATUS.md` e `docs/CHANGELOG.md`.

## Git

- Faça commits pequenos com mensagens descritivas.
- Nunca versione backups (`*.tgbackup`), bancos reais (`*.db`), chaves de assinatura (`*.jks`, `*.keystore`) nem credenciais.
- Não faça push sem autorização do usuário.
