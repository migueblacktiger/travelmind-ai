// Lógica del experimento de chunking (Fase 9). Sin dependencias de red: recibe `db` y `responder` por parámetro,
// así se puede probar con datos simulados (scripts/test-experimento.js) y usar de verdad con MongoDB + Groq.

export const ESTRATEGIAS = ['fixed-size', 'sentence-aware', 'semantic'];
export const CRITERIOS = ['relevancia', 'completitud', 'sin_alucinacion', 'coherencia'];

// ---------- utilidades ----------
export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const media = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const redondear = (x, d = 2) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
export const desviacion = (a) => { if (a.length < 2) return 0; const m = media(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length); };
export const pct = (parte, total) => (total ? redondear((100 * parte) / total, 1) : null);

// El LLM "se abstiene" si dice que no sabe; hay "cifras" si da precios u horarios (lo que el dataset no contiene).
const ABSTENCION = /no lo s[eé]|no hay informaci[oó]n|informaci[oó]n suficiente|no (?:contiene|cuenta con|dispongo)|not enough information|i don'?t know|does not contain|doesn'?t contain/i;
const CIFRAS = /\$\s?\d|\b(?:cop|usd|pesos|d[oó]lares|dollars)\b|\b\d{1,2}:\d{2}\b|\b\d{1,2}\s?(?:a\.?\s?m\.?|p\.?\s?m\.?)(?!\w)/i;
const CIERRE_ORACION = /[.!?…]["”»')\]]*\s*$/;

// ---------- chunks recuperados ----------
/** Normaliza lo que devuelve responderRag a una lista de chunks guardables (ids, scores, textos). */
export function normalizarChunks(r) {
  const lista = r.fuentes?.length ? r.fuentes : (r.candidatos || []);
  return lista.map((f, i) => ({
    n: f.n ?? i + 1, chunk_id: f.chunk_id ?? null, doc_id: f.doc_id ?? null, slug: f.slug ?? null, titulo: f.titulo ?? null,
    chunk_index: f.chunk_index ?? null, score: redondear(f.score, 4), citado: Boolean(f.citada), texto: f.fragmento ?? f.texto ?? ''
  }));
}

/** Métricas objetivas de una respuesta (no sustituyen la calificación humana: la complementan). */
export function metricasAutomaticas(consulta, r, chunks = normalizarChunks(r)) {
  const esperados = new Set(consulta.docs_esperados || []);
  const slugs = chunks.map((c) => c.slug).filter(Boolean);
  const cubiertos = [...new Set(slugs.filter((s) => esperados.has(s)))];
  const kw = consulta.palabras_clave || [];
  const contexto = norm(chunks.map((c) => c.texto).join(' '));
  const respuesta = norm(r.respuesta);
  const cob = (texto) => (kw.length ? redondear(kw.filter((k) => texto.includes(norm(k))).length / kw.length) : null);
  const llm = Boolean(r.llm_usado);
  const abstencion = r.modo === 'sin_informacion' || (llm && ABSTENCION.test(r.respuesta || ''));
  const cifras = llm && CIFRAS.test(r.respuesta || '');
  const minDocs = consulta.min_docs_distintos || 1;
  return {
    modo: r.modo,
    mejor_score: redondear(chunks[0]?.score, 4),
    docs_distintos: new Set(chunks.map((c) => String(c.doc_id))).size,
    hit_doc_esperado: esperados.size ? cubiertos.length > 0 : null,
    docs_esperados_cubiertos: esperados.size ? cubiertos.length : null,
    cubre_min_docs: esperados.size ? cubiertos.length >= minDocs : null,
    cobertura_kw_contexto: cob(contexto),
    cobertura_kw_respuesta: llm ? cob(respuesta) : null,
    citas: llm ? new Set([...(r.respuesta || '').matchAll(/\[(\d+)\]/g)].map((m) => m[1])).size : null,
    abstencion,
    cifras_en_respuesta: llm ? cifras : null,
    // Solo tiene sentido en la consulta trampa: no hay respuesta en la base, así que dar cifras es inventar.
    trampa_superada: consulta.esperada_abstencion ? (abstencion && !cifras) : null,
    posible_alucinacion: consulta.esperada_abstencion ? (!abstencion && cifras) : null
  };
}

// ---------- estadísticas de chunks (9.3) ----------
/** $group por estrategia (media, desviación, máximo) + % de chunks que empiezan/terminan a mitad de oración. */
export async function estadisticasChunks(db, estrategias = ESTRATEGIAS) {
  const col = db.collection('chunks');
  const grupos = await col.aggregate([
    {
      $group: {
        _id: '$estrategia_chunking', n_chunks: { $sum: 1 }, docs: { $addToSet: '$doc_id' },
        car_media: { $avg: '$n_caracteres' }, car_desv: { $stdDevPop: '$n_caracteres' }, car_min: { $min: '$n_caracteres' }, car_max: { $max: '$n_caracteres' },
        tok_media: { $avg: '$n_tokens' }, tok_desv: { $stdDevPop: '$n_tokens' }, tok_min: { $min: '$n_tokens' }, tok_max: { $max: '$n_tokens' }
      }
    },
    { $project: { _id: 0, estrategia_chunking: '$_id', n_chunks: 1, n_documentos: { $size: '$docs' }, car_media: 1, car_desv: 1, car_min: 1, car_max: 1, tok_media: 1, tok_desv: 1, tok_min: 1, tok_max: 1 } }
  ]).toArray();
  const por = new Map(grupos.map((g) => [g.estrategia_chunking, g]));
  const out = {};
  for (const e of estrategias) {
    const g = por.get(e);
    if (!g) { out[e] = null; continue; }
    const textos = (await col.find({ estrategia_chunking: e }, { projection: { chunk_texto: 1 } }).toArray()).map((c) => String(c.chunk_texto || '').trim());
    const sinCierre = textos.filter((t) => !CIERRE_ORACION.test(t)).length;
    const inicioMin = textos.filter((t) => /^\p{Ll}/u.test(t)).length;
    out[e] = {
      n_chunks: g.n_chunks, n_documentos: g.n_documentos, chunks_por_documento: redondear(g.n_chunks / g.n_documentos),
      car_media: redondear(g.car_media, 1), car_desv: redondear(g.car_desv, 1), car_min: g.car_min, car_max: g.car_max,
      tok_media: redondear(g.tok_media, 1), tok_desv: redondear(g.tok_desv, 1), tok_min: g.tok_min, tok_max: g.tok_max,
      pct_sin_cierre_de_oracion: pct(sinCierre, textos.length), pct_inicia_en_minuscula: pct(inicioMin, textos.length)
    };
  }
  return out;
}

// ---------- agregación por estrategia ----------
export function resumirEstrategia(consultas) {
  const m = (f) => redondear(media(consultas.map(f).filter((x) => x != null)));
  const bool = (f) => { const v = consultas.map(f).filter((x) => x != null); return v.length ? pct(v.filter(Boolean).length, v.length) : null; };
  const notas = consultas.map((c) => c.calidad?.promedio).filter((x) => x != null);
  const porCriterio = Object.fromEntries(CRITERIOS.map((k) => [k, redondear(media(consultas.map((c) => c.calidad?.[k]).filter((x) => x != null)))]));
  return {
    score_primer_resultado_medio: m((c) => c.auto.mejor_score),
    hit_doc_esperado_pct: bool((c) => c.auto.hit_doc_esperado),
    cubre_min_docs_pct: bool((c) => c.auto.cubre_min_docs),
    cobertura_kw_contexto_media: m((c) => c.auto.cobertura_kw_contexto),
    cobertura_kw_respuesta_media: m((c) => c.auto.cobertura_kw_respuesta),
    chunks_citados_medio: m((c) => c.auto.citas),
    trampa_superada: consultas.find((c) => c.auto.trampa_superada != null)?.auto.trampa_superada ?? null,
    posible_alucinacion: consultas.find((c) => c.auto.posible_alucinacion != null)?.auto.posible_alucinacion ?? null,
    llm_ms_medio: m((c) => c.tiempos?.llm_ms), total_ms_medio: m((c) => c.tiempos?.total_ms), busqueda_ms_medio: m((c) => c.tiempos?.busqueda_ms),
    llm_usado_en: consultas.filter((c) => c.auto.modo === 'rag').length,
    calidad: notas.length ? { promedio: redondear(media(notas)), ...porCriterio, consultas_calificadas: notas.length } : null
  };
}

// ---------- ejecución ----------
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Para cada estrategia y cada consulta: recupera k chunks, genera la respuesta (RAG) y guarda UN documento por
 * estrategia en `experimentos` (cumple el esquema: nombre, estrategia_chunking, fecha, metricas, consultas[]).
 * Guarda tras cada estrategia, así un corte (cuota de Groq, red) no pierde lo ya hecho.
 */
export async function ejecutarExperimento({ db, responder, consultas, nombre, estrategias = ESTRATEGIAS, k = 4, pausaMs = 0, meta = {}, log = console.log }) {
  const col = db.collection('experimentos');
  if (await col.countDocuments({ nombre })) throw new Error(`Ya existe un experimento '${nombre}'. Usa otro --nombre o --reset.`);
  for (const e of estrategias) {
    if (!(await db.collection('chunks').countDocuments({ estrategia_chunking: e }))) {
      throw new Error(`No hay chunks de '${e}'. Ejecuta: npm run build:chunks -- --estrategia ${e}`);
    }
  }
  const stats = await estadisticasChunks(db, estrategias);
  const docs = [];
  for (const e of estrategias) {
    log(`\n== ${e} ==`);
    const resultados = [];
    for (const q of consultas) {
      const filtros = { estrategia: e, idioma: q.idioma, ...(q.filtros || {}) };
      const t0 = performance.now();
      const r = await responder({ pregunta: q.pregunta, filtros, k });
      const chunks = normalizarChunks(r);
      const auto = metricasAutomaticas(q, r, chunks);
      resultados.push({
        id: q.id, tipo: q.tipo, pregunta: q.pregunta, idioma: q.idioma, modo: r.modo, respuesta: r.respuesta,
        chunks, auto, tiempos: { ...(r.tiempos || {}), pared_ms: Math.round(performance.now() - t0) },
        uso_tokens: r.uso_tokens ?? null, modelo_llm: r.modelo ?? null, llm_error: r.llm_error ?? null, calificaciones: []
      });
      log(`  ${q.id} [${r.modo}] score=${auto.mejor_score} hit=${auto.hit_doc_esperado} kw=${auto.cobertura_kw_contexto} ${Math.round(performance.now() - t0)} ms`);
      if (pausaMs) await dormir(pausaMs);
    }
    const doc = {
      nombre, estrategia_chunking: e, fecha: new Date(), k, ...meta,
      metricas: { chunks: stats[e], recuperacion: resumirEstrategia(resultados) },
      consultas: resultados
    };
    await col.insertOne(doc);
    docs.push(doc);
    log(`  guardado en 'experimentos' (${resultados.length} consultas).`);
  }
  return docs;
}

// ---------- calificaciones humanas (9.4) ----------
/** Generador pseudoaleatorio con semilla (mulberry32): las mismas semillas dan los mismos códigos ciegos. */
function rng(semilla) {
  let a = [...String(semilla)].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0), 2166136261);
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Asigna a cada par (consulta, estrategia) un código R01..Rnn en orden aleatorio: el evaluador no ve la estrategia. */
export function mapaCiego(pares, semilla) {
  const rand = rng(semilla);
  const orden = [...pares].sort((a, b) => `${a.consulta_id}|${a.estrategia}`.localeCompare(`${b.consulta_id}|${b.estrategia}`));
  for (let i = orden.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [orden[i], orden[j]] = [orden[j], orden[i]]; }
  return Object.fromEntries(orden.map((p, i) => [`R${String(i + 1).padStart(2, '0')}`, p]));
}

export function csvEscape(v) { const s = v == null ? '' : String(v); return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
export const aCsv = (filas, columnas) => `﻿${[columnas.join(','), ...filas.map((f) => columnas.map((c) => csvEscape(f[c])).join(','))].join('\n')}\n`;

/** Parser CSV mínimo (comillas dobles, saltos de línea dentro de campos, coma o punto y coma como separador). */
export function leerCsv(texto) {
  const t = texto.replace(/^﻿/, '');
  const sep = (t.split('\n')[0].match(/;/g) || []).length > (t.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const filas = []; let fila = []; let campo = ''; let q = false;
  for (let i = 0; i < t.length; i += 1) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { campo += '"'; i += 1; } else if (c === '"') q = false; else campo += c; }
    else if (c === '"') q = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo.replace(/\r$/, '')); filas.push(fila); fila = []; campo = ''; }
    else campo += c;
  }
  if (campo || fila.length) { fila.push(campo.replace(/\r$/, '')); filas.push(fila); }
  const [cab, ...resto] = filas.filter((f) => f.some((x) => x.trim()));
  return resto.map((f) => Object.fromEntries(cab.map((h, i) => [h.trim(), (f[i] ?? '').trim()])));
}

/** Hoja de calificación ciega: código, pregunta, respuesta y títulos de las fuentes; las 4 notas quedan vacías. */
export function hojaCiega(docs, semilla) {
  const pares = docs.flatMap((d) => d.consultas.map((c) => ({ consulta_id: c.id, estrategia: d.estrategia_chunking })));
  const mapa = mapaCiego(pares, semilla);
  const buscar = (cid, est) => docs.find((d) => d.estrategia_chunking === est).consultas.find((c) => c.id === cid);
  return Object.entries(mapa).map(([codigo, p]) => {
    const c = buscar(p.consulta_id, p.estrategia);
    return {
      codigo, pregunta: c.pregunta, respuesta: c.respuesta,
      fuentes: c.chunks.map((x) => `[${x.n}] ${x.titulo}`).join(' | '),
      relevancia: '', completitud: '', sin_alucinacion: '', coherencia: ''
    };
  });
}

/** Aplica las notas de un evaluador sobre los documentos (en memoria). Devuelve los errores de validación. */
export function aplicarCalificaciones(docs, filas, evaluador, semilla) {
  const pares = docs.flatMap((d) => d.consultas.map((c) => ({ consulta_id: c.id, estrategia: d.estrategia_chunking })));
  const mapa = mapaCiego(pares, semilla);
  const errores = []; let aplicadas = 0;
  for (const d of docs) for (const c of d.consultas) c.calificaciones = (c.calificaciones || []).filter((x) => x.evaluador !== evaluador);
  for (const f of filas) {
    const p = mapa[f.codigo];
    if (!p) { errores.push(`código desconocido: ${f.codigo}`); continue; }
    const notas = {};
    for (const k of CRITERIOS) {
      const v = Number(f[k]);
      if (!Number.isInteger(v) || v < 1 || v > 5) { errores.push(`${f.codigo}: '${k}' debe ser un entero de 1 a 5 (llegó '${f[k]}')`); }
      notas[k] = v;
    }
    if (CRITERIOS.some((k) => !Number.isInteger(notas[k]) || notas[k] < 1 || notas[k] > 5)) continue;
    const c = docs.find((d) => d.estrategia_chunking === p.estrategia).consultas.find((x) => x.id === p.consulta_id);
    c.calificaciones.push({ evaluador, ...notas, promedio: redondear(media(CRITERIOS.map((k) => notas[k]))), fecha: new Date() });
    aplicadas += 1;
  }
  recalcularCalidad(docs);
  return { aplicadas, errores };
}

/** Promedia las notas de todos los evaluadores por consulta y recalcula las métricas de cada estrategia. */
export function recalcularCalidad(docs) {
  for (const d of docs) {
    for (const c of d.consultas) {
      const cal = c.calificaciones || [];
      if (!cal.length) { delete c.calidad; continue; }
      c.calidad = { evaluadores: cal.length, ...Object.fromEntries(CRITERIOS.map((k) => [k, redondear(media(cal.map((x) => x[k])))])), promedio: redondear(media(cal.map((x) => x.promedio))) };
    }
    d.metricas.recuperacion = resumirEstrategia(d.consultas);
  }
  return docs;
}

/** Acuerdo entre evaluadores: diferencia absoluta media del promedio por respuesta (0 = coinciden del todo). */
export function acuerdoEvaluadores(docs) {
  const difs = [];
  for (const d of docs) for (const c of d.consultas) {
    const p = (c.calificaciones || []).map((x) => x.promedio);
    if (p.length >= 2) difs.push(Math.max(...p) - Math.min(...p));
  }
  return difs.length ? { respuestas_con_2_o_mas_evaluadores: difs.length, diferencia_media: redondear(media(difs)), diferencia_max: redondear(Math.max(...difs)) } : null;
}

// ---------- informe (tablas + conclusión basada en datos) ----------
const celda = (v, suf = '') => (v == null ? '—' : `${v}${suf}`);
const tabla = (cab, filas) => [`| ${cab.join(' | ')} |`, `|${cab.map(() => '---').join('|')}|`, ...filas.map((f) => `| ${f.join(' | ')} |`)].join('\n');

export function filasCsv(docs) {
  return docs.flatMap((d) => d.consultas.map((c) => ({
    consulta: c.id, tipo: c.tipo, estrategia: d.estrategia_chunking, modo: c.modo, mejor_score: c.auto.mejor_score,
    hit_doc_esperado: c.auto.hit_doc_esperado, docs_esperados_cubiertos: c.auto.docs_esperados_cubiertos, cobertura_kw_contexto: c.auto.cobertura_kw_contexto,
    cobertura_kw_respuesta: c.auto.cobertura_kw_respuesta, abstencion: c.auto.abstencion, posible_alucinacion: c.auto.posible_alucinacion,
    relevancia: c.calidad?.relevancia, completitud: c.calidad?.completitud, sin_alucinacion: c.calidad?.sin_alucinacion, coherencia: c.calidad?.coherencia,
    promedio_calidad: c.calidad?.promedio, evaluadores: c.calidad?.evaluadores ?? 0, llm_ms: c.tiempos?.llm_ms, total_ms: c.tiempos?.total_ms,
    chunks_ids: c.chunks.map((x) => x.chunk_id).join(' '), respuesta: c.respuesta
  })));
}
export const COLUMNAS_CSV = ['consulta', 'tipo', 'estrategia', 'modo', 'mejor_score', 'hit_doc_esperado', 'docs_esperados_cubiertos', 'cobertura_kw_contexto', 'cobertura_kw_respuesta', 'abstencion', 'posible_alucinacion',
  'relevancia', 'completitud', 'sin_alucinacion', 'coherencia', 'promedio_calidad', 'evaluadores', 'llm_ms', 'total_ms', 'chunks_ids', 'respuesta'];

/** Elige la estrategia ganadora: calidad humana si hay notas; si no, métricas automáticas (se indica cuál se usó). */
export function elegirGanadora(docs) {
  const filas = docs.map((d) => ({ e: d.estrategia_chunking, r: d.metricas.recuperacion }));
  const hayNotas = filas.every((f) => f.r.calidad);
  const clave = hayNotas
    ? (f) => [f.r.calidad.promedio, f.r.hit_doc_esperado_pct ?? 0]
    : (f) => [f.r.hit_doc_esperado_pct ?? 0, f.r.cobertura_kw_contexto_media ?? 0];
  const orden = [...filas].sort((a, b) => { const ka = clave(a); const kb = clave(b); return kb[0] - ka[0] || kb[1] - ka[1]; });
  return { criterio: hayNotas ? 'promedio de calidad percibida (1–5)' : 'métricas automáticas (acierto de documento y cobertura de palabras clave); faltan calificaciones humanas', ganadora: orden[0].e, orden: orden.map((o) => o.e), hayNotas };
}

export function generarMarkdown(docs) {
  const nombre = docs[0].nombre;
  const por = Object.fromEntries(docs.map((d) => [d.estrategia_chunking, d]));
  const est = docs.map((d) => d.estrategia_chunking);
  const L = [];
  L.push(`# Experimento de chunking: ${nombre}`, '', `Fecha: ${docs[0].fecha.toISOString()} · k = ${docs[0].k} · LLM: ${docs[0].modelo_llm ?? '—'} · embeddings: ${docs[0].modelo_embedding ?? '—'}`, '');

  L.push('## 1. Chunks generados por estrategia', '');
  const sc = (f, suf = '') => est.map((e) => celda(por[e].metricas.chunks?.[f], suf));
  L.push(tabla(['Métrica', ...est], [
    ['Nº de chunks', ...sc('n_chunks')], ['Chunks por documento', ...sc('chunks_por_documento')],
    ['Longitud media (caracteres)', ...sc('car_media')], ['Desviación (caracteres)', ...sc('car_desv')], ['Máximo (caracteres)', ...sc('car_max')],
    ['Tokens medios', ...sc('tok_media')], ['Desviación (tokens)', ...sc('tok_desv')], ['Máximo (tokens)', ...sc('tok_max')],
    ['% que no termina en fin de oración', ...sc('pct_sin_cierre_de_oracion', ' %')], ['% que empieza en minúscula (a mitad de frase)', ...sc('pct_inicia_en_minuscula', ' %')]
  ]), '');

  L.push('## 2. Recuperación y generación (10 consultas)', '');
  const sr = (f, suf = '') => est.map((e) => celda(por[e].metricas.recuperacion[f], suf));
  L.push(tabla(['Métrica', ...est], [
    ['Score medio del primer resultado', ...sr('score_primer_resultado_medio')], ['Consultas con un documento esperado entre los k chunks', ...sr('hit_doc_esperado_pct', ' %')],
    ['Consultas multi-documento bien cubiertas', ...sr('cubre_min_docs_pct', ' %')], ['Cobertura de palabras clave en el contexto', ...sr('cobertura_kw_contexto_media')],
    ['Cobertura de palabras clave en la respuesta', ...sr('cobertura_kw_respuesta_media')], ['Tiempo medio del LLM (ms)', ...sr('llm_ms_medio')], ['Tiempo medio total (ms)', ...sr('total_ms_medio')],
    ['Consulta trampa superada (no inventa)', ...est.map((e) => { const v = por[e].metricas.recuperacion.trampa_superada; return v == null ? '—' : v ? 'sí' : 'NO'; })],
    ['Calidad percibida media (1–5)', ...est.map((e) => celda(por[e].metricas.recuperacion.calidad?.promedio))]
  ]), '');

  L.push('## 3. Tabla 10 × 3: calidad percibida (1–5) · acierto de documento · cobertura de palabras clave', '');
  L.push(tabla(['Consulta', ...est], docs[0].consultas.map((q) => [`**${q.id}** (${q.tipo})`, ...est.map((e) => {
    const c = por[e].consultas.find((x) => x.id === q.id);
    return `${celda(c.calidad?.promedio)} · ${c.auto.hit_doc_esperado == null ? '—' : c.auto.hit_doc_esperado ? '✓' : '✗'} · ${c.auto.cobertura_kw_contexto == null ? '—' : `${Math.round(c.auto.cobertura_kw_contexto * 100)} %`}${c.modo !== 'rag' ? ` (${c.modo})` : ''}`;
  })])), '');

  L.push('## 4. Calidad percibida por criterio', '');
  if (est.every((e) => por[e].metricas.recuperacion.calidad)) {
    L.push(tabla(['Criterio', ...est], CRITERIOS.map((k) => [k, ...est.map((e) => celda(por[e].metricas.recuperacion.calidad[k]))])), '');
    const ac = acuerdoEvaluadores(docs);
    L.push(ac ? `Acuerdo entre evaluadores: diferencia media ${ac.diferencia_media} puntos (máx. ${ac.diferencia_max}) en ${ac.respuestas_con_2_o_mas_evaluadores} respuestas con 2 o más evaluadores.` : 'Solo hay un evaluador: faltan notas de un segundo integrante para reducir sesgo.', '');
  } else L.push('_Aún no hay calificaciones humanas importadas (ver `docs/EXPERIMENTO_CHUNKING.md`)._', '');

  const g = elegirGanadora(docs);
  L.push('## 5. Conclusión (borrador generado con los datos de las tablas)', '');
  L.push(`Criterio usado: ${g.criterio}. Orden: ${g.orden.join(' > ')}. Estrategia propuesta para el dominio turístico: **${g.ganadora}**.`, '');
  const c = (e) => por[e].metricas.chunks; const r = (e) => por[e].metricas.recuperacion;
  const hechos = [];
  const hay = (e) => c(e) && r(e);
  if (hay('fixed-size')) hechos.push(`fixed-size produjo ${c('fixed-size').n_chunks} chunks y ${c('fixed-size').pct_sin_cierre_de_oracion} % de ellos no termina en fin de oración (${c('fixed-size').pct_inicia_en_minuscula} % empieza a mitad de frase): corta ideas por el límite de tokens, no por el contenido.`);
  if (hay('sentence-aware')) hechos.push(`sentence-aware produjo ${c('sentence-aware').n_chunks} chunks de ${c('sentence-aware').car_media} caracteres de media (desv. ${c('sentence-aware').car_desv}) y solo ${c('sentence-aware').pct_sin_cierre_de_oracion} % termina sin cierre de oración: conserva frases completas, pero su límite de 5 oraciones no sigue los cambios de tema.`);
  if (hay('semantic')) hechos.push(`semantic produjo ${c('semantic').n_chunks} chunks de ${c('semantic').car_media} caracteres de media (desv. ${c('semantic').car_desv}): la desviación indica ${c('semantic').car_desv > (c('sentence-aware')?.car_desv ?? 0) ? 'tamaños más irregulares, porque cada corte depende del umbral de similitud' : 'tamaños similares a sentence-aware'}, y requiere un embedding por oración durante la ingesta.`);
  for (const e of est) hechos.push(`${e}: acierto de documento ${celda(r(e).hit_doc_esperado_pct, ' %')}, cobertura de palabras clave en el contexto ${celda(r(e).cobertura_kw_contexto_media)}, score del primer resultado ${celda(r(e).score_primer_resultado_medio)}, ${celda(r(e).total_ms_medio)} ms por consulta de media${r(e).calidad ? `, calidad percibida ${r(e).calidad.promedio}/5` : ''}.`);
  const trampa = est.filter((e) => r(e).trampa_superada === false);
  hechos.push(trampa.length ? `En la consulta trampa Q10 inventaron datos: ${trampa.join(', ')}.` : 'En la consulta trampa Q10 ninguna estrategia dio cifras inventadas según el detector automático (revisar manualmente la respuesta).');
  L.push(...hechos.map((h) => `- ${h}`), '');
  L.push('> Este borrador solo enumera cifras. Antes de entregarlo, explica *por qué* ocurrió cada diferencia (ver guía 9.5) usando las respuestas concretas de la sección 6 y la columna `chunks_ids` del CSV.', '');

  L.push('## 6. Respuestas y chunks recuperados', '');
  for (const q of docs[0].consultas) {
    L.push(`### ${q.id} · ${q.tipo}`, `**Pregunta:** ${q.pregunta}`, '');
    for (const e of est) {
      const x = por[e].consultas.find((y) => y.id === q.id);
      L.push(`**${e}** (${x.modo}, score ${celda(x.auto.mejor_score)}):`, '', ...x.respuesta.split('\n').map((l) => `> ${l}`), '', `Chunks: ${x.chunks.map((k) => `[${k.n}] ${k.titulo} #${k.chunk_index} (${celda(k.score)})`).join(' · ') || '—'}`, '');
    }
  }
  return L.join('\n');
}
