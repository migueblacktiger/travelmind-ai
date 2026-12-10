import { Int32 } from 'mongodb';
import { connectDb, getDb } from '../src/db.js';
import { embedText, TEXT_MODEL } from '../src/embeddings/text.js';
import { toDoubles } from '../src/embeddings/vectors.js';
import { getTokenCounter } from '../src/chunking/tokenizer.js';
import { chunkText, ESTRATEGIAS, DEFAULTS } from '../src/chunking/index.js';
import { chunkSemantic } from '../src/chunking/semantic.js';
import { splitSentences } from '../src/chunking/sentences.js';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, def) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : def; };

const estrategiaArg = opt('estrategia');
const reset = flag('reset-estrategia');
const dedupe = flag('dedupe');
const probar = flag('probar-umbrales');
const limite = Number(opt('limite', 0)) || 0;
const options = {};
if (opt('umbral')) options.umbral = Number(opt('umbral'));
if (opt('ventana')) options.ventana = Number(opt('ventana'));

if (!probar && !(estrategiaArg === 'all' || ESTRATEGIAS.includes(estrategiaArg))) {
  console.error('Uso: node scripts/build-chunks.js --estrategia <fixed-size|sentence-aware|semantic|all> [--reset-estrategia] [--umbral 0.80] [--ventana 2] [--dedupe] [--limite N]\n' +
    '     node scripts/build-chunks.js --probar-umbrales [--ventana 2] [--dedupe] [--limite N]   (no escribe en MongoDB)');
  process.exit(1);
}

const embedCache = new Map();
async function embedCached(texts) {
  const missing = [...new Set(texts.filter((t) => !embedCache.has(t)))];
  for (let i = 0; i < missing.length; i += 256) {
    const slice = missing.slice(i, i + 256);
    const vecs = await embedText(slice);
    slice.forEach((t, j) => embedCache.set(t, vecs[j]));
    if (missing.length > 256) console.log(`    embeddings ${Math.min(i + 256, missing.length)}/${missing.length}`);
  }
  return texts.map((t) => embedCache.get(t));
}

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

async function probarUmbrales(docs, countTokens) {
  const ventana = options.ventana ?? DEFAULTS.semantic.ventana;
  console.log(`Sondeo de umbrales (ventana=${ventana}, mín. ${DEFAULTS.semantic.min_oraciones} oraciones, máx. ${DEFAULTS.semantic.max_tokens} tokens). No se escribe nada.`);
  const prepared = [];
  for (const d of docs) {
    let s = splitSentences(d.contenido_texto);
    if (dedupe) s = [...new Set(s)];
    prepared.push({ s, e: await embedCached(s) });
  }
  const rows = [];
  for (const umbral of [0.75, 0.8, 0.85]) {
    const all = prepared.flatMap((p) => chunkSemantic(p.s, p.e, { countTokens, threshold: umbral, window: ventana, minSentences: DEFAULTS.semantic.min_oraciones, maxTokens: DEFAULTS.semantic.max_tokens }));
    rows.push({
      umbral, chunks: all.length, chunks_por_doc: +(all.length / docs.length).toFixed(1),
      oraciones_por_chunk: +avg(all.map((c) => c.n_oraciones)).toFixed(2),
      tokens_medios: Math.round(avg(all.map((c) => c.n_tokens))),
      en_minimo_2_oraciones: `${Math.round((100 * all.filter((c) => c.n_oraciones <= DEFAULTS.semantic.min_oraciones).length) / all.length)}%`
    });
  }
  console.table(rows);
  console.log('Si casi todos los chunks quedan en el mínimo de 2 oraciones, el umbral corta en todas partes: baja el umbral o usa --ventana 2.');
}

async function construir(estrategia, docs, countTokens, chunksCol) {
  console.log(`\n== ${estrategia} ==`);
  const existentes = await chunksCol.countDocuments({ estrategia_chunking: estrategia });
  if (existentes && !reset) {
    throw new Error(`Ya hay ${existentes} chunks de '${estrategia}'. Usa --reset-estrategia para regenerarlos (solo esa estrategia).`);
  }
  const pendientes = [];
  let params;
  for (const d of docs) {
    const r = await chunkText(estrategia, d.contenido_texto, { countTokens, embed: embedCached, dedupe, options });
    params = r.params;
    r.chunks.forEach((c, i) => pendientes.push({ doc: d, i, c }));
  }
  console.log(`  ${pendientes.length} chunks; calculando embeddings...`);
  const vectors = await embedCached(pendientes.map((p) => p.c.chunk_texto));
  const ahora = new Date();
  const registros = pendientes.map((p, k) => ({
    doc_id: p.doc._id,
    chunk_index: new Int32(p.i),
    estrategia_chunking: estrategia,
    chunk_texto: p.c.chunk_texto,
    embedding: toDoubles(vectors[k]),
    modelo: TEXT_MODEL,
    idioma: p.doc.idioma,
    categoria: p.doc.metadatos?.categoria,
    fecha: p.doc.fecha,
    fecha_ingesta: ahora,
    n_tokens: new Int32(p.c.n_tokens),
    n_caracteres: new Int32(p.c.chunk_texto.length),
    ...(p.c.n_oraciones ? { n_oraciones: new Int32(p.c.n_oraciones) } : {}),
    params
  }));
  // Todo se calculó antes de tocar la base: si algo falló arriba, no se pierde lo existente.
  if (reset) {
    const del = await chunksCol.deleteMany({ estrategia_chunking: estrategia });
    console.log(`  borrados ${del.deletedCount} chunks previos de '${estrategia}' (las otras estrategias no se tocan)`);
  }
  for (let i = 0; i < registros.length; i += 200) await chunksCol.insertMany(registros.slice(i, i + 200), { ordered: false });
  const dup = new Map();
  for (const p of pendientes) { const k = `${p.doc._id}|${p.c.chunk_texto}`; dup.set(k, (dup.get(k) || 0) + 1); }
  const repetidos = [...dup.values()].filter((n) => n > 1).length;
  console.log(`  insertados ${registros.length}. Chunks con texto idéntico dentro del mismo documento: ${repetidos}${repetidos && !dedupe ? ' (considera --dedupe o limpiar el dataset)' : ''}`);
}

try {
  await connectDb();
  const db = getDb();
  const countTokens = await getTokenCounter();
  let docs = await db.collection('documentos').find({}, { projection: { idioma: 1, fecha: 1, contenido_texto: 1, 'metadatos.categoria': 1 } }).sort({ slug: 1 }).toArray();
  if (limite) docs = docs.slice(0, limite);
  console.log(`Documentos: ${docs.length}${dedupe ? ' | dedupe de oraciones activado' : ''}`);

  if (probar) await probarUmbrales(docs, countTokens);
  else {
    const lista = estrategiaArg === 'all' ? ESTRATEGIAS : [estrategiaArg];
    for (const e of lista) await construir(e, docs, countTokens, db.collection('chunks'));
    console.log('\nResumen en MongoDB:');
    const resumen = await db.collection('chunks').aggregate([
      { $group: { _id: '$estrategia_chunking', n: { $sum: 1 }, long_media: { $avg: '$n_caracteres' }, tokens_medios: { $avg: '$n_tokens' } } },
      { $sort: { _id: 1 } }
    ]).toArray();
    console.table(resumen.map((r) => ({ estrategia: r._id, n: r.n, long_media: Math.round(r.long_media), tokens_medios: Math.round(r.tokens_medios) })));
  }
  process.exit(0);
} catch (err) {
  console.error('Error construyendo chunks:', err.message);
  process.exit(1);
}
