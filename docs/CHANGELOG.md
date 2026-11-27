# Changelog

## 0.2.1 — 27/11/2026

- **Correção: o app fechava logo depois da tela de abertura.** O `SQLiteProvider` recebia `onError` junto com `useSuspense`, combinação que a biblioteca proíbe (lança erro ao renderizar). O provider agora fica isolado em `src/database/DatabaseProvider.tsx`, sem suspense.
- Novo `ErrorBoundary` no layout raiz: um erro inesperado mostra uma tela com o detalhe e o botão "Tentar de novo", em vez de fechar o app.
- Novo teste de inicialização (`tests/screens/startup.test.tsx`) com o `SQLiteProvider` real. Ele falha se o bug voltar.

## 0.2.0 — 27/11/2026

- **Banco inteiro criptografado (SQLCipher):**
  - chave aleatória guardada no Keystore do Android;
  - migração automática de um banco sem criptografia;
  - tela de erro clara se o banco não abrir;
  - aviso em Configurações quando o build não tem SQLCipher;
  - backup automático do Android desligado.
- A cópia de segurança feita antes de restaurar um backup agora também é criptografada.
- **Recargas elétricas** para carros elétricos e plug-in: kWh, preço por kWh, km/kWh e despesa "Recarga elétrica".
- **Ponto exato do embarque:** a posição do GPS no "Confirmar embarque" é reaproveitada no Maps nas próximas viagens.
- **Endereços extras** no cadastro do cliente.
- **Cancelar viagem** com opção de estornar os pagamentos recebidos.
- O frete registrado por voz abre o formulário para completar o remetente e a descrição.
- 155 testes automatizados.

## 0.1.0 — 27/11/2026

Primeira versão funcional, construída do zero a partir do prompt da versão 1.0 e do protótipo aprovado.

- Projeto Expo SDK 58, React Native 0.88, TypeScript estrito e Expo Router.
- Banco SQLite relacional com migrações versionadas e integridade garantida por índices únicos.
- 29 telas:
  - Início, Agenda, Voz, Fretes, Financeiro.
  - Viagem com mapa de assentos, edição de viagem e de reserva.
  - Clientes, Frete, Lançamento, Relatórios.
  - Combustível, Manutenção, Quilometragem/GPS.
  - Minha Garagem, Veículo, Substituir veículo.
  - Menu, Backup, Configurações, Cadastro inicial e Bloqueio por PIN.
- Assistente de voz com interpretador local em português e confirmação obrigatória.
- Google Maps por links oficiais, com rotas de várias paradas.
- GPS em segundo plano com filtro de ruído.
- Backup criptografado (AES-256-GCM + PBKDF2) com restauração segura.
- 143 testes automatizados, incluindo SQLite real e renderização de todas as telas.
- Documentação completa em `docs/` e `AGENTS.md` para os próximos agentes.
