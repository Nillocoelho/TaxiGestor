# Integração com Google Maps

Usa os **Google Maps URLs** oficiais (https://developers.google.com/maps/documentation/urls/get-started), sem chave de API e sem custo. Os links abrem o app do Google Maps instalado e, se ele não existir, o navegador.

Código: `src/domain/maps.ts`.

| Função | Uso |
| --- | --- |
| `searchUrl(place)` | Abrir um endereço (embarque, desembarque, cliente, coleta, entrega) |
| `directionsUrl({ destination, origin?, waypoints?, navigate? })` | Rota. Sem `origin`, o Google usa a localização atual. |
| `splitRoute(stops)` | Divide rotas longas em trechos de até 9 paradas intermediárias. Cada trecho começa onde o anterior terminou. |
| `whatsappUrl(phone)` / `telUrl(phone)` | Abrir conversa ou ligação, sempre por toque do motorista |

- Os parâmetros são codificados com `encodeURIComponent`. Quando a parada tem latitude e longitude, elas são usadas no lugar do endereço.
- O limite de paradas é de 9 intermediárias no app do Google Maps. Alguns navegadores de celular aceitam só 3; nesse caso use `splitRoute(stops, 3)`.
- Distâncias, tempos e trânsito **não** são estimados pelo app.
- O endereço só é enviado ao Google quando o motorista toca em um botão do Maps (veja `docs/SECURITY.md`).

## Futuro: Google Routes API

Para otimizar a ordem das paradas automaticamente, crie um serviço que receba as paradas e devolva a ordem sugerida, mantendo `validateStopOrder` (o embarque vem antes do desembarque e a coleta antes da entrega). Isso exige uma chave paga, que deve ficar **fora** do código, e por isso não entrou na versão 0.1.
