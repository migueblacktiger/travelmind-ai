import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ObjectId, Int32 } from 'mongodb';
import { connectDb, getDb } from '../src/db.js';
import { ensureCollections } from './ensure-collections.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, '..');
const datasetDir = path.join(backendDir, 'data', 'dataset');
const BATCH_SIZE = 100;

function assert(condition, message) { if (!condition) throw new Error(message); }
function readObjectId(value, field) {
  assert(typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value), `${field}: ObjectId inválido (${value})`);
  return new ObjectId(value);
}
function asDate(value, field) {
  const d = new Date(value);
  assert(!Number.isNaN(d.getTime()), `${field}: fecha inválida (${value})`);
  return d;
}
function countWords(text) { return (text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length; }
async function loadJson(name) {
  const raw = await fs.readFile(path.join(datasetDir, name), 'utf8');
  return JSON.parse(raw);
}
function validateDataset(documentos, imagenes) {
  assert(Array.isArray(documentos) && documentos.length >= 100, 'El dataset debe tener al menos 100 documentos.');
  assert(Array.isArray(imagenes) && imagenes.length >= 50, 'El dataset debe tener al menos 50 imágenes.');
  const keys = new Set();
  const slugs = new Set(documentos.map(d => d.slug));
  assert(slugs.size === documentos.length, 'Los slugs deben ser únicos para relacionar imágenes sin ambigüedad.');
  for (const d of documentos) {
    assert(d.slug && d.titulo && ['es', 'en'].includes(d.idioma), `Documento incompleto: ${d.slug}`);
    assert(!keys.has(`${d.slug}:${d.idioma}`), `Clave duplicada: ${d.slug}:${d.idioma}`);
    keys.add(`${d.slug}:${d.idioma}`);
    const n = countWords(d.contenido_texto || '');
    assert(n >= 300 && n <= 800, `${d.slug}: ${n} palabras; se esperan 300–800.`);
    assert(d.licencia && d.fuente && d.url_fuente, `${d.slug}: falta fuente/licencia/URL.`);
    assert(['Naturaleza', 'Cultura', 'Aventura', 'Playa', 'Ciudad', 'Gastronomía'].includes(d.metadatos?.categoria), `${d.slug}: categoría fuera del schema.`);
  }
  assert(documentos.filter(d => d.idioma === 'en').length >= 20, 'Se requieren al menos 20 documentos en inglés.');
  for (const image of imagenes) {
    assert(slugs.has(image.doc_slug), `La imagen ${image._id} apunta a un documento inexistente: ${image.doc_slug}`);
    assert(image.ruta_archivo && image.descripcion && image.etiquetas?.length, `Imagen incompleta: ${image._id}`);
    const full = path.resolve(backendDir, 'data', image.ruta_archivo);
    assert(full.startsWith(path.join(backendDir, 'data', 'images') + path.sep), `Ruta de imagen fuera de data/images: ${image.ruta_archivo}`);
  }
}

async function bulkUpsert(collection, docs, keyFields) {
  let inserted = 0;
  let updated = 0;
  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const batch = docs.slice(i, i + BATCH_SIZE);
    const filters = batch.map(doc => Object.fromEntries(keyFields.map(k => [k, doc[k]])));
    const existing = await collection.find({ $or: filters }, { projection: Object.fromEntries(keyFields.map(k => [k, 1])) }).toArray();
    const keyOf = doc => keyFields.map(k => String(doc[k])).join('|');
    const existingKeys = new Set(existing.map(keyOf));
    const fresh = batch.filter(doc => !existingKeys.has(keyOf(doc)));
    const changed = batch.filter(doc => existingKeys.has(keyOf(doc)));
    if (fresh.length) {
      // InsertMany por lotes para altas; las claves naturales/indexadas impiden duplicados.
      await collection.insertMany(fresh, { ordered: false });
      inserted += fresh.length;
    }
    if (changed.length) {
      // updateOne + $set (no replaceOne): conserva los campos derivados que el JSON no trae,
      // como imagenes.embedding / imagenes.modelo. Un replaceOne los borraba en cada arranque.
      const ops = changed.map(doc => {
        const { _id, ...fields } = doc;
        return { updateOne: {
          filter: Object.fromEntries(keyFields.map(k => [k, doc[k]])),
          update: { $set: fields }, upsert: true
        } };
      });
      const result = await collection.bulkWrite(ops, { ordered: false });
      updated += result.modifiedCount + result.upsertedCount;
    }
  }
  return { inserted, updated };
}

// Usuarios de demostración (sin autenticación): el cliente se identifica con el encabezado X-User-Email.
export const USUARIOS_DEMO = [
  { nombre: 'Ana Rojas', correo: 'ana@travelmind.test', idioma: 'es' },
  { nombre: 'Carlos Pérez', correo: 'carlos@travelmind.test', idioma: 'es' },
  { nombre: 'Emma Clark', correo: 'emma@travelmind.test', idioma: 'en' }
];

async function seedUsuariosDemo(db) {
  let creados = 0;
  for (const u of USUARIOS_DEMO) {
    // $setOnInsert: no pisa el historial de un usuario que ya existe.
    const r = await db.collection('usuarios').updateOne({ correo: u.correo }, { $setOnInsert: { ...u, historial_consultas: [] } }, { upsert: true });
    creados += r.upsertedCount;
  }
  return creados;
}

async function removeLegacyDocuments(db) {
  const legacy = await db.collection('documentos').find({ slug: { $exists: false } }, { projection: { _id: 1, imagenes: 1 } }).toArray();
  if (legacy.length) {
    const legacyIds = legacy.map(d => d._id);
    const legacyImageIds = legacy.flatMap(d => d.imagenes || []);
    await db.collection('chunks').deleteMany({ doc_id: { $in: legacyIds } });
    if (legacyImageIds.length) await db.collection('imagenes').deleteMany({ _id: { $in: legacyImageIds } });
    await db.collection('documentos').deleteMany({ _id: { $in: legacyIds } });
  }
  return legacy.length;
}

export async function ingestDataset() {
  const [rawDocs, rawImages] = await Promise.all([loadJson('documentos.json'), loadJson('imagenes.json')]);
  validateDataset(rawDocs, rawImages);
  await Promise.all(rawImages.map(image => fs.access(path.resolve(backendDir, 'data', image.ruta_archivo))));
  const db = getDb();
  const legacyEliminados = await removeLegacyDocuments(db);
  await ensureCollections(db);

  const docs = rawDocs.map(d => ({
    _id: readObjectId(d._id, `${d.slug}._id`), slug: d.slug, titulo: d.titulo,
    idioma: d.idioma, fecha: asDate(d.fecha, `${d.slug}.fecha`), fuente: d.fuente,
    url_fuente: d.url_fuente, licencia: d.licencia, contenido_texto: d.contenido_texto,
    imagenes: (d.imagenes || []).map(id => readObjectId(id, `${d.slug}.imagenes`)),
    metadatos: { ...d.metadatos, id_catalogo: new Int32(d.metadatos.id_catalogo) }
  }));
  const bySlug = new Map(docs.map(d => [d.slug, d._id]));
  const images = rawImages.map(i => ({
    _id: readObjectId(i._id, 'imagen._id'), doc_id: bySlug.get(i.doc_slug),
    ruta_archivo: i.ruta_archivo, url_original: i.url_original ?? null, url_referencia: i.url_referencia,
    descripcion: i.descripcion, etiquetas: i.etiquetas,
    fuente: i.fuente, licencia: i.licencia
  }));
  assert(images.every(i => i.doc_id instanceof ObjectId), 'Hay imágenes sin documento asociado.');

  const docsWritten = await bulkUpsert(db.collection('documentos'), docs, ['slug', 'idioma']);
  const imagesWritten = await bulkUpsert(db.collection('imagenes'), images, ['_id']);
  // La carga es repetible: no borra chunks/experimentos/evaluaciones ni reemplaza embeddings existentes.
  const usuariosCreados = await seedUsuariosDemo(db);
  const counts = {
    documentos: await db.collection('documentos').countDocuments(),
    imagenes: await db.collection('imagenes').countDocuments(),
    chunks: await db.collection('chunks').countDocuments(),
    usuarios: await db.collection('usuarios').countDocuments()
  };
  return { ok: true, documentos_dataset: docs.length, imagenes_dataset: images.length, documentos_carga: docsWritten, imagenes_carga: imagesWritten, legacy_eliminados: legacyEliminados, usuarios_demo_creados: usuariosCreados, totales: counts };
}

const isMain = process.argv[1]?.replaceAll('\\', '/').endsWith('/scripts/ingest.js');
if (isMain) {
  try { await connectDb(); const result = await ingestDataset(); console.log(JSON.stringify(result, null, 2)); process.exit(0); }
  catch (error) { console.error('Error de ingesta:', error.message); process.exit(1); }
}
