// Valida la calidad del texto del dataset: sin oraciones repetidas dentro de un documento, sin plantillas
// compartidas entre documentos y con 300–800 palabras. Uso:
//   node scripts/validate-dataset.js [--solo-reescritos] [--detalle] [--auditoria]
// --solo-reescritos: valida únicamente los slugs con archivo en data/dataset/contenidos/ (útil por lotes).
// --auditoria: reescribe docs/AUDITORIA_DATASET.json con estas métricas.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitSentences } from '../src/chunking/sentences.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const docs = JSON.parse(fs.readFileSync(path.join(raiz, 'data/dataset/documentos.json'), 'utf8'));
const reescritos = new Set(fs.readdirSync(path.join(raiz, 'data/dataset/contenidos')).filter((n) => n.endsWith('.md')).map((n) => n.slice(0, -3)));
const objetivo = args.has('--solo-reescritos') ? docs.filter((d) => reescritos.has(d.slug)) : docs;

const MAX_DOCS_POR_PLANTILLA = 2; // una oración-esqueleto o un fragmento de 7 palabras no puede estar en más de 2 documentos
const K = 7;
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function esqueleto(d, oracion) { // la oración sin el nombre del destino ni su región
  let s = norm(oracion);
  for (const nombre of [d.titulo, ...d.metadatos.region.split(/ · | y /)]) { const n = norm(nombre); if (n.length > 2) s = s.replace(new RegExp(esc(n), 'g'), '<x>'); }
  return s;
}
const info = docs.map((d) => {
  const oraciones = splitSentences(d.contenido_texto);
  const palabras = d.contenido_texto.trim().split(/\s+/).filter(Boolean).length;
  const w = norm(d.contenido_texto.replace(new RegExp(esc(d.titulo), 'gi'), ' ')).split(' ');
  const shingles = new Set(); for (let i = 0; i + K <= w.length; i += 1) shingles.add(w.slice(i, i + K).join(' '));
  return { d, oraciones, palabras, shingles, esq: new Set(oraciones.filter((o) => o.split(/\s+/).length >= 6).map((o) => esqueleto(d, o))) };
});
const frec = (campo) => { const m = new Map(); for (const i of info) for (const x of i[campo]) m.set(x, (m.get(x) ?? 0) + 1); return m; };
const frecEsq = frec('esq'); const frecShingle = frec('shingles');

const fallos = []; let repetidasTotal = 0; let oracionesTotal = 0;
for (const i of info) {
  const vistas = new Set(); let rep = 0;
  for (const o of i.oraciones) { const n = norm(o); if (vistas.has(n)) rep += 1; vistas.add(n); }
  repetidasTotal += rep; oracionesTotal += i.oraciones.length;
  const plantillas = [...i.esq].filter((e) => frecEsq.get(e) > MAX_DOCS_POR_PLANTILLA).length;
  const compartidos = [...i.shingles].filter((s) => frecShingle.get(s) > MAX_DOCS_POR_PLANTILLA).length;
  const motivos = [];
  if (rep) motivos.push(`${rep} oración(es) repetida(s) dentro del documento`);
  if (plantillas) motivos.push(`${plantillas} oración(es) plantilla compartida(s) con >${MAX_DOCS_POR_PLANTILLA} documentos`);
  if (compartidos >= 3) motivos.push(`${compartidos} fragmentos de ${K} palabras compartidos con >${MAX_DOCS_POR_PLANTILLA} documentos`);
  if (i.palabras < 300 || i.palabras > 800) motivos.push(`${i.palabras} palabras (se esperan 300–800)`);
  if (motivos.length && objetivo.includes(i.d)) fallos.push({ slug: i.d.slug, motivos, rep, plantillas, compartidos, palabras: i.palabras });
}
const ok = objetivo.length - fallos.length;
console.log(`Validados ${objetivo.length} documentos (${reescritos.size} reescritos, ${docs.length - reescritos.size} pendientes): ${ok} correctos, ${fallos.length} con problemas.`);
if (args.has('--detalle')) for (const f of fallos) console.log(` ✗ ${f.slug}: ${f.motivos.join('; ')}`);
else for (const f of fallos.filter((x) => reescritos.has(x.slug))) console.log(` ✗ ${f.slug}: ${f.motivos.join('; ')}`);

if (args.has('--auditoria')) {
  const p = info.map((i) => i.palabras); const o = info.map((i) => i.oraciones.length);
  const media = (a) => Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10;
  fs.writeFileSync(path.join(raiz, '../docs/AUDITORIA_DATASET.json'), JSON.stringify({
    documentos: docs.length, idioma_en: docs.filter((d) => d.idioma === 'en').length, reescritos: reescritos.size,
    palabras_min: Math.min(...p), palabras_max: Math.max(...p), palabras_promedio: media(p),
    oraciones_promedio: media(o), oraciones_repetidas_dentro_del_mismo_documento: repetidasTotal,
    porcentaje_oraciones_repetidas: Math.round((1000 * repetidasTotal) / oracionesTotal) / 10,
    documentos_con_plantillas_compartidas: fallos.filter((f) => f.plantillas).length
  }, null, 2) + '\n');
  console.log('Auditoría escrita en docs/AUDITORIA_DATASET.json');
}
process.exitCode = fallos.length ? 1 : 0;
