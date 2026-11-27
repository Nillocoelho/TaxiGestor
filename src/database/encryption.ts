/**
 * Decides how to open the database with SQLCipher. Pure, so it can be unit tested.
 *
 * - sem_suporte: the build has no SQLCipher (Expo Go, web). Open normally; the screen warns.
 * - abrir: new empty file or an already encrypted file. Set the key and open.
 * - migrar: an older plain database with data. Export it into an encrypted copy first.
 */
export type EncryptionPlan = 'sem_suporte' | 'abrir' | 'migrar';

export function planEncryption(probe: { cipherAvailable: boolean; plainReadable: boolean; tableCount: number }): EncryptionPlan {
  if (!probe.cipherAvailable) return 'sem_suporte';
  if (probe.plainReadable && probe.tableCount > 0) return 'migrar';
  return 'abrir';
}

/** Raw 256-bit key syntax: SQLCipher uses it directly, without its own password KDF. */
export function keyPragma(hexKey: string): string {
  if (!/^[0-9a-f]{64}$/.test(hexKey)) throw new Error('Chave do banco inválida');
  return `PRAGMA key = "x'${hexKey}'";`;
}

export function attachEncryptedSql(path: string, hexKey: string): string {
  if (!/^[0-9a-f]{64}$/.test(hexKey)) throw new Error('Chave do banco inválida');
  return `ATTACH DATABASE '${path.replace(/'/g, "''")}' AS cifrado KEY "x'${hexKey}'";`;
}
