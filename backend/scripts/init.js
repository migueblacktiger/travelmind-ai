import { validators, indexes } from '../src/schema.js';
import { connectDb, getDb } from '../src/db.js';
import { buildSeed } from '../src/seed-data.js';

const COLLECTION_NAMES = Object.keys(validators);

export async function ensureCollections(db) {
  const existentes = new Set((await db.listCollections().toArray()).map((item) => item.name));

  for (const name of COLLECTION_NAMES) {
    const validator = {
      validator: validators[name],
      validationLevel: 'strict',
      validationAction: 'error'
    };

    if (!existentes.has(name)) {
      await db.createCollection(name, validator);
    } else {
      await db.command({
        collMod: name,
        validator: validators[name],
        validationLevel: 'strict',
        validationAction: 'error'
      });
    }

    for (const index of indexes[name] || []) {
      await db.collection(name).createIndex(index.keys, index.options);
    }
  }
}

export async function seedDatabase(db, { reset = false } = {}) {
  if (reset) {
    for (const name of COLLECTION_NAMES) {
      await db.collection(name).deleteMany({});
    }
  }

  const pendientes = await db.collection('documentos').countDocuments();
  if (pendientes > 0 && !reset) {
    return { seeded: false, documentos: pendientes };
  }

  const seed = buildSeed();
  await db.collection('documentos').insertMany(seed.documentos);
  await db.collection('imagenes').insertMany(seed.imagenes);
  await db.collection('chunks').insertMany(seed.chunks);
  await db.collection('usuarios').insertMany(seed.usuarios);
  await db.collection('consultas').insertMany(seed.consultas);

  return {
    seeded: true,
    documentos: seed.documentos.length,
    imagenes: seed.imagenes.length,
    chunks: seed.chunks.length,
    usuarios: seed.usuarios.length,
    consultas: seed.consultas.length
  };
}

export async function initDatabase({ reset = false, seedIfEmpty = true } = {}) {
  const db = getDb();
  await ensureCollections(db);
  if (reset || seedIfEmpty) {
    return seedDatabase(db, { reset });
  }
  return { seeded: false };
}

const isMain = process.argv[1]?.replaceAll('\\', '/').endsWith('scripts/init.js');
if (isMain) {
  const reset = process.argv.includes('--reset');
  await connectDb();
  const result = await initDatabase({ reset, seedIfEmpty: true });
  console.log('Inicialización completada:', result);
  process.exit(0);
}
