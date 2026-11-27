# Backup e restauração

## Conteúdo

Todas as tabelas (clientes, viagens, reservas, fretes, pagamentos, lançamentos, veículos ativos e arquivados, abastecimentos, manutenções, quilometragem, GPS, lembretes, configurações e histórico de backups) e as fotos (carros, encomendas e motorista).

## Formato (`.tgbackup`)

```json
{
  "format": "taxigestor-backup",
  "version": 1,
  "kdf": { "alg": "pbkdf2-sha256", "iterations": 100000, "salt": "<base64>" },
  "cipher": "aes-256-gcm",
  "nonce": "<base64>",
  "data": "<base64 do JSON criptografado>"
}
```

O JSON interno tem `format: "taxigestor-dados"`, `schemaVersion`, `tables` e `files` (caminho relativo → base64). A criptografia é autenticada (AES-256-GCM) e a chave é derivada da senha com PBKDF2-SHA256, usando as bibliotecas auditadas `@noble/ciphers` e `@noble/hashes`.

## Fazer backup

Mais → Backup → **Fazer backup**:

1. Digite uma senha de pelo menos 6 caracteres. **Sem ela, o arquivo não abre.**
2. Escolha onde salvar: Google Drive, e-mail, WhatsApp, pasta Downloads etc.

## Restaurar (mesmo celular ou outro)

Mais → Backup → **Restaurar** → escolher o arquivo → senha → conferir o resumo → confirmar.

Proteções:

- Senha errada ou arquivo corrompido: nada acontece.
- Backup de uma versão **mais nova** do app: o app pede para atualizar antes.
- Antes de trocar os dados, uma cópia criptografada (com a chave do banco) dos dados atuais fica em `Documentos/seguranca/` do app.
- A troca acontece numa transação: se algo falhar, os dados atuais continuam como estavam.
- Referências quebradas são detectadas (`PRAGMA foreign_key_check`) e cancelam a restauração.

## Trocar de celular

1. No celular antigo, faça um backup e salve no Drive.
2. No celular novo, instale o APK e, na primeira tela, toque em **Já tenho um backup**.
3. Restaure o arquivo com a senha.

O PIN e a chave do banco ficam no armazenamento seguro do Android e **não** vão no backup (por segurança). No celular novo o app cria uma chave nova e você configura o PIN de novo.
