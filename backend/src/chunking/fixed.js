/**
 * Fixed-size por tokens (chunk_size, overlap), alineado a límites de palabra.
 *
 * Por qué no "cortar tokens y decode": el tokenizer de MiniLM es uncased, así que decode()
 * devuelve minúsculas (y normalmente sin tildes), con la puntuación reescrita; ese texto iría
 * al prompt del LLM. Aquí los tokens se cuentan con el tokenizer real, pero el texto del chunk
 * es el original (substring). Como BERT pre-tokeniza por espacios y puntuación, la suma de
 * tokens por palabra coincide con los tokens del texto completo.
 * Resultado: n_tokens <= chunkSize y solape >= overlap tokens (en el borde de palabra).
 */
export function chunkFixed(text, { countTokens, chunkSize = 256, overlap = 32 }) {
  if (overlap >= chunkSize) throw new Error('fixed-size: overlap debe ser menor que chunk_size');
  const src = String(text);
  const words = [...src.matchAll(/\S+/g)].map((m) => ({ s: m.index, e: m.index + m[0].length, t: countTokens(m[0]) }));
  const chunks = [];
  let s = 0;
  while (s < words.length) {
    let e = s;
    let tok = 0;
    while (e < words.length && (e === s || tok + words[e].t <= chunkSize)) { tok += words[e].t; e += 1; }
    chunks.push({ chunk_texto: src.slice(words[s].s, words[e - 1].e), n_tokens: tok });
    if (e >= words.length) break;
    let back = e;
    let ov = 0;
    while (back > s + 1 && ov < overlap) { back -= 1; ov += words[back].t; }
    s = back; // back >= s+1: siempre hay avance
  }
  return chunks;
}
