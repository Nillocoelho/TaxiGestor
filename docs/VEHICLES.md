# Veículos

## Cadastro

Campos: marca, modelo, versão, ano, cor (nome e tom usado no desenho), placa (formato antigo ou Mercosul), apelido, carroceria (sedan, hatch, SUV, minivan, outro), motorização (combustão, híbrida convencional, híbrida plug-in, elétrica), combustível, tanque (L), layout de bancos (4, 5, 7 ou 8 lugares), km inicial, data de início e foto real.

A sugestão inicial é **Toyota Corolla Hybrid, sedan, híbrida convencional, 5 lugares (4 passageiros)**. Ano, cor, placa e km **ficam em branco** até o motorista informar.

## Desenhos

- `CarSide.tsx`: lateral estilizada por carroceria, pintada com a cor cadastrada. A foto real, quando existe, substitui o desenho.
- `SeatMap.tsx`: interior visto de cima, gerado a partir do layout. O banco do motorista nunca é reservável. A legenda usa cor e texto, nunca só cor.

## Troca de carro (a cada ~2 anos)

Tela **Minha Garagem → Substituir veículo**:

1. Informar data e km final do carro atual.
2. Cadastrar o carro novo.
3. O app verifica:
   - se há viagem em andamento ou GPS ligado (bloqueia);
   - se cada viagem futura cabe no layout novo, com os mesmos bancos ocupados ou bloqueados (lista os problemas e bloqueia).
4. Confirmar: numa única transação o carro antigo é arquivado, o novo é ativado e as viagens futuras passam para o carro novo.

Nada é apagado e nada é transferido em silêncio. Viagens concluídas, abastecimentos, manutenções, km e lançamentos continuam ligados ao carro antigo. Cada viagem guarda um snapshot do carro (modelo, cor, placa, carroceria), então o histórico continua mostrando o carro certo.

## Comparação entre carros

`vehicleStats` calcula km percorrido, combustível, manutenção, outras despesas, receita, saldo, viagens, passageiros, fretes e meses de uso. Na comparação use os indicadores normalizados (custo/km, receita/km, despesa média mensal, consumo), porque os períodos de uso são diferentes.

## Elétricos e plug-in

A tabela `energy_charge_records` já existe. O registro de recargas (kWh, custo/kWh, km/kWh) fica para uma versão futura. Híbridos convencionais usam km/L e não precisam de dados de bateria.
