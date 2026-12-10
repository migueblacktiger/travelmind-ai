import { connectDb, getDb, getMongoInfo } from '../src/db.js';
import { vectorIndexes } from '../src/schema.js';

// Crea vidx_chunks y vidx_imagenes en Atlas por código (equivale a Atlas UI > Search > Create Search Index > JSON).
// Solo funciona en Atlas (o en una imagen mongodb-atlas-local). Con Mongo comunitario avisa y termina.
try {
  await connectDb();
  const db = getDb();
  console.log(`Conectado: ${getMongoInfo().modo}`);
  let fallos = 0;
  for (const [coleccion, { name, definition }] of Object.entries(vectorIndexes)) {
    const col = db.collection(coleccion);
    try {
      const existentes = await col.listSearchIndexes().toArray();
      const actual = existentes.find((i) => i.name === name);
      if (actual) {
        await col.updateSearchIndex(name, definition);
        console.log(`${coleccion}: índice '${name}' ya existía (estado: ${actual.status}); definición actualizada.`);
      } else {
        await col.createSearchIndex({ name, type: 'vectorSearch', definition });
        console.log(`${coleccion}: índice '${name}' creado. Atlas lo construye en segundo plano (1-2 min): espera a que esté READY.`);
      }
    } catch (err) {
      fallos += 1;
      console.error(`${coleccion}: no se pudo crear '${name}': ${err.message}`);
    }
  }
  if (fallos) {
    console.error('\nSi no usas Atlas, $vectorSearch no existe: /search y /search/imagen usarán el coseno local de respaldo.');
    console.error('En Atlas, también puedes pegar cada definición de src/schema.js (vectorIndexes) en la UI.');
  }
  process.exit(fallos ? 1 : 0);
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
