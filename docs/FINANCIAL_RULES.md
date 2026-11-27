# Regras financeiras

- Valores em **centavos inteiros**. A exibição usa `formatBRL` e a digitação usa `parseMoney` (aceita "40", "40,50", "R$ 1.234,56").
- **Recebido** soma os lançamentos de receita ativos (pagamentos de passagens e fretes, mais receitas manuais).
- **Previsto** soma o valor das reservas e fretes não cancelados no período.
- **A receber** é o previsto menos o que já foi pago desses itens.
- **Despesas** são os lançamentos de despesa ativos: manuais, abastecimentos e manutenções com valor.
- **Saldo operacional** é recebido menos despesas registradas. **Não é lucro líquido**: não inclui depreciação, impostos, parcelas do carro nem despesas que não foram registradas. A tela diz isso.
- **Receita/km** e **combustível/km** usam a quilometragem do período. Quando a viagem tem hodômetro, o GPS dela é ignorado.

## Pagamentos

- Registrar um pagamento grava `payments` e o lançamento de receita **na mesma transação**.
- Cada formulário de pagamento gera uma `idempotency_key`. Um segundo toque com a mesma chave devolve o pagamento já gravado.
- Pagamentos parciais são permitidos, mas um pagamento acima do saldo em aberto é recusado.
- Situação: `pendente` (nada pago), `parcial` ou `pago`.
- **Estorno** marca o pagamento e o lançamento como `estornado`. Nada é apagado e o CSV mostra os estornos.
- Reserva cancelada não aceita pagamento. Cancelar uma viagem cancela as reservas, mas mantém os pagamentos já recebidos no histórico.

## Lançamentos automáticos

| Origem | Categoria | Chave única |
| --- | --- | --- |
| Pagamento de passagem | `passagem` | `('payment', payment.id)` |
| Pagamento de frete | `frete` | `('payment', payment.id)` |
| Abastecimento | `combustivel` | `('fuel', fuel.id)` |
| Manutenção com valor | `manutencao` / `troca_oleo` / `pneus` | `('maintenance', id)` |

Excluir um abastecimento ou uma manutenção **estorna** o lançamento correspondente.

## Categorias de despesa

Combustível, manutenção, troca de óleo, pneus, lavagem, estacionamento, pedágio, alimentação, seguro, documentação e outras.

## CSV

Separado por `;`, com vírgula decimal (abre direto no Excel em português). Colunas: data, tipo, categoria, descrição, valor, forma de pagamento, situação e origem.
