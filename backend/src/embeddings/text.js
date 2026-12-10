import { pipeline, env } from '@huggingface/transformers';
import { config } from '../config.js';
import { assertVector } from './vectors.js';

env.cacheDir = config.embeddingCacheDir;

export const TEXT_MODEL = config.textEmbeddingModel || 'Xenova/all-MiniLM-L6-v2';
export const TEXT_DIM = config.textEmbeddingDim || 384;

// Singleton: el modelo se carga una sola vez, aunque varias llamadas lleguen a la vez.
let extractorPromise;
function getExtractor() {
  extractorPromise ??= pipeline('feature-extraction', TEXT_MODEL).catch((err) => {
    extractorPromise = undefined; // permite reintentar si la descarga falló
    throw err;
  });
  return extractorPromise;
}

/**
 * embedText(texts[]) -> number[][] (cada fila: 384 valores, norma L2 ≈ 1).
 * Devuelve números planos; al guardar en MongoDB usa toDoubles() de vectors.js.
 * Nota: sentence-transformers fija max_seq_length=256 para este modelo (incluye [CLS] y [SEP]).
 * En transformers.js el truncado efectivo depende de model_max_length del tokenizer: compruébalo
 * en la primera ejecución en lugar de darlo por hecho. Mide los chunks con su tokenizer.
 */
export async function embedText(texts, { batchSize = 32 } = {}) {
  const list = Array.isArray(texts) ? texts : [texts];
  list.forEach((t, i) => {
    if (typeof t !== 'string' || !t.trim()) throw new Error(`embedText: texto vacío o inválido en la posición ${i}`);
  });
  const extractor = await getExtractor();
  const out = [];
  for (let i = 0; i < list.length; i += batchSize) {
    const tensor = await extractor(list.slice(i, i + batchSize), { pooling: 'mean', normalize: true });
    out.push(...tensor.tolist());
  }
  out.forEach((v, i) => assertVector(v, TEXT_DIM, `embedText[${i}]`));
  return out;
}
