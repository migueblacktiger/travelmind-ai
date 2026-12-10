// Aplica los textos reescritos de data/dataset/contenidos/<slug>.md sobre data/dataset/documentos.json.
// Formato de cada .md:   resumen: una frase (≤ 180 caracteres) para la tarjeta del catálogo
//                        ---
//                        párrafos de texto plano separados por una línea en blanco (sin títulos ni listas)
// Solo cambia contenido_texto, metadatos.resumen y los campos de auditoría; el resto del documento no se toca.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitSentences } from '../src/chunking/sentences.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/dataset');
const archivo = path.join(dir, 'documentos.json');
const docs = JSON.parse(fs.readFileSync(archivo, 'utf8'));
const porSlug = new Map(docs.map((d) => [d.slug, d]));
const contarPalabras = (t) => String(t).trim().split(/\s+/).filter(Boolean).length;

let aplicados = 0;
for (const f of fs.readdirSync(path.join(dir, 'contenidos')).filter((n) => n.endsWith('.md')).sort()) {
  const slug = f.replace(/\.md$/, '');
  const doc = porSlug.get(slug);
  if (!doc) { console.error(`✗ ${f}: no existe un documento con ese slug`); process.exitCode = 1; continue; }
  const [cab, ...resto] = fs.readFileSync(path.join(dir, 'contenidos', f), 'utf8').split(/^---\s*$/m);
  const resumen = /^resumen:\s*(.+)$/m.exec(cab)?.[1]?.trim();
  const texto = resto.join('---').trim().replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  if (!resumen || !texto) { console.error(`✗ ${f}: faltan "resumen:" o el texto tras "---"`); process.exitCode = 1; continue; }
  doc.contenido_texto = texto;
  doc.metadatos.resumen = resumen;
  doc.palabras = doc.n_palabras = contarPalabras(texto);
  doc.n_oraciones = splitSentences(texto).length;
  doc.revision_contenido = 'Reescritura editorial 2026-12: texto original basado en la guía de Colombia Visible y conocimiento general; sin horarios ni precios; verificar condiciones operativas antes del viaje.';
  aplicados += 1;
}
fs.writeFileSync(archivo, JSON.stringify(docs, null, 2) + '\n');
console.log(`Textos aplicados: ${aplicados} de ${docs.length} documentos.`);
