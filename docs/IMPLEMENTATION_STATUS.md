# Status da implementação

Atualizado em 27/11/2026, versão **0.2.1**.

Legenda:

- ✅ Implementado e coberto por teste automático
- 🟢 Implementado (tela pronta, renderização testada), falta validar no celular
- 🟡 Parcial
- ⏳ Pendente

## Verificação desta versão

| Verificação | Resultado |
| --- | --- |
| `npm run typecheck` | sem erros |
| `npm test` | **158 testes passando** em 8 arquivos (regras, voz, SQLite real, novidades da 0.2, backup, assistente, todas as telas, inicialização) |
| `npx expo lint` | 0 erros e 11 avisos (`set-state-in-effect` nos formulários que se preenchem ao carregar; é intencional e está explicado em `eslint.config.js`) |
| `npx expo-doctor` | 20/20 verificações |
| `npx expo export --platform android` | bundle Hermes gerado (5 MB) |
| Teste em celular Android físico | **não feito**: a máquina não tem Android SDK nem Java |
| APK | v0.2.0 fechava ao abrir (corrigido na 0.2.1). v0.2.1 gerada no EAS, aguardando teste no aparelho |

## Funcionalidades

| Área | Situação | Observação |
| --- | --- | --- |
| Banco SQLite relacional com migrações, FKs e índices únicos | ✅ | `src/database/migrations.ts` |
| Onboarding (motorista, veículo sugerido, PIN, lembretes) | 🟢 | |
| Dashboard | 🟢 | |
| Viagens: criar, editar, duplicar, cancelar, iniciar, finalizar, conflitos | ✅ | |
| Assentos interativos em SVG (4, 5, 7 e 8 lugares; carroceria e cor) | ✅🟢 | regra testada; toque no banco testado na tela |
| Reservas: criar, editar, trocar banco, transferir, embarque e desembarque, cancelar | ✅ | |
| Bloqueio de banco | ✅ | |
| Clientes: busca, duplicidade, arquivar, remover dados pessoais, histórico | ✅🟢 | |
| Agenda dia/semana/mês/histórico | 🟢 | |
| Fretes: CRUD, fluxo de situação, vínculo com viagem, pagamento, foto | ✅🟢 | |
| Itinerário: paradas automáticas, ordem manual validada, concluir parada | ✅🟢 | |
| Google Maps: endereço, rota com várias paradas, divisão em trechos, próxima parada | ✅ | |
| WhatsApp e ligação | 🟢 | sempre por toque |
| Financeiro: pagamentos idempotentes e parciais, estornos, saldo operacional | ✅ | |
| Relatórios por período e por veículo, gráficos, CSV | ✅🟢 | |
| Combustível: consumo pelo tanque cheio, custo/km, autonomia | ✅🟢 | |
| Manutenção: categorias, próxima por data/km, despesa automática | ✅🟢 | |
| Quilometragem manual e por hodômetro | ✅ | |
| GPS em segundo plano com filtro, pausa, retomada e detecção de interrupção | ✅🟡 | cálculo testado; o serviço Android **precisa de teste no aparelho** |
| Assistente de voz (interpretação, confirmação, execução) | ✅ | 17 exemplos do prompt testados |
| Reconhecimento de voz pt-BR | 🟡 | depende do serviço de voz do celular; **testar no aparelho** |
| Entrada por texto no assistente | ✅🟢 | |
| Resposta falada (opcional) | 🟢 | |
| Minha Garagem: foto, cor, edição, comparação entre carros | 🟢 | |
| Troca de veículo com preservação do histórico | ✅🟢 | |
| Notificações locais (viagem, frete, manutenção, backup) | 🟡 | replanejamento implementado; **testar no aparelho** |
| PIN, biometria, bloqueio automático, limite de tentativas | 🟡 | **testar no aparelho** |
| Backup criptografado, restauração segura, migração para outro celular | ✅🟢 | arquivo e compartilhamento: testar no aparelho |
| Tema claro/escuro | 🟢 | |
| Banco inteiro criptografado (SQLCipher) com migração automática | ✅🟡 | regra testada; a abertura do banco cifrado **precisa de teste no APK** (o Expo Go não tem SQLCipher) |
| Recargas elétricas (elétrico/plug-in): kWh, km/kWh, despesa | ✅🟢 | |
| Ponto exato do embarque (GPS) reaproveitado no Maps | ✅🟡 | regra testada; a captura do GPS precisa de teste no aparelho |
| Endereços extras do cliente | ✅🟢 | |
| Cancelar viagem estornando os pagamentos (opcional) | ✅🟢 | |
| Frete por voz abre o formulário para completar | ✅ | |
| Ícone e splash | ✅ | gerados por `scripts/generate-icons.mjs` |

## Limitações conhecidas

- O PIN e a chave do banco não vão no backup, por segurança. No celular novo, o PIN é configurado de novo.
- Não há geocodificação online. O ponto exato vem do GPS no primeiro embarque em cada endereço; antes disso, o Maps recebe o texto do endereço.
- No híbrido plug-in, km/kWh é uma estimativa, porque parte dos km também usa combustível.
- Há 11 avisos de lint (`set-state-in-effect`) nos formulários que se preenchem ao carregar. É intencional e está documentado em `eslint.config.js`.

## Próximos passos

1. **Gerar o APK** (`npm run build:apk`, exige login no EAS) e fazer o checklist de `docs/TESTING.md` no celular do motorista. Prioridade: abertura do banco criptografado, GPS em segundo plano, voz, notificações e biometria.
2. Corrigir o que aparecer no teste real.
3. Opcional: otimizar a ordem das paradas com a Google Routes API, usando uma chave fornecida pelo usuário. É um serviço pago, por isso fica desligado por padrão.
