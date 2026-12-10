import { validators, indexes } from '../src/schema.js';

/**
 * Crea el índice; si ya existe con el mismo nombre pero otras opciones (p. ej. tras cambiar el
 * idioma del índice de texto) lo recrea. Códigos 85 IndexOptionsConflict y 86 IndexKeySpecsConflict.
 * Solo se recrean índices declarados en schema.js, nunca datos.
 */
async function ensureIndex(collection, index) {
  try {
    await collection.createIndex(index.keys, index.options);
  } catch (err) {
    if (err?.code !== 85 && err?.code !== 86) throw err;
    await collection.dropIndex(index.options.name);
    await collection.createIndex(index.keys, index.options);
  }
}

export async function ensureCollections(db) {
  const existing = new Set((await db.listCollections().toArray()).map(item => item.name));
  for (const [name, schema] of Object.entries(validators)) {
    const options = { validator: schema, validationLevel: 'strict', validationAction: 'error' };
    if (!existing.has(name)) await db.createCollection(name, options);
    else await db.command({ collMod: name, ...options });
    for (const index of indexes[name] || []) await ensureIndex(db.collection(name), index);
  }
}
