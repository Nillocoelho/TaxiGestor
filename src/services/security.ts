import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Crypto from 'expo-crypto';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToBase64, base64ToBytes, utf8Encode } from '@/utils/encoding';

/**
 * Optional PIN + biometrics. The PIN is never stored: only a salted PBKDF2 hash in SecureStore.
 * Repeated wrong attempts lock the PIN for an increasing time.
 */
const KEY_PIN = 'tg.pin.v1';
const KEY_BIO = 'tg.bio.v1';
const KEY_FAILS = 'tg.pin.fails.v1';
const ITER = 60_000;

interface StoredPin {
  salt: string;
  hash: string;
  iter: number;
}

async function hashPin(pin: string, salt: Uint8Array, iter: number) {
  return bytesToBase64(await pbkdf2Async(sha256, utf8Encode(pin), salt, { c: iter, dkLen: 32 }));
}

export const isValidPin = (pin: string) => /^\d{4,8}$/.test(pin);

export async function hasPin(): Promise<boolean> {
  return (await SecureStore.getItemAsync(KEY_PIN)) != null;
}

export async function setPin(pin: string): Promise<void> {
  if (!isValidPin(pin)) throw new Error('O PIN deve ter de 4 a 8 números');
  const salt = Crypto.getRandomBytes(16);
  const stored: StoredPin = { salt: bytesToBase64(salt), hash: await hashPin(pin, salt, ITER), iter: ITER };
  await SecureStore.setItemAsync(KEY_PIN, JSON.stringify(stored));
  await SecureStore.deleteItemAsync(KEY_FAILS);
}

export async function removePin(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_PIN);
  await SecureStore.deleteItemAsync(KEY_BIO);
  await SecureStore.deleteItemAsync(KEY_FAILS);
}

interface Fails {
  count: number;
  lockedUntil: number;
}

async function getFails(): Promise<Fails> {
  const raw = await SecureStore.getItemAsync(KEY_FAILS);
  return raw ? (JSON.parse(raw) as Fails) : { count: 0, lockedUntil: 0 };
}

/** Seconds the driver still has to wait before trying again (0 = can try). */
export async function pinLockSeconds(): Promise<number> {
  const f = await getFails();
  return Math.max(0, Math.ceil((f.lockedUntil - Date.now()) / 1000));
}

export async function checkPin(pin: string): Promise<{ ok: boolean; waitSeconds: number }> {
  const wait = await pinLockSeconds();
  if (wait > 0) return { ok: false, waitSeconds: wait };
  const raw = await SecureStore.getItemAsync(KEY_PIN);
  if (!raw) return { ok: true, waitSeconds: 0 };
  const s = JSON.parse(raw) as StoredPin;
  const ok = (await hashPin(pin, base64ToBytes(s.salt), s.iter)) === s.hash;
  if (ok) {
    await SecureStore.deleteItemAsync(KEY_FAILS);
    return { ok: true, waitSeconds: 0 };
  }
  const f = await getFails();
  const count = f.count + 1;
  // 5 free attempts, then 30s, 60s, 120s ... up to 15 minutes.
  const lockMs = count >= 5 ? Math.min(15 * 60_000, 30_000 * 2 ** (count - 5)) : 0;
  await SecureStore.setItemAsync(KEY_FAILS, JSON.stringify({ count, lockedUntil: Date.now() + lockMs }));
  return { ok: false, waitSeconds: Math.ceil(lockMs / 1000) };
}

export async function biometricsAvailable(): Promise<boolean> {
  return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
}

export async function biometricsEnabled(): Promise<boolean> {
  return (await SecureStore.getItemAsync(KEY_BIO)) === '1';
}

export async function setBiometricsEnabled(on: boolean): Promise<void> {
  if (on) await SecureStore.setItemAsync(KEY_BIO, '1');
  else await SecureStore.deleteItemAsync(KEY_BIO);
}

export async function authenticateBiometric(): Promise<boolean> {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Desbloquear o TaxiGestor', cancelLabel: 'Usar PIN', disableDeviceFallback: true });
  return r.success;
}
