/**
 * Sentence-aware: ventanas de hasta maxSentences oraciones con solape de `overlap` oraciones
 * (paso = maxSentences - overlap = 4 con los valores por defecto). Si 5 oraciones superan
 * maxTokens se acorta la ventana (mínimo 1 oración) para no pasar el límite del modelo.
 * Se detiene cuando una ventana llega al final: el último chunk siempre aporta oraciones
 * nuevas y nunca es solo la oración repetida por el solape.
 */
export function chunkSentences(sentences, { countTokens, maxSentences = 5, overlap = 1, maxTokens = 256 }) {
  if (overlap >= maxSentences) throw new Error('sentence-aware: overlap debe ser menor que max_oraciones');
  const t = sentences.map(countTokens);
  const chunks = [];
  let s = 0;
  while (s < sentences.length) {
    let e = s;
    let tok = 0;
    while (e < sentences.length && e - s < maxSentences && (e === s || tok + t[e] <= maxTokens)) { tok += t[e]; e += 1; }
    chunks.push({ chunk_texto: sentences.slice(s, e).join(' '), n_tokens: tok, n_oraciones: e - s });
    if (e >= sentences.length) break;
    s = Math.max(s + 1, e - overlap);
  }
  return chunks;
}
