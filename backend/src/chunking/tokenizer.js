import { AutoTokenizer, env } from '@huggingface/transformers';
import { config } from '../config.js';
import { TEXT_MODEL } from '../embeddings/text.js';

env.cacheDir = config.embeddingCacheDir;

let tokenizerPromise;
/**
 * Devuelve countTokens(texto): nº de tokens (sin [CLS]/[SEP]) con el tokenizer de MiniLM.
 * Se cuenta por palabra (separada por espacios) con caché: es exacto para BERT, que
 * pre-tokeniza por espacios y puntuación, y evita tokenizar miles de veces las mismas palabras.
 */
export async function getTokenCounter() {
  tokenizerPromise ??= AutoTokenizer.from_pretrained(TEXT_MODEL).catch((err) => { tokenizerPromise = undefined; throw err; });
  const tokenizer = await tokenizerPromise;
  const cache = new Map();
  const ofWord = (w) => {
    let n = cache.get(w);
    if (n === undefined) { n = tokenizer.encode(w, { add_special_tokens: false }).length; cache.set(w, n); }
    return n;
  };
  return (text) => (String(text).match(/\S+/g) || []).reduce((a, w) => a + ofWord(w), 0);
}
