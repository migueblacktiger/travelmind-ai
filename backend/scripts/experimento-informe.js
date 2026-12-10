// Calificación humana ciega e informe del experimento de chunking.
//   plantilla --nombre N --evaluador X     genera docs/resultados/N/calificar-X.csv (el evaluador no ve la estrategia)
//   importar  --nombre N --evaluador X --archivo ruta.csv   guarda las notas (1–5) en `experimentos`
//   informe   --nombre N                   regenera tabla.md y tabla.csv con las notas promediadas
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDb, getDb } from '../src/db.js';
import { hojaCiega, aCsv, leerCsv, aplicarCalificaciones, generarMarkdown, filasCsv, COLUMNAS_CSV, ESTRATEGIAS } from './lib/experimento.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [cmd, ...resto] = process.argv.slice(2);
const opt = (n, d) => { const i = resto.indexOf(`--${n}`); return i >= 0 ? resto[i + 1] : d; };
const nombre = opt('nombre');
const evaluador = opt('evaluador');
const uso = 'Uso: experimento-informe.js plantilla|importar|informe --nombre N [--evaluador X] [--archivo ruta.csv]';
if (!['plantilla', 'importar', 'informe'].includes(cmd) || !nombre) { console.error(uso); process.exit(1); }

try {
  await connectDb();
  const col = getDb().collection('experimentos');
  const cargar = async () => {
    const docs = await col.find({ nombre }).toArray();
    docs.sort((a, b) => ESTRATEGIAS.indexOf(a.estrategia_chunking) - ESTRATEGIAS.indexOf(b.estrategia_chunking));
    if (!docs.length) throw new Error(`No existe el experimento '${nombre}' en la colección experimentos.`);
    return docs;
  };
  const dir = path.join(raiz, 'docs/resultados', nombre);
  fs.mkdirSync(dir, { recursive: true });

  if (cmd === 'plantilla') {
    if (!evaluador) throw new Error('Falta --evaluador.');
    const archivo = path.join(dir, `calificar-${evaluador}.csv`);
    fs.writeFileSync(archivo, aCsv(hojaCiega(await cargar(), nombre), ['codigo', 'pregunta', 'respuesta', 'fuentes', 'relevancia', 'completitud', 'sin_alucinacion', 'coherencia']));
    console.log(`Hoja ciega: ${archivo}\nRellena las 4 columnas con enteros de 1 a 5 (5 = mejor; en sin_alucinacion 5 = no inventa nada). Cada integrante la completa por separado.`);
  } else {
    const docs = await cargar();
    if (cmd === 'importar') {
      if (!evaluador || !opt('archivo')) throw new Error('Faltan --evaluador y --archivo.');
      const { aplicadas, errores } = aplicarCalificaciones(docs, leerCsv(fs.readFileSync(opt('archivo'), 'utf8')), evaluador, nombre);
      if (errores.length) { console.error(`Errores (${errores.length}):\n - ${errores.slice(0, 15).join('\n - ')}`); }
      for (const d of docs) await col.updateOne({ _id: d._id }, { $set: { consultas: d.consultas, metricas: d.metricas } });
      console.log(`Notas de ${evaluador} aplicadas a ${aplicadas} respuestas.`);
      if (errores.length) process.exitCode = 1;
    }
    fs.writeFileSync(path.join(dir, 'tabla.md'), generarMarkdown(docs));
    fs.writeFileSync(path.join(dir, 'tabla.csv'), aCsv(filasCsv(docs), COLUMNAS_CSV));
    console.log(`Informe regenerado en docs/resultados/${nombre}/`);
  }
  process.exit(process.exitCode || 0);
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
