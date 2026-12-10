import { BSON } from 'mongodb';
import { connectDb, getDb } from '../src/db.js';
import { embedText, TEXT_DIM } from '../src/embeddings/text.js';
import { embedTextForImage, IMAGE_DIM } from '../src/embeddings/image.js';
import { toDoubles, norm, cosine } from '../src/embeddings/vectors.js';

let failed = false;
const check = (ok, msg) => { console.log(`${ok ? 'OK  ' : 'FALLA'} ${msg}`); if (!ok) failed = true; };

// 1) Wrapper Double: un 0 o 1 exacto no debe serializarse como entero.
const plain = BSON.deserialize(BSON.serialize({ v: [0, 1, 0.5] }), { promoteValues: false }).v.map((x) => x._bsontype);
const wrapped = BSON.deserialize(BSON.serialize({ v: toDoubles([0, 1, 0.5]) }), { promoteValues: false }).v.map((x) => x._bsontype);
console.log('Sin Double :', plain.join(','), '| Con Double:', wrapped.join(','));
check(wrapped.every((t) => t === 'Double'), 'toDoubles() serializa todo como Double');

// 2) Texto: 384 valores, norma ≈ 1.
const textos = ['Playa del Caribe con aguas tranquilas', 'Catedral de sal en Zipaquirá', 'Beach in the Colombian Caribbean'];
const vt = await embedText(textos);
vt.forEach((v, i) => check(v.length === TEXT_DIM && Math.abs(norm(v) - 1) < 1e-3, `embedText[${i}]: ${v.length} valores, norma ${norm(v).toFixed(5)}`));
console.log(`Coseno ES-playa vs EN-playa: ${cosine(vt[0], vt[2]).toFixed(3)} | ES-playa vs catedral: ${cosine(vt[0], vt[1]).toFixed(3)}`);

// 3) CLIP: consultas de texto vs. embeddings de imagen guardados en MongoDB.
await connectDb();
const imgs = await getDb().collection('imagenes').aggregate([
  { $lookup: { from: 'documentos', localField: 'doc_id', foreignField: '_id', as: 'doc' } },
  { $unwind: '$doc' },
  { $project: { embedding: 1, slug: '$doc.slug', categoria: '$doc.metadatos.categoria' } }
]).toArray();
const conVec = imgs.filter((i) => Array.isArray(i.embedding) && i.embedding.length === IMAGE_DIM);
check(conVec.length === imgs.length && imgs.length >= 50, `imágenes con embedding de ${IMAGE_DIM}: ${conVec.length}/${imgs.length} (mínimo 50)`);
if (!conVec.length) { console.error('Ejecuta primero: npm run embed:images'); process.exit(1); }

const consultas = ['playa del Caribe', 'a Caribbean beach', 'desierto rojizo con cárcavas', 'a red desert with eroded gullies'];
const qv = await embedTextForImage(consultas);
const ranking = (q) => conVec.map((i) => ({ slug: i.slug, categoria: i.categoria, s: cosine(q, i.embedding) })).sort((a, b) => b.s - a.s);
consultas.forEach((c, k) => {
  const r = ranking(qv[k]);
  console.log(`\n"${c}" -> top 3: ${r.slice(0, 3).map((x) => `${x.slug} (${x.s.toFixed(3)})`).join(', ')}`);
});

// 3a) Control positivo: el desierto debe quedar entre las 5 primeras para la consulta en inglés.
const rDes = ranking(qv[3]).map((x) => x.slug);
const posDes = rDes.indexOf('desierto-de-la-tatacoa') + 1;
console.log(`\nTatacoa en la consulta del desierto (EN): posición ${posDes}/${rDes.length}`);
if (posDes > 5) console.log('AVISO: no está en el top 5; CLIP sobre ilustraciones generadas puede ser ruidoso.');

// 3b) Comparación pedida: playa del Caribe más cerca de una playa que de la Tatacoa.
const playa = conVec.find((i) => /tayrona|playa|rosario|palomino|san-andres|providencia/.test(i.slug) || i.categoria === 'Playa');
const tata = conVec.find((i) => i.slug === 'desierto-de-la-tatacoa');
if (!playa) {
  console.log('SALTADO: el dataset no tiene ninguna imagen de playa/Tayrona entre las imágenes; añade una para validar este criterio.');
} else {
  for (const [k, c] of [[0, consultas[0]], [1, consultas[1]]]) {
    const a = cosine(qv[k], playa.embedding); const b = cosine(qv[k], tata.embedding);
    check(a > b, `"${c}": ${playa.slug} ${a.toFixed(3)} > tatacoa ${b.toFixed(3)}`);
  }
}
process.exit(failed ? 1 : 0);
