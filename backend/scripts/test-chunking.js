// Pruebas de la lógica de chunking. No necesitan red, MongoDB ni modelos (usan tokenizer/embeddings simulados).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitSentences } from '../src/chunking/sentences.js';
import { chunkFixed } from '../src/chunking/fixed.js';
import { chunkSentences } from '../src/chunking/sentence.js';
import { chunkSemantic } from '../src/chunking/semantic.js';
import { chunkText } from '../src/chunking/index.js';

let failed = 0;
const eq = (a, b, msg) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  console.log(`${ok ? 'OK  ' : 'FALLA'} ${msg}${ok ? '' : `\n      obtenido: ${JSON.stringify(a)}\n      esperado: ${JSON.stringify(b)}`}`);
  if (!ok) failed += 1;
};
const words = (t) => (String(t).match(/\S+/g) || []).length;
const wordCount = (t) => words(t); // tokenizer simulado: 1 token por palabra

// --- segmentación ---
eq(splitSentences('El Dr. Pérez llegó a las 3 p.m. de ayer. Luego descansó.'), ['El Dr. Pérez llegó a las 3 p.m. de ayer.', 'Luego descansó.'], 'abreviaturas (Dr., p.m.)');
eq(splitSentences('¿Qué tal? Sí... claro. ¡Genial! Mide 3.5 km y cuesta 2.000 pesos.'), ['¿Qué tal?', 'Sí... claro.', '¡Genial!', 'Mide 3.5 km y cuesta 2.000 pesos.'], 'signos ¿? ¡!, puntos suspensivos y decimales');
eq(splitSentences('J. R. Pérez visitó EE.UU. en 2020. Volvió.'), ['J. R. Pérez visitó EE.UU. en 2020.', 'Volvió.'], 'iniciales y siglas con puntos');
eq(splitSentences('Título sin punto\n\nPrimera frase. Segunda.'), ['Título sin punto', 'Primera frase.', 'Segunda.'], 'párrafos sin punto final');
eq(splitSentences('Dijo "vamos." Luego se fue.'), ['Dijo "vamos."', 'Luego se fue.'], 'comillas de cierre tras el punto');

// --- sentence-aware ---
const sents = (n, tok = 10) => Array.from({ length: n }, (_, i) => `s${i} ${'x '.repeat(tok - 1)}`.trim());
const ranges = (n, tok) => chunkSentences(sents(n, tok), { countTokens: wordCount }).map((c) => c.n_oraciones);
eq(ranges(5), [5], '5 oraciones -> 1 chunk');
eq(ranges(6), [5, 2], '6 oraciones -> [0-5) y [4-6): el último aporta una oración nueva');
eq(ranges(9), [5, 5], '9 oraciones -> la 2.ª ventana llega al final y no se genera un chunk solo-solape');
eq(ranges(12), [5, 5, 4], '12 oraciones -> paso de 4');
const big = chunkSentences(sents(6, 100), { countTokens: wordCount });
eq(big.every((c) => c.n_tokens <= 256), true, 'oraciones largas: ningún chunk supera 256 tokens');
const cover = new Set(chunkSentences(sents(12, 10), { countTokens: wordCount }).flatMap((c) => c.chunk_texto.split(' ').filter((w) => /^s\d+$/.test(w))));
eq(cover.size, 12, 'todas las oraciones quedan cubiertas');

// --- fixed-size ---
const txt1000 = Array.from({ length: 1000 }, (_, i) => `w${i}`).join(' ');
const fx = chunkFixed(txt1000, { countTokens: wordCount });
eq(fx.length, 5, '1000 tokens, ventana 256 y paso 224 -> 5 chunks');
eq(fx.every((c) => c.n_tokens <= 256), true, 'ningún chunk fixed-size supera 256 tokens');
const idx = (c) => c.chunk_texto.split(' ').map((w) => Number(w.slice(1)));
eq(fx.slice(1).every((c, i) => idx(fx[i]).filter((n) => idx(c).includes(n)).length >= 32), true, 'solape >= 32 tokens entre chunks consecutivos');
eq(idx(fx.at(-1)).at(-1), 999, 'el último chunk llega al final del texto');
eq(chunkFixed('hola mundo', { countTokens: wordCount }).length, 1, 'texto corto -> 1 chunk');
const acentos = chunkFixed('Catedral de Sal en Zipaquirá, Cundinamarca.', { countTokens: wordCount })[0].chunk_texto;
eq(acentos, 'Catedral de Sal en Zipaquirá, Cundinamarca.', 'el texto conserva mayúsculas, tildes y puntuación originales');

// --- semantic (embeddings simulados: tema A = [1,0], tema B = [0,1]) ---
const A = [1, 0]; const B = [0, 1];
const S12 = sents(12, 10);
const two = chunkSemantic(S12, [...Array(6).fill(A), ...Array(6).fill(B)], { countTokens: wordCount, threshold: 0.8, window: 1 });
eq(two.map((c) => c.n_oraciones), [6, 6], 'cambio de tema -> corta en la frontera');
const alt = Array.from({ length: 12 }, (_, i) => (i % 2 ? B : A));
eq(chunkSemantic(S12, alt, { countTokens: wordCount, threshold: 0.8, window: 1 }).map((c) => c.n_oraciones), [2, 2, 2, 2, 2, 2], 'temas alternos con ventana 1: corta en todas partes, pero respeta el mínimo de 2 oraciones');
eq(chunkSemantic(S12, alt, { countTokens: wordCount, threshold: 0.8, window: 2 }).map((c) => c.n_oraciones), [12], 'la ventana de 2 suaviza el ruido alterno y no corta');
const longS = sents(6, 100);
const capped = chunkSemantic(longS, Array(6).fill(A), { countTokens: wordCount, threshold: 0.8, window: 2 });
eq(capped.every((c) => c.n_tokens <= 256), true, 'misma temática pero oraciones largas: corte forzoso por máximo de tokens');
eq(chunkSemantic(sents(5, 10), [A, A, A, A, B], { countTokens: wordCount, threshold: 0.8, window: 1 }).map((c) => c.n_oraciones), [5], 'una cola de 1 oración se fusiona con el chunk anterior');

// --- despachador ---
const r = await chunkText('sentence-aware', 'Una. Dos. Tres.', { countTokens: wordCount, dedupe: true });
eq([r.chunks.length, r.params.max_oraciones, r.params.dedupe_oraciones], [1, 5, true], 'despachador: params registrados');
const d = await chunkText('sentence-aware', 'Hola mundo. Hola mundo. Adiós.', { countTokens: wordCount, dedupe: true });
eq(d.chunks[0].chunk_texto, 'Hola mundo. Adiós.', 'dedupe elimina oraciones idénticas repetidas');
try { await chunkText('otra', 'x', { countTokens: wordCount }); eq(1, 0, 'estrategia desconocida debe lanzar error'); } catch { eq(1, 1, 'estrategia desconocida lanza error'); }

// --- estimación sobre el dataset real (tokens aproximados: NO son los del tokenizer de MiniLM) ---
const here = path.dirname(fileURLToPath(import.meta.url));
const docs = JSON.parse(fs.readFileSync(path.join(here, '../data/dataset/documentos.json'), 'utf8'));
const proxy = (t) => (String(t).match(/\S+/g) || []).reduce((a, w) => a + Math.ceil(w.replace(/[^\p{L}\p{N}]/gu, '').length / 3.5) + (/[^\p{L}\p{N}]/u.test(w) ? 1 : 0), 0);
console.log('\nEstimación sobre el dataset (tokens aproximados; los reales los da build-chunks.js):');
for (const dedupe of [false, true]) {
  const row = {};
  for (const e of ['fixed-size', 'sentence-aware']) {
    const all = [];
    for (const dd of docs) all.push(...(await chunkText(e, dd.contenido_texto, { countTokens: proxy, dedupe })).chunks);
    row[e] = `${all.length} chunks, ${Math.round(all.reduce((a, c) => a + c.chunk_texto.length, 0) / all.length)} car. de media`;
  }
  console.log(` dedupe=${dedupe}:`, JSON.stringify(row));
}
console.log(failed ? `\n${failed} prueba(s) fallaron` : '\nTodas las pruebas pasaron');
process.exit(failed ? 1 : 0);
