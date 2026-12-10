import { splitSentences } from './sentences.js';
import { chunkFixed } from './fixed.js';
import { chunkSentences } from './sentence.js';
import { chunkSemantic } from './semantic.js';

export const ESTRATEGIAS = ['fixed-size', 'sentence-aware', 'semantic'];

// Parámetros sugeridos por la rúbrica. El umbral semántico se elige con --probar-umbrales.
export const DEFAULTS = {
  'fixed-size': { chunk_size: 256, overlap: 32, unidad: 'tokens' },
  'sentence-aware': { max_oraciones: 5, overlap_oraciones: 1, max_tokens: 256 },
  semantic: { umbral: 0.8, ventana: 2, min_oraciones: 2, max_tokens: 256 }
};

/**
 * chunkText(estrategia, texto, { countTokens, embed, dedupe, options })
 *  - countTokens(texto) -> nº de tokens del tokenizer de MiniLM
 *  - embed(textos[]) -> vectores (solo para semantic)
 *  - dedupe: elimina oraciones idénticas repetidas dentro del mismo documento antes de cortar
 * Devuelve { chunks: [{chunk_texto, n_tokens, n_oraciones?}], params }.
 */
export async function chunkText(estrategia, text, { countTokens, embed, dedupe = false, options = {} }) {
  if (!ESTRATEGIAS.includes(estrategia)) throw new Error(`Estrategia desconocida: ${estrategia}`);
  const params = { ...DEFAULTS[estrategia], ...options, dedupe_oraciones: Boolean(dedupe) };
  let sentences = splitSentences(text);
  if (dedupe) sentences = [...new Set(sentences)];

  if (estrategia === 'fixed-size') {
    const src = dedupe ? sentences.join(' ') : text;
    return { chunks: chunkFixed(src, { countTokens, chunkSize: params.chunk_size, overlap: params.overlap }), params };
  }
  if (estrategia === 'sentence-aware') {
    return {
      chunks: chunkSentences(sentences, { countTokens, maxSentences: params.max_oraciones, overlap: params.overlap_oraciones, maxTokens: params.max_tokens }),
      params
    };
  }
  if (typeof embed !== 'function') throw new Error('semantic: falta la función embed');
  const embeddings = sentences.length ? await embed(sentences) : [];
  return {
    chunks: chunkSemantic(sentences, embeddings, {
      countTokens, threshold: params.umbral, window: params.ventana, minSentences: params.min_oraciones, maxTokens: params.max_tokens
    }),
    params
  };
}
