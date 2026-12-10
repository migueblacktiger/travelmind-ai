import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDb, getDb } from '../src/db.js';
import { embedImages, IMAGE_MODEL, IMAGE_DIM } from '../src/embeddings/image.js';
import { toDoubles } from '../src/embeddings/vectors.js';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const force = process.argv.includes('--force');
const BATCH = 8;

try {
  await connectDb();
  const col = getDb().collection('imagenes');
  const pending = await col
    .find(force ? {} : { $or: [{ embedding: { $exists: false } }, { modelo: { $ne: IMAGE_MODEL } }] })
    .project({ ruta_archivo: 1 })
    .toArray();
  console.log(`Imágenes por procesar: ${pending.length}${force ? ' (--force)' : ''}`);

  for (let i = 0; i < pending.length; i += BATCH) {
    const batch = pending.slice(i, i + BATCH);
    const vectors = await embedImages(batch.map((d) => path.join(backendDir, 'data', d.ruta_archivo)), { batchSize: BATCH });
    await col.bulkWrite(batch.map((d, j) => ({
      updateOne: { filter: { _id: d._id }, update: { $set: { embedding: toDoubles(vectors[j]), modelo: IMAGE_MODEL } } }
    })));
    console.log(`  ${Math.min(i + BATCH, pending.length)}/${pending.length}`);
  }

  const total = await col.countDocuments();
  const ok = await col.countDocuments({ $expr: { $eq: [{ $size: { $ifNull: ['$embedding', []] } }, IMAGE_DIM] } });
  console.log(`Imágenes con embedding de ${IMAGE_DIM} valores: ${ok}/${total}`);
  process.exit(ok === total ? 0 : 1);
} catch (err) {
  console.error('Error generando embeddings de imágenes:', err.message);
  process.exit(1);
}
