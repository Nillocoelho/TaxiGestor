# Status da implementação

Atualizado em 27/11/2026, versão **0.1.0**.

Legenda:

- ✅ Implementado e coberto por teste automático
- 🟢 Implementado (tela pronta, renderização testada), falta validar no celular
- 🟡 Parcial
- ⏳ Pendente

## Verificação desta versão

| Verificação | Resultado |
| --- | --- |
| `npm run typecheck` | sem erros |
| `npm test` | **143 testes passando** em 6 arquivos (regras, voz, SQLite real, backup, assistente, todas as telas) |
| `npx expo lint` | 0 erros e 11 avisos (`set-state-in-effect` nos formulários que se preenchem ao carregar; é intencional e está explicado em `eslint.config.js`) |
| `npx expo-doctor` | 20/20 verificações |
| `npx expo export --platform android` | bundle Hermes gerado (4,9 MB) |
| Teste em celular Android físico | **não feito**: a máquina não tem Android SDK nem Java |
| APK | **não gerado** (veja `ANDROID_BUILD.md`) |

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
| Ícone e splash | ✅ | gerados por `scripts/generate-icons.mjs` |

## Limitações conhecidas

- **O SQLite não é criptografado por inteiro.** Só os backups são. Avaliar SQLCipher (`expo-sqlite` com `useSQLCipher`) numa próxima versão, com migração do banco existente.
- O frete criado por voz fica com o remetente "A informar" e a descrição genérica, até ser editado.
- Os endereços não têm geocodificação: o Google Maps recebe o texto do endereço. Latitude e longitude existem no banco, mas a interface não as preenche.
- Cancelar uma viagem cancela as reservas, mas os pagamentos já recebidos continuam como receita. Use "Estornar" se houver devolução.
- Recargas de carros elétricos e plug-in: a tabela existe, mas não há tela.
- Endereços extras de cliente (`customer_addresses`): a tabela existe; a interface usa os endereços das reservas anteriores como sugestão.
- O PIN não vai no backup. Ele precisa ser configurado de novo no celular novo.

## Próximos passos (por prioridade)

1. Gerar o APK `preview` (EAS) e fazer o checklist de `docs/TESTING.md` no celular do motorista.
2. Ajustar o que aparecer no teste real: GPS em segundo plano, voz, notificações, biometria e textos.
3. Criptografia completa do banco (SQLCipher).
4. Tela de recargas para elétricos e plug-in.
5. Geocodificação opcional dos endereços, usando a coordenada do GPS no momento do embarque.
6. Integração opcional com a Google Routes API para otimizar a ordem das paradas, com chave fornecida pelo usuário.
