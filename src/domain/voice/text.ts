/** Text helpers for Portuguese voice commands. */

/** Lowercases and removes accents one character at a time, so indexes still match the original. */
export function fold(text: string): string {
  let out = '';
  for (const ch of text.toLowerCase()) {
    const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
    out += base.length === 1 ? base : ch;
  }
  return out;
}

const UNITS: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezasseis: 16,
  dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60,
  setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300,
  trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500, seiscentos: 600,
  seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900,
};

const isNumberWord = (w: string) => w in UNITS || w === 'mil';

/**
 * Replaces spelled-out numbers with digits in folded text:
 * "cento e cinquenta reais" -> "150 reais", "dois mil e quinhentos" -> "2500".
 * "um"/"uma" alone are kept as words because they are usually articles.
 */
export function wordsToDigits(folded: string): string {
  const tokens = folded.split(/(\s+)/);
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const w = tokens[i];
    if (!isNumberWord(w) || ((w === 'um' || w === 'uma') && !followsNumber(tokens, i))) {
      out.push(w);
      i++;
      continue;
    }
    let total = 0;
    let current = 0;
    let j = i;
    let lastConsumed = i;
    while (j < tokens.length) {
      const t = tokens[j];
      if (t in UNITS) {
        current += UNITS[t];
        lastConsumed = j;
        j++;
      } else if (t === 'mil') {
        total += (current || 1) * 1000;
        current = 0;
        lastConsumed = j;
        j++;
      } else if (/^\s+$/.test(t)) {
        j++;
      } else if (t === 'e' && j + 2 < tokens.length && isNumberWord(tokens[j + 2])) {
        j++;
      } else {
        break;
      }
    }
    out.push(String(total + current));
    i = lastConsumed + 1;
  }
  return out.join('');
}

/** "um mil", "uma e meia" etc: treat um/uma as a number only when another number word follows. */
function followsNumber(tokens: string[], i: number): boolean {
  const next = tokens[i + 2];
  return next === 'mil';
}

/** Small edit distance for fuzzy name matching. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

const HONORIFICS = new Set(['dona', 'seu', 'sr', 'sra', 'senhor', 'senhora', 'dr', 'dra', 'doutor', 'doutora', 'tia', 'tio', 'a', 'o']);

export function nameTokens(name: string): string[] {
  return fold(name)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !HONORIFICS.has(t));
}

export interface NameCandidate {
  id: string;
  name: string;
  nickname?: string | null;
}

export interface NameMatch<T extends NameCandidate> {
  candidate: T;
  score: number;
}

/**
 * Ranks people by how well `spoken` matches their name or nickname (0 = no match, 1 = exact).
 * "Dona Maria" matches nickname "Dona Maria" exactly and name "Maria Souza" well.
 */
export function matchNames<T extends NameCandidate>(spoken: string, people: T[]): NameMatch<T>[] {
  const q = nameTokens(spoken);
  if (q.length === 0) return [];
  const scored = people.map((p) => {
    const best = Math.max(scoreTokens(q, nameTokens(p.name)), p.nickname ? scoreTokens(q, nameTokens(p.nickname)) : 0);
    return { candidate: p, score: best };
  });
  return scored.filter((s) => s.score >= 0.6).sort((a, b) => b.score - a.score);
}

function scoreTokens(q: string[], target: string[]): number {
  if (target.length === 0) return 0;
  let sum = 0;
  for (const qt of q) {
    let best = 0;
    for (const tt of target) {
      if (qt === tt) best = 1;
      else {
        const d = levenshtein(qt, tt);
        const sim = 1 - d / Math.max(qt.length, tt.length);
        if (sim >= 0.75) best = Math.max(best, sim * 0.9);
      }
    }
    sum += best;
  }
  const coverage = sum / q.length;
  // Exact same token set scores 1; matching only part of a longer name scores a bit lower.
  return target.length === q.length ? coverage : coverage * 0.95;
}

export function titleCase(s: string): string {
  const small = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
  return s
    .trim()
    .split(/\s+/)
    .map((w, i) => (i > 0 && small.has(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}
