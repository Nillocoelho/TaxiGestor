# Requisitos

Fonte: o prompt da versão 1.0 combinado com o usuário (conversa no ChatGPT) e o protótipo aprovado (`docs/prototipo/TaxiGestor.html`).

## Premissas

- Um motorista e um veículo ativo por vez, que pode ser trocado ao longo dos anos.
- Android, distribuição privada por APK.
- Offline-first, banco local, sem servidor, mensalidade, API paga, login, propaganda ou assinatura.
- Português do Brasil, BRL e fuso local.
- Não é concorrente do Uber, marketplace, SaaS nem gestão de frotas.

## Funcionalidades

1. Onboarding: motorista, foto opcional, veículo (Corolla Hybrid como sugestão), km inicial, notificações, PIN e biometria.
2. Dashboard: saudação, carro, próxima viagem, vagas, viagens do dia, fretes pendentes, previsto x recebido, despesas, saldo, km do dia, alertas e atalhos.
3. Viagens: CRUD, duplicar, cancelar, iniciar, finalizar, conflitos, uma em andamento por vez, capacidade.
4. Assentos interativos em SVG por carroceria, cor e layout, com estados livre, reservado, embarcado, bloqueado e desembarcado.
5. Clientes: cadastro, busca, arquivar, duplicidade, histórico, ligação, WhatsApp e anonimização.
6. Agenda e reservas: dia, semana, mês e histórico; transferência transacional entre viagens.
7. Assistente de voz em português com confirmação obrigatória e entrada por texto.
8. Google Maps URLs: endereços, rota com várias paradas e navegação até a próxima parada.
9. Paradas: tipos, ordem manual validada e divisão pelos limites do Google.
10. GPS e quilometragem: manual, por hodômetro e GPS filtrado, com pausa e retomada, recuperação e sem contagem dupla.
11. Fretes: CRUD, fluxo de situação, associação com viagem e pagamento.
12. Financeiro: receitas, despesas, pagamentos parciais e idempotentes, estornos, relatórios, gráficos e CSV.
13. Meu Veículo e Minha Garagem: identidade visual, foto, troca de carro segura e comparação.
14. Combustível: consumo pelo método de tanque cheio, custo/km e autonomia estimada.
15. Manutenção: categorias, próxima por data ou km, lembretes e despesa automática.
16. Notificações locais configuráveis.
17. Segurança: PIN, biometria, bloqueio automático e permissões sob demanda.
18. Backup criptografado, restauração segura e migração para outro celular.

Os critérios de aceitação da 1.0 e a situação de cada um estão em `docs/IMPLEMENTATION_STATUS.md`.
