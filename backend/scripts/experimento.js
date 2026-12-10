// Experimento de chunking (Fase 9): mismas 10 consultas sobre las 3 estrategias, con RAG real (Groq).
// Guarda un documento por estrategia en la colección `experimentos` y escribe la tabla en docs/resultados/<nombre>/.
// Uso: node scripts/experimento.js [--nombre exp-1] [--k 4] [--estrategia all|fixed-size|sentence-aware|semantic]
//        [--sin-umbral] [--pausa-ms 2500] [--sin-llm] [--reset]
//   --sin-umbral : ignora RAG_MIN_SCORE para que el LLM vea siempre el contexto (mide si inventa, no si el umbral lo frena).
//   --sin-llm    : solo recuperación (no exige GROQ_API_KEY); sirve para comparar los chunks recuperados.
//   --reset      : borra antes el experimento con el mismo nombre.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDb, getDb } from '../src/db.js';
import { config } from '../src/config.js';
import { responderRag } from '../src/rag.js';
import { TEXT_MODEL } from '../src/embeddings/text.js';
import { ESTRATEGIAS, ejecutarExperimento, generarMarkdown, filasCsv, aCsv, COLUMNAS_CSV } from './lib/experimento.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };

const nombre = opt('nombre', `exp-${new Date().toISOString().slice(0, 10)}`);
const k = Number(opt('k', 4));
const estArg = opt('estrategia', 'all');
const estrategias = estArg === 'all' ? ESTRATEGIAS : [estArg];
if (!estrategias.every((e) => ESTRATEGIAS.includes(e))) { console.error(`Estrategia inválida: ${estArg}`); process.exit(1); }
if (!flag('sin-llm') && !config.groqApiKey) { console.error('Falta GROQ_API_KEY en .env (o usa --sin-llm para comparar solo la recuperación).'); process.exit(1); }
if (flag('sin-umbral')) config.ragMinScore = 0;

try {
  await connectDb();
  const db = getDb();
  const consultas = JSON.parse(fs.readFileSync(path.join(raiz, 'data/experimento/consultas.json'), 'utf8'));
  if (flag('reset')) { const r = await db.collection('experimentos').deleteMany({ nombre }); console.log(`Borrados ${r.deletedCount} documentos del experimento '${nombre}'.`); }

  const responder = flag('sin-llm')
    ? async (a) => { const prev = config.groqApiKey; config.groqApiKey = ''; try { return await responderRag(a); } finally { config.groqApiKey = prev; } }
    : responderRag;
  const docs = await ejecutarExperimento({
    db, responder, consultas, nombre, estrategias, k, pausaMs: Number(opt('pausa-ms', 2500)),
    meta: { modelo_llm: flag('sin-llm') ? null : config.groqModel, modelo_embedding: TEXT_MODEL, umbral_rag: config.ragMinScore }
  });

  const dir = path.join(raiz, 'docs/resultados', nombre);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'tabla.md'), generarMarkdown(docs));
  fs.writeFileSync(path.join(dir, 'tabla.csv'), aCsv(filasCsv(docs), COLUMNAS_CSV));
  console.log(`\nListo. Tablas en docs/resultados/${nombre}/ (tabla.md y tabla.csv). Siguiente paso: calificación ciega (npm run experimento:informe -- plantilla --nombre ${nombre} --evaluador <nombre>).`);
  process.exit(0);
} catch (err) {
  console.error('Error en el experimento:', err.message);
  process.exit(1);
}
