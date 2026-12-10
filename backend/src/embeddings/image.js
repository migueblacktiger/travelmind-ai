import path from 'node:path';
import {
  env, AutoTokenizer, CLIPTextModelWithProjection,
  AutoProcessor, CLIPVisionModelWithProjection, RawImage
} from '@huggingface/transformers';
import { config } from '../config.js';
import { assertVector, l2Normalize } from './vectors.js';

env.cacheDir = config.embeddingCacheDir;

export const IMAGE_MODEL = 'Xenova/clip-vit-base-patch32';
export const IMAGE_DIM = 512;

// Singletons: cada componente de CLIP se carga una sola vez.
const cache = {};
function once(key, loader) {
  cache[key] ??= loader().catch((err) => { delete cache[key]; throw err; });
  return cache[key];
}
const getTokenizer = () => once('tok', () => AutoTokenizer.from_pretrained(IMAGE_MODEL));
const getTextModel = () => once('txt', () => CLIPTextModelWithProjection.from_pretrained(IMAGE_MODEL));
const getProcessor = () => once('proc', () => AutoProcessor.from_pretrained(IMAGE_MODEL));
const getVisionModel = () => once('vis', () => CLIPVisionModelWithProjection.from_pretrained(IMAGE_MODEL));

function rowsOf(tensor, label) {
  const [n, d] = tensor.dims;
  if (d !== IMAGE_DIM) throw new Error(`${label}: dimensión ${d}, se esperaba ${IMAGE_DIM}`);
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const row = l2Normalize(Array.from(tensor.data.subarray(i * d, (i + 1) * d)));
    assertVector(row, IMAGE_DIM, `${label}[${i}]`);
    rows.push(row);
  }
  return rows;
}

/** embedImages(paths[] | RawImage[]) -> number[][] (512 valores normalizados), procesando por lotes. */
export async function embedImages(paths, { batchSize = 8 } = {}) {
  const [processor, model] = await Promise.all([getProcessor(), getVisionModel()]);
  const out = [];
  for (let i = 0; i < paths.length; i += batchSize) {
    const images = await Promise.all(
      paths.slice(i, i + batchSize).map((p) => (p instanceof RawImage ? p : RawImage.read(path.resolve(p))))
    );
    const inputs = await processor(images);
    const { image_embeds } = await model(inputs);
    out.push(...rowsOf(image_embeds, 'embedImages'));
  }
  return out;
}

/** embedImage(path) -> number[512] */
export async function embedImage(filePath) {
  return (await embedImages([filePath]))[0];
}

/**
 * embedTextForImage(text | text[]) -> number[512] | number[][]
 * Texto -> CLIP (NO MiniLM): solo comparte espacio vectorial con embedImage().
 * El tokenizer de CLIP admite 77 tokens; textos más largos se truncan.
 * CLIP rinde mucho mejor en inglés: para consultas en español prueba también una traducción.
 */
export async function embedTextForImage(text, { batchSize = 32 } = {}) {
  const single = typeof text === 'string';
  const list = single ? [text] : text;
  const [tokenizer, model] = await Promise.all([getTokenizer(), getTextModel()]);
  const out = [];
  for (let i = 0; i < list.length; i += batchSize) {
    const inputs = tokenizer(list.slice(i, i + batchSize), { padding: true, truncation: true });
    const { text_embeds } = await model(inputs);
    out.push(...rowsOf(text_embeds, 'embedTextForImage'));
  }
  return single ? out[0] : out;
}

/** embedImageBuffer(Buffer, mimeType) -> number[512]. Para imágenes subidas por el usuario (sin escribir a disco). */
export async function embedImageBuffer(buffer, mimeType = 'image/jpeg') {
  const image = await RawImage.fromBlob(new Blob([buffer], { type: mimeType }));
  return (await embedImages([image]))[0];
}
