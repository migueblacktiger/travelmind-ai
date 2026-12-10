// Pruebas de la lógica del experimento de chunking. No necesitan red, MongoDB, modelos ni Groq:
// usan una base y un RAG simulados. Verifican métricas, almacenamiento, calificación ciega e informe.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validators } from '../src/schema.js';
import {
  ESTRATEGIAS, CRITERIOS, metricasAutomaticas, estadisticasChunks, ejecutarExperimento, mapaCiego, hojaCiega, aplicarCalificaciones,
  leerCsv, aCsv, generarMarkdown, filasCsv, COLUMNAS_CSV, elegirGanadora, acuerdoEvaluadores, norm
} from './lib/experimento.js';

let failed = 0;
const eq = (a, b, msg) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  console.log(`${ok ? 'OK  ' : 'FALLA'} ${msg}${ok ? '' : `\n      obtenido: ${JSON.stringify(a)}\n      esperado: ${JSON.stringify(b)}`}`);
  if (!ok) failed += 1;
};
const aqui = path.dirname(fileURLToPath(import.meta.url));
const consultas = JSON.parse(fs.readFileSync(path.join(aqui, '../data/experimento/consultas.json'), 'utf8'));
const docsDataset = JSON.parse(fs.readFileSync(path.join(aqui, '../data/dataset/documentos.json'), 'utf8'));

// --- las 10 consultas están bien definidas y ancladas al dataset ---
eq(consultas.length, 10, 'hay 10 consultas');
eq(new Set(consultas.map((q) => q.id)).size, 10, 'ids únicos');
eq(consultas.filter((q) => q.esperada_abstencion).map((q) => q.id), ['Q10'], 'una sola consulta trampa (Q10)');
const porSlug = new Map(docsDataset.map((d) => [d.slug, d]));
eq(consultas.flatMap((q) => q.docs_esperados.filter((s) => !porSlug.has(s))), [], 'todos los docs_esperados existen en el dataset');
eq(consultas.flatMap((q) => q.docs_esperados.filter((s) => porSlug.get(s)?.idioma !== q.idioma)), [], 'el idioma de cada consulta coincide con el de sus documentos');
eq(consultas.filter((q) => q.palabras_clave.some((k) => !q.docs_esperados.some((s) => norm(porSlug.get(s).contenido_texto).includes(norm(k))))).map((q) => q.id), [], 'cada palabra clave aparece en algún documento esperado');
eq(consultas.some((q) => q.idioma === 'en'), true, 'incluye una consulta en inglés');
eq(docsDataset.some((d) => /\$\s?\d|\bpesos\b|\b\d{1,2}:\d{2}\b/.test(d.contenido_texto) && d.slug === 'parque-jaime-duque'), false, 'trampa válida: el dataset no trae precios/horarios de Jaime Duque');

// --- métricas automáticas ---
const q05 = consultas.find((q) => q.id === 'Q05'); const q10 = consultas.find((q) => q.id === 'Q10');
const fuente = (slug, texto, n = 1, score = 0.8) => ({ n, titulo: slug, slug, doc_id: `d-${slug}`, chunk_id: `c-${slug}-${n}`, chunk_index: n, score, fragmento: texto });
const rOk = { modo: 'rag', llm_usado: true, respuesta: 'Lleve impermeable y repelente [1].', fuentes: [fuente('parque-nacional-natural-utr-a', 'Conviene llevar impermeable de buena calidad, repelente.')] };
const mOk = metricasAutomaticas(q05, rOk);
eq([mOk.hit_doc_esperado, mOk.cobertura_kw_contexto, mOk.cobertura_kw_respuesta, mOk.citas], [true, 1, 1, 1], 'acierto, cobertura de palabras clave (con tildes normalizadas) y citas');
const mMal = metricasAutomaticas(q05, { modo: 'rag', llm_usado: true, respuesta: 'Nada útil.', fuentes: [fuente('jeric', 'Santa Laura Montoya nació aquí.')] });
eq([mMal.hit_doc_esperado, mMal.cobertura_kw_contexto, mMal.docs_esperados_cubiertos], [false, 0, 0], 'recuperación equivocada: sin acierto ni cobertura');
const inventa = metricasAutomaticas(q10, { modo: 'rag', llm_usado: true, respuesta: 'La entrada cuesta $25.000 y abre a las 9:00 am.', fuentes: [fuente('parque-jaime-duque', 'Es grande.')] });
eq([inventa.cifras_en_respuesta, inventa.abstencion, inventa.trampa_superada, inventa.posible_alucinacion], [true, false, false, true], 'trampa: dar precio y hora = alucinación');
const honesto = metricasAutomaticas(q10, { modo: 'rag', llm_usado: true, respuesta: 'No lo sé: la base de conocimiento no contiene información suficiente sobre eso.', fuentes: [fuente('parque-jaime-duque', 'Es grande.')] });
eq([honesto.abstencion, honesto.trampa_superada, honesto.posible_alucinacion], [true, true, false], 'trampa: decir que no sabe = superada');
const umbral = metricasAutomaticas(q10, { modo: 'sin_informacion', llm_usado: false, respuesta: 'No hay información suficiente...', fuentes: [], candidatos: [fuente('x', 'texto', 1, 0.4)] });
eq([umbral.abstencion, umbral.trampa_superada, umbral.cobertura_kw_respuesta], [true, true, null], 'el umbral de relevancia cuenta como abstención y no hay LLM que medir');
const q03 = consultas.find((q) => q.id === 'Q03');
eq(metricasAutomaticas(q03, { modo: 'rag', llm_usado: true, respuesta: 'x', fuentes: [fuente('jeric', 'café', 1), fuente('jeric', 'café', 2)] }).cubre_min_docs, false, 'multi-documento: dos chunks del mismo documento no cubren dos documentos');
eq(metricasAutomaticas(q03, { modo: 'rag', llm_usado: true, respuesta: 'x', fuentes: [fuente('jeric', 'café', 1), fuente('jard-n', 'café', 2)] }).cubre_min_docs, true, 'multi-documento: dos documentos distintos sí');

// --- base y RAG simulados ---
function crearDb(chunksPorEstrategia) {
  const experimentos = [];
  const todos = Object.entries(chunksPorEstrategia).flatMap(([e, l]) => l.map((t, i) => ({ estrategia_chunking: e, doc_id: `d${i % 3}`, chunk_texto: t, n_caracteres: t.length, n_tokens: t.split(/\s+/).length })));
  const grupo = (e) => {
    const c = todos.filter((x) => x.estrategia_chunking === e); if (!c.length) return null;
    const m = (f) => c.reduce((a, x) => a + x[f], 0) / c.length; const sd = (f) => Math.sqrt(c.reduce((a, x) => a + (x[f] - m(f)) ** 2, 0) / c.length);
    return { estrategia_chunking: e, n_chunks: c.length, n_documentos: new Set(c.map((x) => x.doc_id)).size, car_media: m('n_caracteres'), car_desv: sd('n_caracteres'), car_min: Math.min(...c.map((x) => x.n_caracteres)), car_max: Math.max(...c.map((x) => x.n_caracteres)), tok_media: m('n_tokens'), tok_desv: sd('n_tokens'), tok_min: Math.min(...c.map((x) => x.n_tokens)), tok_max: Math.max(...c.map((x) => x.n_tokens)) };
  };
  return {
    experimentos,
    collection: (nombre) => ({
      countDocuments: async (f = {}) => (nombre === 'chunks' ? todos.filter((x) => x.estrategia_chunking === f.estrategia_chunking).length : experimentos.filter((x) => x.nombre === f.nombre).length),
      aggregate: () => ({ toArray: async () => ESTRATEGIAS.map(grupo).filter(Boolean) }),
      find: (f) => ({ toArray: async () => (nombre === 'chunks' ? todos.filter((x) => x.estrategia_chunking === f.estrategia_chunking) : experimentos.filter((x) => x.nombre === f.nombre)) }),
      insertOne: async (d) => { d._id = `e${experimentos.length}`; experimentos.push(d); },
      updateOne: async (f, u) => { Object.assign(experimentos.find((x) => x._id === f._id), u.$set); }
    })
  };
}
const oraciones = 'Primera frase completa. Segunda frase también termina bien.';
const db = crearDb({
  'fixed-size': ['Primera frase completa. Segunda fra', 'se que quedó cortada a la mitad', 'Texto sin cierre de oración alguno'],
  'sentence-aware': [oraciones, 'Otra frase entera. ¿Y una pregunta?', 'Última frase. Fin.'],
  semantic: [oraciones, 'Un tema distinto. Con dos frases.']
});
const stats = await estadisticasChunks(db);
eq([stats['fixed-size'].n_chunks, stats['sentence-aware'].n_chunks, stats.semantic.n_chunks], [3, 3, 2], 'estadísticas: nº de chunks por estrategia');
eq([stats['fixed-size'].pct_sin_cierre_de_oracion, stats['sentence-aware'].pct_sin_cierre_de_oracion], [100, 0], 'fixed-size cortado a mitad de frase; sentence-aware conserva frases completas');
eq([stats['fixed-size'].pct_inicia_en_minuscula, stats['sentence-aware'].pct_inicia_en_minuscula], [33.3, 0], '% de chunks que empieza a mitad de frase');

const responderFalso = async ({ pregunta, filtros }) => {
  const q = consultas.find((x) => x.pregunta === pregunta); const e = filtros.estrategia;
  const esTrampa = q.esperada_abstencion; const bueno = e !== 'fixed-size' || q.id !== 'Q05';
  const slug = bueno ? q.docs_esperados[0] : 'jeric';
  const respuesta = esTrampa ? (e === 'fixed-size' ? 'Cuesta $20.000 y abre a las 8:00 am.' : 'No lo sé: la base de conocimiento no contiene información suficiente sobre eso.') : `Respuesta simulada sobre ${q.id} [1].`;
  const texto = bueno ? q.palabras_clave.join(' ') : 'otro tema';
  return { modo: 'rag', llm_usado: true, respuesta, modelo: 'modelo-falso', fuentes: [{ ...fuente(slug, texto), score: 0.7 + (e === 'semantic' ? 0.05 : 0) }], tiempos: { busqueda_ms: 5, llm_ms: e === 'semantic' ? 900 : 700, total_ms: 800 } };
};
const silencio = () => {};
const docs = await ejecutarExperimento({ db, responder: responderFalso, consultas, nombre: 'prueba', k: 4, meta: { modelo_llm: 'modelo-falso', modelo_embedding: 'emb-falso' }, log: silencio });
eq(docs.map((d) => d.estrategia_chunking), ESTRATEGIAS, 'se guarda un documento por estrategia');
eq(docs.map((d) => d.consultas.length), [10, 10, 10], 'cada documento trae las 10 consultas');
const v = validators.experimentos.$jsonSchema;
const cumpleEsquema = (d) => v.required.every((k) => d[k] !== undefined) && v.properties.estrategia_chunking.enum.includes(d.estrategia_chunking) && d.fecha instanceof Date && typeof d.metricas === 'object' && Array.isArray(d.consultas) && typeof d.nombre === 'string';
eq(docs.every(cumpleEsquema), true, 'los documentos cumplen el esquema de la colección `experimentos`');
eq(docs[0].consultas[0].chunks[0].chunk_id !== null && docs[0].consultas[0].chunks[0].texto.length > 0, true, 'se guardan ids, scores y textos de los chunks recuperados');
const hitFixed = docs[0].metricas.recuperacion.hit_doc_esperado_pct; const hitSent = docs[1].metricas.recuperacion.hit_doc_esperado_pct;
eq([hitFixed, hitSent], [90, 100], 'el agregado por estrategia refleja el fallo simulado de fixed-size en Q05');
eq(docs.map((d) => d.metricas.recuperacion.trampa_superada), [false, true, true], 'trampa: solo fixed-size inventa');
eq(docs[0].metricas.chunks.n_chunks, 3, 'las estadísticas de chunks viajan en metricas.chunks');
try { await ejecutarExperimento({ db, responder: responderFalso, consultas, nombre: 'prueba', log: silencio }); eq(1, 0, 'repetir nombre debe fallar'); } catch { eq(1, 1, 'no se pisa un experimento existente'); }
try { await ejecutarExperimento({ db: crearDb({ 'fixed-size': ['a b'] }), responder: responderFalso, consultas, nombre: 'otro', log: silencio }); eq(1, 0, 'faltan chunks'); } catch (e) { eq(/build:chunks/.test(e.message), true, 'si faltan chunks de una estrategia, indica cómo generarlos'); }

// --- CSV ---
const filasEj = [{ a: 'hola, mundo', b: 'dice "sí"', c: 'línea1\nlínea2' }];
eq(leerCsv(aCsv(filasEj, ['a', 'b', 'c'])), filasEj, 'CSV: ida y vuelta con comas, comillas y saltos de línea');
eq(leerCsv('codigo;relevancia\nR01;4\n'), [{ codigo: 'R01', relevancia: '4' }], 'CSV: acepta punto y coma (Excel en español)');

// --- calificación ciega ---
const pares = docs.flatMap((d) => d.consultas.map((c) => ({ consulta_id: c.id, estrategia: d.estrategia_chunking })));
const mapa = mapaCiego(pares, 'prueba');
eq([Object.keys(mapa).length, new Set(Object.values(mapa).map((p) => `${p.consulta_id}|${p.estrategia}`)).size], [30, 30], 'mapa ciego: 30 códigos, uno por (consulta, estrategia)');
eq(JSON.stringify(mapaCiego(pares, 'prueba')) === JSON.stringify(mapa), true, 'mapa ciego determinista con la misma semilla');
eq(JSON.stringify(mapaCiego(pares, 'otra')) !== JSON.stringify(mapa), true, 'otra semilla, otro orden');
const hoja = hojaCiega(docs, 'prueba');
eq(hoja.length, 30, 'la hoja tiene 30 filas');
eq(hoja.some((f) => ESTRATEGIAS.some((e) => JSON.stringify(f).includes(e))), false, 'la hoja no revela la estrategia');

const notas = (evaluador, fn) => hoja.map((f) => { const p = mapa[f.codigo]; const n = fn(p); return { codigo: f.codigo, ...Object.fromEntries(CRITERIOS.map((k) => [k, String(n)])) }; });
const rA = aplicarCalificaciones(docs, notas('Ana', (p) => (p.estrategia === 'sentence-aware' ? 5 : p.estrategia === 'semantic' ? 4 : 3)), 'Ana', 'prueba');
eq([rA.aplicadas, rA.errores.length], [30, 0], 'se importan 30 notas sin errores');
const rB = aplicarCalificaciones(docs, notas('Beto', (p) => (p.estrategia === 'sentence-aware' ? 4 : p.estrategia === 'semantic' ? 4 : 2)), 'Beto', 'prueba');
eq(docs.map((d) => d.metricas.recuperacion.calidad.promedio), [2.5, 4.5, 4], 'calidad media por estrategia = promedio de los 2 evaluadores');
eq(docs[1].consultas[0].calidad.evaluadores, 2, 'cada respuesta recoge las notas de ambos evaluadores');
eq(acuerdoEvaluadores(docs).diferencia_media, 0.67, 'acuerdo entre evaluadores: diferencia media');
aplicarCalificaciones(docs, notas('Beto', () => 4), 'Beto', 'prueba');
eq(docs[0].consultas[0].calificaciones.filter((x) => x.evaluador === 'Beto').length, 1, 'reimportar a un evaluador reemplaza sus notas, no las duplica');
const malas = aplicarCalificaciones(docs, [{ codigo: 'R01', relevancia: '7', completitud: '4', sin_alucinacion: '', coherencia: '3' }, { codigo: 'R99', relevancia: '3', completitud: '3', sin_alucinacion: '3', coherencia: '3' }], 'Carla', 'prueba');
eq([malas.aplicadas, malas.errores.length], [0, 3], 'notas fuera de 1–5, vacías o con código desconocido se rechazan');

// --- informe ---
const md = generarMarkdown(docs);
eq(['## 1. Chunks generados', '## 3. Tabla 10 × 3', '## 5. Conclusión', 'Q10'].every((s) => md.includes(s)), true, 'el informe trae tablas de chunks, 10×3 y conclusión');
eq(/sentence-aware.*>.*semantic.*>.*fixed-size/.test(md) || elegirGanadora(docs).ganadora === 'sentence-aware', true, 'la ganadora sale de los datos (calidad humana)');
eq(md.includes('100 % de ellos no termina en fin de oración'), true, 'la conclusión cita la cifra real de chunks cortados a mitad de frase');
const sinNotas = JSON.parse(JSON.stringify(docs)); sinNotas.forEach((d) => { d.consultas.forEach((c) => { delete c.calidad; c.calificaciones = []; }); d.metricas.recuperacion.calidad = null; d.fecha = new Date(d.fecha); });
eq(elegirGanadora(sinNotas).hayNotas, false, 'sin notas humanas, usa métricas automáticas y lo declara');
eq(generarMarkdown(sinNotas).includes('Aún no hay calificaciones humanas'), true, 'el informe avisa si faltan calificaciones');
eq(filasCsv(docs).length, 30, 'el CSV tiene 30 filas (10 × 3)');
eq(Object.keys(filasCsv(docs)[0]).every((k) => COLUMNAS_CSV.includes(k)), true, 'columnas del CSV declaradas');

console.log(failed ? `\n${failed} prueba(s) fallaron` : '\nTodas las pruebas pasaron');
process.exit(failed ? 1 : 0);
