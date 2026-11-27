type IdGenerator = () => string;

let generator: IdGenerator = () => {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  throw new Error('Nenhum gerador de UUID configurado');
};

/** The app wires expo-crypto's randomUUID here at startup; tests use Node's crypto. */
export function setIdGenerator(fn: IdGenerator) {
  generator = fn;
}

export function newId(): string {
  return generator();
}

export function nowISO(): string {
  return new Date().toISOString();
}
