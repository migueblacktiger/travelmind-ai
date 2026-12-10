/**
 * Demostración de consultas (Entrega 2, punto 7): ejecuta los 5 casos de prueba obligatorios contra la API
 * y guarda la evidencia en docs/evidencias/<nombre>.json y .md
 *
 *   npm start                       # en otra terminal, con chunks e imágenes ya cargados
 *   npm run demo -- --nombre demo-1 [--api http://localhost:3000] [--sin-rag]
 *
 * Casos: 1 semántica · 2 filtros híbridos · 3 multimodal (texto→imagen e imagen→imagen)
 *        4 RAG complejo · 5 comparativo de chunking (misma consulta, tres estrategias).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const API = (opt('api', process.env.TRAVELMIND_API || 'http://localhost:3000')).replace(/\/$/, '');
const nombre = opt('nombre', `demo-${new Date().toISOString().slice(0, 10)}`);
const sinRag = argv.includes('--sin-rag');

async function post(ruta, cuerpo) {
  const t = performance.now();
  const res = await fetch(API + ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ registrar: false, ...cuerpo })
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ms: Math.round(performance.now() - t), json };
}

async function postImagen(ruta, archivo) {
  const buf = await fs.readFile(archivo);
  const form = new FormData();
  form.append('imagen', new Blob([buf], { type: 'image/jpeg' }), path.basename(archivo));
  form.append('k', '5');
  form.append('registrar', 'false');
  const t = performance.now();
  const res = await fetch(API + ruta, { method: 'POST', body: form });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ms: Math.round(performance.now() - t), json };
}

const cortar = (s, n = 160) => (s && s.length > n ? `${s.slice(0, n).trim()}…` : s || '');
const filaChunk = (c, i) => `| ${i + 1} | ${c.documento?.titulo} | ${c.chunk_index} | ${c.n_tokens ?? ''} | ${c.score?.toFixed(3)} | ${cortar(c.chunk_texto, 110).replace(/\|/g, '/').replace(/\n/g, ' ')} |`;
const tablaChunks = (items) => ['| # | Documento | chunk | tokens | score | Fragmento |', '|---|---|---|---|---|---|', ...items.map(filaChunk)].join('\n');

const casos = [];
const md = [`# Evidencias de la demostración — ${nombre}`, '', `API: \`${API}\` · Fecha: ${new Date().toISOString()}`, ''];

function registrar(id, titulo, peticion, r, cuerpoMd) {
  casos.push({ id, titulo, peticion, status: r.status, ms: r.ms, respuesta: r.json });
  md.push(`## ${id}. ${titulo}`, '', '```json', JSON.stringify(peticion, null, 2), '```', '',
    `HTTP ${r.status} · ${r.ms} ms${r.json?.operacion ? ` · operación: ${r.json.operacion}` : ''}${r.json?.aviso ? `\n\n> Aviso: ${r.json.aviso}` : ''}`, '', cuerpoMd, '');
  console.log(`${r.status === 200 ? 'OK ' : 'ERR'} ${id} ${titulo} (${r.ms} ms)`);
}

// Comprobación previa
try {
  const h = await (await fetch(`${API}/health`)).json();
  md.push(`Modo de conexión: **${h.modo}** · colecciones: ${Object.entries(h.colecciones || {}).map(([k, v]) => `${k}=${v}`).join(', ')}`, '');
} catch (e) {
  console.error(`No se pudo conectar con ${API}. ¿Está corriendo \`npm start\`? (${e.message})`);
  process.exit(1);
}

// 1. Búsqueda semántica
{
  const p = { query: '¿Qué destinos hablan sobre conservación de la naturaleza y ecoturismo sostenible?', estrategia: 'sentence-aware', idioma: 'es', k: 5 };
  const r = await post('/search', p);
  registrar('Caso 1', 'Búsqueda semántica (texto → texto)', p, r, tablaChunks(r.json.resultados || []));
}

// 2. Filtros híbridos: vector + idioma + rango de fechas
{
  const p = { query: 'hiking and nature reserves', estrategia: 'sentence-aware', idioma: 'en', fechaDesde: '2024-01-01', fechaHasta: '2025-12-31', k: 5 };
  const r = await post('/search', p);
  const filas = (r.json.resultados || []);
  const fueraDeRango = filas.filter((c) => c.idioma !== 'en' || new Date(c.fecha).getFullYear() < 2024 || new Date(c.fecha).getFullYear() > 2025).length;
  registrar('Caso 2', 'Filtros híbridos (vector + idioma=en + fecha 2024–2025)', p, r,
    `${tablaChunks(filas)}\n\nVerificación: **${fueraDeRango}** resultados fuera de los filtros (debe ser 0).`);
}

// 3. Multimodal: texto→imagen e imagen→imagen
{
  const p1 = { query: 'colonial town with white houses and cobblestone streets', k: 5 };
  const r1 = await post('/search/imagen', p1);
  const lista = (r1.json.resultados || []).map((i, n) => `${n + 1}. ${i.documento?.titulo} — score ${i.score?.toFixed(3)} — ${i.url}`).join('\n');
  registrar('Caso 3a', 'Multimodal texto → imagen (CLIP)', p1, r1, lista);

  const archivo = path.join(raiz, 'data/images/barichara.jpg');
  const r2 = await postImagen('/search/imagen', archivo);
  const lista2 = (r2.json.resultados || []).map((i, n) => `${n + 1}. ${i.documento?.titulo} — score ${i.score?.toFixed(3)} — ${i.url}`).join('\n');
  registrar('Caso 3b', 'Multimodal imagen → imagen (se sube data/images/barichara.jpg)', { archivo: 'data/images/barichara.jpg', k: 5 }, r2,
    `${lista2}\n\nEl primer resultado debería ser la propia imagen (similitud máxima) seguida de imágenes parecidas.`);
}

// 4. RAG complejo
if (!sinRag) {
  const p = { pregunta: 'Explica las principales opciones de turismo de naturaleza en el Pacífico colombiano según los documentos y qué precauciones recomiendan.', estrategia: 'sentence-aware', idioma: 'es', k: 5 };
  const r = await post('/rag', p);
  const j = r.json;
  const fuentes = (j.fuentes || []).map((f) => `- [${f.n}] ${f.titulo} (chunk ${f.chunk_index}, score ${f.score?.toFixed(3)}${f.citada ? ', citada' : ''})`).join('\n');
  registrar('Caso 4', 'RAG complejo (contexto de MongoDB + LLM)', p, r,
    `**Modo:** ${j.modo} · **modelo:** ${j.modelo} · **mejor score:** ${j.mejor_score?.toFixed?.(3)}\n\n**Respuesta**\n\n${j.respuesta}\n\n**Fuentes**\n\n${fuentes}`);
}

// 5. Comparativo de chunking
{
  const query = '¿Qué debo llevar y qué precauciones debo tomar para visitar el Parque Nacional Natural Utría?';
  const porEstrategia = {};
  const bloques = [];
  for (const estrategia of ['fixed-size', 'sentence-aware', 'semantic']) {
    const p = { query, estrategia, idioma: 'es', k: 4 };
    const r = await post('/search', p);
    porEstrategia[estrategia] = { status: r.status, resultados: r.json.resultados || [] };
    bloques.push(`### ${estrategia}\n\n${tablaChunks(r.json.resultados || [])}`);
  }
  const peticion = { query, k: 4, estrategias: Object.keys(porEstrategia) };
  casos.push({ id: 'Caso 5', titulo: 'Comparativo de chunking', peticion, respuesta: porEstrategia });
  md.push('## Caso 5. Comparativo de chunking (misma consulta, tres estrategias)', '', '```json', JSON.stringify(peticion, null, 2), '```', '', ...bloques, '',
    'Compara en cada tabla si el fragmento con la lista de recomendaciones (impermeable, repelente…) llegó al top y si empieza o termina a mitad de frase.', '');
  console.log('OK  Caso 5 Comparativo de chunking');
}

const dir = path.join(raiz, 'docs', 'evidencias');
await fs.mkdir(dir, { recursive: true });
await fs.writeFile(path.join(dir, `${nombre}.json`), JSON.stringify(casos, null, 2));
await fs.writeFile(path.join(dir, `${nombre}.md`), md.join('\n'));
console.log(`\nEvidencias guardadas en docs/evidencias/${nombre}.md y .json`);
