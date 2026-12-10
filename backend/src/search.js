import { getDb } from './db.js';
import { cosine } from './embeddings/math.js';

/** Número de candidatos del ANN: ~10×k, con un mínimo para que el prefiltro no deje pocos resultados. */
export const numCandidates = (k) => Math.min(10000, Math.max(k * 10, 100));

/** Atlas normaliza el coseno a (1 + cos) / 2 en vectorSearchScore; el respaldo local usa la misma escala. */
export const scoreAtlas = (cos) => (1 + cos) / 2;

/** ¿El error indica que el servidor no tiene $vectorSearch (Mongo local) o que falta el índice? */
export function vectorSearchNoDisponible(err) {
  return err?.code === 40324
    || /Unrecognized pipeline stage name|\$vectorSearch|SearchNotEnabled|vector search index|index .* not found/i.test(err?.message || '');
}

/** Filtros de chunks en las dos sintaxis: `filter` de $vectorSearch (Atlas) y `$match` normal. */
export function filtrosChunks({ estrategia, idioma, categoria, fechaDesde, fechaHasta }) {
  const atlas = [{ estrategia_chunking: { $eq: estrategia } }, { idioma: { $eq: idioma } }];
  const match = { estrategia_chunking: estrategia, idioma };
  if (categoria) { atlas.push({ categoria: { $eq: categoria } }); match.categoria = categoria; }
  if (fechaDesde) atlas.push({ fecha: { $gte: fechaDesde } });
  if (fechaHasta) atlas.push({ fecha: { $lte: fechaHasta } });
  if (fechaDesde || fechaHasta) {
    match.fecha = {};
    if (fechaDesde) match.fecha.$gte = fechaDesde;
    if (fechaHasta) match.fecha.$lte = fechaHasta;
  }
  return { filter: { $and: atlas }, match };
}

/** Pipeline posterior común a los tres modos: documento padre, imagen y proyección sin `embedding`. */
export function etapasChunk() {
  return [
    {
      $lookup: {
        from: 'documentos', localField: 'doc_id', foreignField: '_id', as: 'documento',
        pipeline: [{ $project: { titulo: 1, slug: 1, idioma: 1, fecha: 1, imagenes: 1, 'metadatos.categoria': 1, 'metadatos.region': 1, 'metadatos.resumen': 1 } }]
      }
    },
    { $unwind: '$documento' },
    {
      $lookup: {
        from: 'imagenes', localField: 'documento.imagenes', foreignField: '_id', as: 'imagenes',
        pipeline: [{ $project: { ruta_archivo: 1, descripcion: 1 } }]
      }
    },
    {
      $project: {
        doc_id: 1, chunk_index: 1, estrategia_chunking: 1, chunk_texto: 1, n_tokens: 1,
        categoria: 1, idioma: 1, fecha: 1, score: 1, modelo: 1,
        'documento.titulo': 1, 'documento.slug': 1, 'documento.metadatos': 1, imagenes: 1
      }
    }
  ];
}

/** Búsqueda vectorial sobre `chunks`. Atlas: $vectorSearch. Sin Atlas: coseno en Node (misma salida). */
export async function buscarChunksVectorial(queryVector, filtros, k) {
  const col = getDb().collection('chunks');
  const { filter, match } = filtrosChunks(filtros);
  try {
    const items = await col.aggregate([
      { $vectorSearch: { index: 'vidx_chunks', path: 'embedding', queryVector, numCandidates: numCandidates(k), limit: k, filter } },
      { $addFields: { score: { $meta: 'vectorSearchScore' } } },
      ...etapasChunk()
    ]).toArray();
    return { items, operacion: '$vectorSearch (vidx_chunks) + $addFields + $lookup + $project' };
  } catch (err) {
    if (!vectorSearchNoDisponible(err)) throw err;
    const candidatos = await col.find(match, { projection: { embedding: 1 } }).toArray();
    const top = candidatos
      .map((c) => ({ _id: c._id, score: scoreAtlas(cosine(queryVector, c.embedding)) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
    const scores = new Map(top.map((t) => [String(t._id), t.score]));
    const items = (await col.aggregate([{ $match: { _id: { $in: top.map((t) => t._id) } } }, ...etapasChunk()]).toArray())
      .map((c) => ({ ...c, score: scores.get(String(c._id)) }))
      .sort((a, b) => b.score - a.score);
    return {
      items,
      operacion: 'coseno local en Node + $lookup + $project',
      aviso: `Sin $vectorSearch (¿no es Atlas o falta vidx_chunks?). Se usó el respaldo local, sin ANN. Motivo: ${err.message}`
    };
  }
}

/** Búsqueda léxica ($text) sobre chunk_texto, con los mismos filtros, para comparar contra la semántica. */
export async function buscarChunksTexto(query, filtros, k) {
  const { match } = filtrosChunks(filtros);
  const items = await getDb().collection('chunks').aggregate([
    { $match: { $text: { $search: query }, ...match } },
    { $addFields: { score: { $meta: 'textScore' } } },
    { $sort: { score: -1 } },
    { $limit: k },
    ...etapasChunk()
  ]).toArray();
  return { items, operacion: '$text (idx_texto_chunk) + $match + $lookup + $project' };
}

/** Búsqueda híbrida con Reciprocal Rank Fusion y re-ranking por diversidad/documento. */
export async function buscarChunksHibrido(query, queryVector, filtros, k) {
  const candidatos = Math.min(Math.max(k * 3, 12), 30);
  const vector = await buscarChunksVectorial(queryVector, filtros, candidatos);
  let texto = { items: [], operacion: 'sin coincidencia léxica' };
  try {
    texto = await buscarChunksTexto(query, filtros, candidatos);
  } catch (_err) {
    texto = { items: [], operacion: 'búsqueda léxica no disponible' };
  }

  const fused = new Map();
  const guardar = (items, source) => {
    items.forEach((item, rank) => {
      const id = String(item._id);
      const actual = fused.get(id) || { item, vectorScore: 0, textScore: 0, rrf: 0 };
      if (source === 'vector') actual.vectorScore = item.score || 0;
      if (source === 'text') actual.textScore = item.score || 0;
      actual.rrf += 1 / (60 + rank + 1);
      fused.set(id, actual);
    });
  };
  guardar(vector.items, 'vector');
  guardar(texto.items, 'text');

  const terms = new Set(query.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/).filter((term) => term.length > 2));
  const ranked = [...fused.values()].map((entry) => {
    const title = `${entry.item.documento?.titulo || ''} ${entry.item.documento?.metadatos?.resumen || ''}`.toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const overlap = [...terms].filter((term) => title.includes(term)).length;
    const metadataBoost = terms.size ? overlap / terms.size : 0;
    return { ...entry, rerank: entry.rrf + (metadataBoost * 0.08) };
  }).sort((a, b) => b.rerank - a.rerank);

  const byDocument = new Map();
  const diversificados = [];
  for (const entry of ranked) {
    const docId = String(entry.item.doc_id);
    const count = byDocument.get(docId) || 0;
    if (count < 2) {
      diversificados.push(entry);
      byDocument.set(docId, count + 1);
    }
  }

  const items = diversificados.slice(0, k).map((entry) => ({
    ...entry.item,
    score: Math.max(entry.vectorScore, entry.textScore ? scoreAtlas(entry.textScore) : 0),
    rerank_score: Number(entry.rerank.toFixed(6))
  }));
  return {
    items,
    operacion: 'híbrida RRF (vector + $text) + re-ranking por metadata/diversidad',
    aviso: vector.aviso
  };
}

const etapasImagen = () => [
  { $lookup: { from: 'documentos', localField: 'doc_id', foreignField: '_id', as: 'documento', pipeline: [{ $project: { titulo: 1, slug: 1, idioma: 1, 'metadatos.categoria': 1, 'metadatos.region': 1 } }] } },
  { $unwind: '$documento' },
  { $project: { ruta_archivo: 1, descripcion: 1, etiquetas: 1, score: 1, documento: 1 } }
];

/** Búsqueda vectorial sobre `imagenes` (CLIP, 512 dim). Mismo esquema Atlas/respaldo que los chunks. */
export async function buscarImagenes(queryVector, k) {
  const col = getDb().collection('imagenes');
  try {
    const items = await col.aggregate([
      { $vectorSearch: { index: 'vidx_imagenes', path: 'embedding', queryVector, numCandidates: numCandidates(k), limit: k } },
      { $addFields: { score: { $meta: 'vectorSearchScore' } } },
      ...etapasImagen()
    ]).toArray();
    return { items, operacion: '$vectorSearch (vidx_imagenes) + $addFields + $lookup + $project' };
  } catch (err) {
    if (!vectorSearchNoDisponible(err)) throw err;
    const todas = await col.find({ embedding: { $exists: true } }, { projection: { embedding: 1 } }).toArray();
    if (!todas.length) {
      return { items: [], operacion: 'coseno local en Node', aviso: 'Las imágenes no tienen embedding: ejecuta `npm run embed:images`.' };
    }
    const top = todas.map((c) => ({ _id: c._id, score: scoreAtlas(cosine(queryVector, c.embedding)) })).sort((a, b) => b.score - a.score).slice(0, k);
    const scores = new Map(top.map((t) => [String(t._id), t.score]));
    const items = (await col.aggregate([{ $match: { _id: { $in: top.map((t) => t._id) } } }, ...etapasImagen()]).toArray())
      .map((c) => ({ ...c, score: scores.get(String(c._id)) }))
      .sort((a, b) => b.score - a.score);
    return { items, operacion: 'coseno local en Node + $lookup + $project', aviso: `Sin $vectorSearch (¿no es Atlas o falta vidx_imagenes?). Se usó el respaldo local. Motivo: ${err.message}` };
  }
}
