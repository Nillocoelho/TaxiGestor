# Design system

Base: o protótipo aprovado em `docs/prototipo/TaxiGestor.html`. Tokens em `src/theme/theme.ts`.

## Cores

| Token | Claro | Escuro | Uso |
| --- | --- | --- | --- |
| `green` | #17804A | #3FBB76 | Ação principal, reservado, recebido |
| `graphite` | #262B2F | #0A0D0C | Cartão do carro, seleção, motorista |
| `blue` | #2560C6 | #6E9EF0 | Embarcado, em andamento |
| `orange` | #C9650F | #EE9A4B | Bloqueado, atenção, despesas |
| `red` | #BC3B33 | #EC716A | Pendente, vencido, ações destrutivas |
| `seatFree` | #CBD3CE | #47514C | Banco livre |
| `surface`/`surface2`/`bg` | branco e neutros esverdeados | — | Fundos |

O tema segue o celular, com opção de forçar claro ou escuro em Configurações.

## Tipografia

Fonte do sistema. Escala: `display` 28, `title` 20, `big` 22, `body` 16, `small` 14, `label` 12 (maiúsculas, espaçado) e `tiny` 12. Números usam `tabular-nums`.

## Componentes (`src/components/ui.tsx`)

`Screen`, `Card`, `Button` (primary/secondary/danger/ghost), `IconButton`, `Pill` (sempre com texto), `Kpi`/`KpiGrid`, `KeyValue`, `ListItem`, `Field`, `Choice`, `Segmented`, `Toggle`, `Sheet`, `ConfirmSheet`, `Notice`, `ErrorBox`, `EmptyState`, `Loading`. Ícones em SVG estão em `Icon.tsx`.

## Regras

- Áreas de toque de pelo menos 52 px (`TOUCH`).
- Estado nunca indicado só por cor: sempre há texto ou ícone junto.
- Ações destrutivas sempre passam por `ConfirmSheet`.
- Cada lista tem estado vazio com texto explicando o que fazer.
- A navegação inferior tem Início, Agenda, Voz (central, em destaque), Fretes e Financeiro. O resto fica em **Mais**.
- O nome e a identidade do app ficam em `BRAND` (`theme.ts`) e `app.json`. Os ícones são gerados por `node scripts/generate-icons.mjs`.
