import { cosine, mean } from '../embeddings/math.js';

/** Similitud en cada frontera i|i+1: coseno entre la media de las `window` oraciones previas y las `window` siguientes. */
export function breakpointSimilarities(embeddings, window = 2) {
  const sims = [];
  for (let i = 0; i < embeddings.length - 1; i += 1) {
    const left = embeddings.slice(Math.max(0, i - window + 1), i + 1);
    const right = embeddings.slice(i + 1, Math.min(embeddings.length, i + 1 + window));
    sims.push(cosine(mean(left), mean(right)));
  }
  return sims;
}

/**
 * Semantic chunking: corta donde la similitud cae por debajo de `threshold`.
 * Reglas: mínimo minSentences por chunk (no se corta antes) y máximo maxTokens
 * (corte forzoso, prevalece sobre el mínimo). Una cola de menos de minSentences se
 * fusiona con el chunk anterior si cabe en maxTokens.
 */
export function chunkSemantic(sentences, embeddings, { countTokens, threshold = 0.8, window = 2, minSentences = 2, maxTokens = 256 }) {
  const n = sentences.length;
  if (!n) return [];
  if (embeddings.length !== n) throw new Error('semantic: se necesita un embedding por oración');
  const t = sentences.map(countTokens);
  const sims = breakpointSimilarities(embeddings, window);
  const groups = [];
  let cur = [0];
  let curTok = t[0];
  for (let i = 1; i < n; i += 1) {
    const exceeds = curTok + t[i] > maxTokens;
    const cut = sims[i - 1] < threshold && cur.length >= minSentences;
    if (exceeds || cut) { groups.push(cur); cur = []; curTok = 0; }
    cur.push(i);
    curTok += t[i];
  }
  groups.push(cur);
  const tokensOf = (g) => g.reduce((a, i) => a + t[i], 0);
  const last = groups[groups.length - 1];
  if (groups.length > 1 && last.length < minSentences && tokensOf(groups[groups.length - 2]) + tokensOf(last) <= maxTokens) {
    groups.splice(groups.length - 2, 2, [...groups[groups.length - 2], ...last]);
  }
  return groups.map((g) => ({ chunk_texto: g.map((i) => sentences[i]).join(' '), n_tokens: tokensOf(g), n_oraciones: g.length }));
}
