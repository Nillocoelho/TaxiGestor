# Changelog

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
