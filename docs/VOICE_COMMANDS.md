# Comandos de voz

O processamento passa por etapas separadas:

1. **Captura e transcrição:** `src/services/speech.ts` usa o reconhecimento do próprio Android em `pt-BR` (`expo-speech-recognition`).
2. **Interpretação:** `src/domain/voice/parser.ts` funciona por regras, localmente. Reconhece intenção, nomes, apelidos, valores (inclusive por extenso), datas relativas, horários, destinos, bancos, km, litros, categorias e formas de pagamento.
3. **Planejamento:** `src/services/voiceAssistant.ts` procura o passageiro (com tolerância a nomes parecidos), a viagem pelo horário (±30 min), os bancos livres e o que ainda falta informar.
4. **Confirmação:** a tela mostra "Entendi assim" e pede os campos que faltam, a escolha de passageiro e de banco.
5. **Execução:** usa os mesmos repositórios das telas e só acontece depois do toque em **Confirmar**.
6. **Retorno:** mensagem na tela e, se ligado nas configurações, resposta falada (`expo-speech`).

## Exemplos suportados

| Fala | Resultado |
| --- | --- |
| Agende Dona Maria para amanhã às sete da manhã, com destino ao Centro, por quarenta reais | Reserva na viagem das 07:00 de amanhã. Pede o banco. |
| Coloque José no banco da frente na viagem das oito | Reserva ou troca de banco. Pede a data se faltar. |
| Quais são os passageiros de amanhã? | Lista por viagem |
| Quantas vagas tenho na viagem das sete? | Vagas livres e quais bancos |
| Cancele a reserva de Maria | Mostra a reserva e pede confirmação |
| Registre um frete de cinquenta reais para Mangabeira | Frete hoje (remetente a completar) |
| Abasteci cento e cinquenta reais hoje / Abasteci vinte litros | Abastecimento (pede o valor se faltar) |
| Rodei duzentos e trinta quilômetros hoje | Quilometragem manual |
| Gastei vinte reais com lavagem | Despesa |
| Quanto ganhei hoje? / esta semana / este mês | Recebido, a receber e despesas |
| Quanto gastei com combustível este mês? | Total da categoria |
| Quais passageiros ainda não pagaram? | Lista com o valor que falta |
| Abra a rota da próxima viagem | Botões para o Google Maps |
| Quais são meus fretes pendentes? | Lista |
| Qual é o consumo médio do meu carro? | km/L, ou aviso de que faltam dados |
| Quando será a próxima troca de óleo? | Próximas manutenções |
| Qual foi meu faturamento com o carro atual? | Recebido e saldo do carro ativo |

## Regras de segurança

- Nada é alterado sem confirmação, e nenhuma informação é inventada: o que falta é perguntado.
- Nomes parecidos geram uma lista para escolher. Um nome desconhecido oferece "Cadastrar".
- Uma viagem inexistente **não é criada** automaticamente: o app oferece um botão para criá-la.
- Um cancelamento ambíguo mostra as reservas para escolher.
- O microfone liga só ao tocar, para depois de uma frase e nada é gravado.
- Sem reconhecimento disponível (Expo Go, celular sem serviço ou sem internet quando o aparelho não reconhece offline), a tela explica e oferece o campo de texto.

## Plugar uma IA no futuro

Implemente `SpeechProvider` (`src/services/speech.ts`) para trocar a transcrição. Para trocar a interpretação, crie uma função que devolva o mesmo `ParsedCommand` (`intent`, `entities`, `missing`). O restante (planejamento, confirmação e execução) continua igual.
