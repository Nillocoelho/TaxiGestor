# Arquitetura

## Visão geral

```
Telas (src/app)  ──useQuery/useAction──►  Repositórios (src/database/repositories)  ──►  SQLite
      │                                         ▲
      │                                         │ mesmas funções
      ▼                                         │
Serviços do celular (src/services) ─────────────┘   Regras puras (src/domain)
GPS · voz · notificações · fotos · backup · PIN          dinheiro · datas · mapas · consumo · GPS · voz
```

- **`src/domain/`** guarda as regras puras, sem React e sem banco: dinheiro em centavos, datas, URLs do Google Maps, consumo pelo método de tanque cheio, filtro de GPS, layouts de assentos, compatibilidade na troca de carro e o interpretador de comandos de voz. São 100% testáveis.
- **`src/database/`** tem a interface `Db`, as migrações versionadas e os repositórios. Os repositórios validam os dados, aplicam as regras de negócio e usam transações. O app usa `expo-sqlite` (`expoDb.ts`) e os testes usam `better-sqlite3` com o mesmo SQL (`tests/helpers/testDb.ts`).
- **`src/services/`** concentra o que depende do Android:
  - `location.ts`: tarefa de GPS em segundo plano (expo-location + task manager).
  - `speech.ts`: reconhecimento de voz atrás da interface `SpeechProvider`, para trocar o provedor no futuro.
  - `voiceAssistant.ts`: transforma o comando interpretado em resposta ou ação confirmável e executa pelos repositórios.
  - `notifications.ts`: replaneja todos os lembretes locais depois de cada mudança.
  - `backupCore.ts`: formato e criptografia do backup, sem dependência de plataforma e testado. `backup.ts` cuida de arquivos e compartilhamento.
  - `security.ts`: PIN com hash PBKDF2 no SecureStore, biometria e bloqueio após tentativas erradas.
  - `files.ts`: fotos comprimidas guardadas na pasta privada com caminho relativo.
- **`src/state/`**:
  - `AppContext`: banco, preferências, tema, `version` (atualiza as telas) e `useQuery`.
  - `useAction`: executa uma escrita, mostra a mensagem, atualiza as telas e reagenda os lembretes.
  - `Toast`: mensagens curtas de confirmação.
- **`src/components/`**:
  - `ui.tsx`: componentes base (Screen, Card, Button, Field, Choice, Sheet, ConfirmSheet, ...).
  - `Icon.tsx`: ícones em SVG.
  - `vehicle/SeatMap.tsx`: interior visto de cima, com layout de 4, 5, 7 ou 8 lugares.
  - `vehicle/CarSide.tsx`: ilustração lateral por tipo de carroceria, ou a foto real do carro.

## Navegação (Expo Router)

- `(tabs)`: Início, Agenda, Voz (botão central), Fretes e Financeiro. A barra é customizada, igual ao protótipo.
- Pilha: `onboarding`, `mais` (menu), `viagem/[id]`, `viagem/editar`, `reserva/editar`, `clientes/*`, `frete/*`, `lancamento`, `relatorios`, `combustivel/*`, `manutencao/*`, `quilometragem`, `garagem/*`, `backup` e `configuracoes`.
- O layout das abas redireciona para `onboarding` enquanto não houver motorista e veículo cadastrados.
- `LockGate` mostra a tela de PIN ao abrir o app e quando ele volta após o tempo de bloqueio automático.

## Decisões

| Decisão | Motivo |
| --- | --- |
| SQLite relacional com migrações | Integridade (FKs, índices únicos) e evolução segura entre versões do APK |
| Repositórios em vez de ORM | SQL simples, explícito e testável com SQLite real |
| Transação reentrante própria | Repositórios chamam uns aos outros sem quebrar a atomicidade |
| Snapshot do veículo na viagem | Viagens antigas continuam mostrando o carro com que foram feitas |
| Lembretes replanejados por completo | Mais simples e robusto que acompanhar cada edição |
| Interpretador de voz por regras, local | Sem custo nem API paga; a interface permite plugar uma IA depois |
| Google Maps URLs | Grátis e sem chave; a interface fica pronta para a Routes API no futuro |
| Backup com @noble (AES-GCM + PBKDF2) | Bibliotecas auditadas e testáveis, sem criptografia própria |
