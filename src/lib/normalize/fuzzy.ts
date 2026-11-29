/**
 * Typo tolerance for medication search (§5.1). Pure and dependency-free so the
 * search stays local and fast (§7.2 perf budget).
 */

/**
 * Optimal-string-alignment distance: Levenshtein plus adjacent transpositions.
 * With `max`, stops early and returns `max + 1` once the distance must exceed
 * it, which keeps searching a large catalog cheap.
 */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = new Array<number>(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  let row = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    row[0] = i;
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      row[j] = d;
      rowMin = Math.min(rowMin, d);
    }
    if (rowMin > max) return max + 1;
    [before, prev, row] = [prev, row, before];
  }
  return prev[b.length]!;
}

/**
 * How well a typed name matches a key: 0 for a prefix match either way, 1 for
 * a near miss (a typo in the typed part), null for no match. Typos are only
 * forgiven once enough has been typed to avoid matching everything: one edit
 * from 5 characters, two from 9.
 */
export function matchScore(typed: string, key: string): 0 | 1 | null {
  if (typed.length === 0) return null;
  if (key.startsWith(typed) || typed.startsWith(key)) return 0;
  if (typed.length < 5) return null;
  const allowed = typed.length >= 9 ? 2 : 1;
  // Compare against the same-length start of the key (a partly typed word)
  // and against the whole key (a fully typed, misspelled word).
  if (editDistance(typed, key.slice(0, typed.length), allowed) <= allowed) return 1;
  return editDistance(typed, key, allowed) <= allowed ? 1 : null;
}
