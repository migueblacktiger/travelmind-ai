import { connectDb, getDb } from '../src/db.js';
import { ingestDataset } from './ingest.js';
import { ensureCollections } from './ensure-collections.js';

/** Copia `categoria` del documento padre a sus chunks (filter de vidx_chunks). Idempotente: solo toca los que no la tienen. */
export async function backfillCategoriaChunks(db) {
  const docs = await db.collection('documentos').find({}, { projection: { 'metadatos.categoria': 1 } }).toArray();
  let actualizados = 0;
  for (const d of docs) {
    const categoria = d.metadatos?.categoria;
    if (!categoria) continue;
    const r = await db.collection('chunks').updateMany({ doc_id: d._id, categoria: { $exists: false } }, { $set: { categoria } });
    actualizados += r.modifiedCount;
  }
  return actualizados;
}

// La inicialización es segura y repetible; no vacía colecciones ni borra embeddings o experimentos.
export async function initDatabase({ seedIfEmpty = true } = {}) {
  const db = getDb();
  let resultado;
  if (seedIfEmpty) resultado = await ingestDataset();
  else {
    await ensureCollections(db);
    resultado = { seeded: false };
  }
  return { ...resultado, chunks_categoria_rellenada: await backfillCategoriaChunks(db) };
}

const isMain = process.argv[1]?.replaceAll('\\', '/').endsWith('scripts/init.js');
if (isMain) {
  await connectDb();
  const result = await initDatabase({ seedIfEmpty: true });
  console.log('Inicialización/ingesta completada:', result);
  process.exit(0);
}
