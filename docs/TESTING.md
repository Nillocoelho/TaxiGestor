# Testes

## Automatizados

```powershell
npm test          # jest
npm run typecheck # tsc --noEmit
```

| Arquivo | O que cobre |
| --- | --- |
| `tests/domain/rules.test.ts` | Dinheiro (parse/format/situação), datas, URLs do Maps e divisão de rotas, consumo (tanque cheio com parciais), filtro de GPS, compatibilidade na troca de carro, placas |
| `tests/domain/voice.test.ts` | Números por extenso, horários, valores, datas relativas, os 17 exemplos de comando do prompt, nomes com acento, busca aproximada de nomes |
| `tests/database/operations.test.ts` | **SQLite real** (better-sqlite3, mesmo SQL do app): migrações, um veículo ativo, reserva duplicada, bloqueio, lotação, troca de banco, transferência atômica, conflitos, uma viagem em andamento, hodômetro × GPS sem dupla contagem, pausa do GPS, cancelamento, ordem das paradas, pagamento idempotente e parcial, estorno, saldo operacional, fretes, consumo, manutenção, troca de carro com preservação do histórico e bloqueios, clientes duplicados |
| `tests/services/backup.test.ts` | Base64/UTF-8, backup criptografado de ponta a ponta para um banco novo, senha errada, arquivo estranho, restauração que falha no meio sem perder dados |
| `tests/screens/smoke.test.tsx` | Abre **as 29 telas** com dados reais num SQLite (recursos do celular simulados) e falha em qualquer erro; testa o toque no banco reservado → Confirmar embarque → gravado no banco |
| `tests/services/voiceAssistant.test.ts` | Do comando à gravação: reserva com escolha de banco, passageiro novo, troca de banco, viagem inexistente, cancelamento confirmado, consultas de dinheiro, abastecimento e despesa, campo faltando |

**Não cobertos por testes automáticos** (dependem do aparelho): reconhecimento de voz, GPS em segundo plano, notificações, câmera, biometria, compartilhamento de arquivos e o visual das telas. Use o checklist abaixo.

## Checklist no celular do motorista (Android físico)

Instale o APK `preview` (veja `ANDROID_BUILD.md`) e marque cada item:

**Primeiro uso**
- [ ] O app abre e mostra o cadastro inicial
- [ ] Configurações → Privacidade diz que os dados estão criptografados (SQLCipher)
- [ ] Fechar o app, reabrir e os dados continuam lá (o banco cifrado abre com a chave)
- [ ] O Corolla Hybrid aparece sugerido, com ano, cor e placa em branco
- [ ] A foto do carro tirada com a câmera aparece no Início
- [ ] O PIN pedido ao reabrir o app funciona e o PIN errado é recusado
- [ ] A biometria desbloqueia (se o celular tiver)

**Operação**
- [ ] Criar viagem para amanhã às 07:00
- [ ] Cadastrar cliente e reservar o banco da frente tocando no desenho
- [ ] Tocar no banco reservado mostra os dados; WhatsApp e ligação abrem
- [ ] Confirmar embarque deixa o banco azul
- [ ] Depois de um embarque, o endereço do cliente aparece com "ponto exato salvo" e o Maps abre no lugar certo
- [ ] Cancelar uma viagem paga com "Devolvi o dinheiro" estorna o valor no Financeiro
- [ ] Registrar pagamento parcial e depois o restante
- [ ] Bloquear um banco para encomenda
- [ ] Transferir um passageiro para outra viagem
- [ ] Cadastrar frete ligado à viagem; coleta e entrega aparecem no itinerário
- [ ] "Abrir rota" abre o Google Maps com as paradas na ordem
- [ ] Iniciar a viagem, ligar o GPS, andar alguns km com a tela apagada e finalizar: a km estimada faz sentido
- [ ] Hodômetro final menor que o inicial é recusado

**Voz** (carro parado)
- [ ] "Agende [nome] para amanhã às sete por quarenta reais" mostra o resumo e cria a reserva só depois de confirmar
- [ ] "Quanto ganhei hoje?" responde com o valor certo
- [ ] Sem internet, o app avisa se o reconhecimento não funcionar e o campo de texto continua funcionando

**Dinheiro e carro**
- [ ] Abastecer duas vezes com tanque cheio e hodômetro faz o consumo aparecer
- [ ] Manutenção com "próxima em X km" aparece nos alertas
- [ ] O Financeiro mostra recebido, despesas e saldo; o gráfico bate com os valores
- [ ] O CSV exportado abre no Excel ou no Google Planilhas

**Troca de carro**
- [ ] Substituir o veículo com uma viagem futura: ela passa para o carro novo
- [ ] O carro antigo aparece em "Veículos anteriores" com os números dele

**Backup**
- [ ] Fazer backup e salvar no Drive
- [ ] Senha errada é recusada
- [ ] Restaurar em outro celular (ou depois de reinstalar): tudo volta, inclusive as fotos

**Geral**
- [ ] Fechar o app pela lista de recentes e reabrir: nada se perde
- [ ] Modo avião: as telas e os cadastros funcionam
- [ ] Os lembretes de viagem chegam no horário configurado
- [ ] O tema escuro fica legível
