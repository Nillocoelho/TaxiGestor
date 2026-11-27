# Segurança e privacidade

## Acesso

- **PIN opcional** de 4 a 8 dígitos. O PIN não é guardado: só um hash PBKDF2-SHA256 com sal, no `expo-secure-store` (Keystore do Android).
- **Biometria opcional** (`expo-local-authentication`). O PIN sempre continua como alternativa.
- **Tentativas erradas:** 5 livres, depois esperas de 30 s, 60 s, 120 s… até 15 min.
- **Bloqueio automático** quando o app volta do segundo plano depois de 1, 5 ou 15 minutos (configurável).

## Dados

- Tudo fica no armazenamento privado do app: banco SQLite e fotos.
- O SQLite padrão **não é criptografado** por inteiro. Um celular com root ou backups do sistema podem expor o banco. O plugin do `expo-sqlite` aceita SQLCipher (`useSQLCipher`), mas não foi ativado nesta versão porque exige gerenciar a chave e testar a migração do banco já existente. Fica como próximo passo em `docs/IMPLEMENTATION_STATUS.md`.
- Os **backups são criptografados** com senha (veja `docs/BACKUP.md`).
- Sem propaganda, sem telemetria e sem servidor. Nenhum dado sai do celular sozinho.

## Quando algo sai do celular

| Ação do motorista | O que é enviado | Para onde |
| --- | --- | --- |
| Toque em "Abrir no Maps" ou "Rota" | Endereços das paradas | Google Maps |
| Toque em "WhatsApp" | Número do cliente | WhatsApp |
| Comando de voz | Áudio da frase | Serviço de reconhecimento do Android (pode ser no aparelho ou do Google) |
| Compartilhar backup ou CSV | O arquivo | Destino escolhido pelo motorista |

## Permissões (pedidas só na hora do uso)

- **Localização:** só durante um registro de GPS iniciado pelo motorista. O segundo plano usa um serviço com notificação visível.
- **Microfone:** só enquanto o assistente está ouvindo.
- **Câmera e fotos:** só ao adicionar uma foto.
- **Notificações:** lembretes locais.

## Passageiros

- Clientes podem ser **arquivados** ou ter os **dados pessoais removidos** (nome, telefone, endereço e observações são apagados). Os registros financeiros continuam consistentes.

## Código

- Não há chaves nem credenciais no repositório.
- O `.gitignore` bloqueia `*.db`, `*.tgbackup`, `*.jks`, `*.keystore` e `credentials.json`.
- A criptografia vem de bibliotecas auditadas. Não há algoritmo próprio.
