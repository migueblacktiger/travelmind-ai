import { Int32 } from 'mongodb';
import multer from 'multer';
import { getDb, getMongoInfo } from './db.js';
import { indexes, CATEGORIAS } from './schema.js';
import { config } from './config.js';
import { ESTRATEGIAS } from './chunking/index.js';
import { embedText, TEXT_MODEL } from './embeddings/text.js';
import { embedTextForImage, embedImageBuffer, IMAGE_MODEL } from './embeddings/image.js';
import { responderRag } from './rag.js';
import { buscarChunksVectorial, buscarChunksTexto, buscarImagenes } from './search.js';

// ---- utilidades de entrada ------------------------------------------------------------------
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next); // Express 4 no captura async
function errorEntrada(mensaje) { const e = new Error(mensaje); e.status = 400; return e; }
function leerK(v, def = 5) { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(Math.max(n, 1), 50) : def; }
function leerIdioma(v) {
  const idioma = v || 'es';
  if (!['es', 'en'].includes(idioma)) throw errorEntrada("idioma debe ser 'es' o 'en'.");
  return idioma;
}
function leerEstrategia(v) {
  const e = v || 'sentence-aware';
  if (!ESTRATEGIAS.includes(e)) throw errorEntrada(`estrategia debe ser una de: ${ESTRATEGIAS.join(', ')}.`);
  return e;
}
function leerCategoria(v) {
  if (!v || v === 'Todos') return null;
  if (!CATEGORIAS.includes(v)) throw errorEntrada(`categoria debe ser una de: ${CATEGORIAS.join(', ')}.`);
  return v;
}
function leerFecha(v, campo) {
  if (!v) return null;
  const f = new Date(v);
  if (Number.isNaN(f.getTime())) throw errorEntrada(`${campo}: fecha inválida (${v}).`);
  return f;
}

function tipoPregunta(pregunta) {
  const texto = pregunta.toLowerCase();
  if (/(compara|comparación|versus|\bdiferencia\b|\bentre\b.*\bcon\b)/.test(texto)) return 'comparativa';
  if (/(cuánto cuesta|qué precio|a qué hora|horario|abierto|abre)/.test(texto)) return 'dato_operativo';
  if (/(presión|médic|medic|embaraz|alergia|corazón|diabetes)/.test(texto)) return 'restriccion_salud';
  if (/(plan|itinerario|tres días|3 días|ruta|organiza)/.test(texto)) return 'itinerario';
  return 'simple';
}

function historiaConversacion(v) {
  if (!Array.isArray(v)) return [];
  return v
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string')
    .slice(-6)
    .map((m) => ({ role: m.role, text: m.text.trim().slice(0, 500) }));
}

// ---- subida de imágenes (multer) --------------------------------------------------------------
const TIPOS_IMAGEN = new Set(['image/jpeg', 'image/png', 'image/webp']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => (TIPOS_IMAGEN.has(file.mimetype)
    ? cb(null, true)
    : cb(Object.assign(new Error('Solo se aceptan imágenes JPEG, PNG o WebP.'), { status: 400 })))
});
const subirImagen = (req, res, next) => upload.single('imagen')(req, res, (err) => {
  if (!err) return next();
  err.status = err.code === 'LIMIT_FILE_SIZE' ? 413 : (err.status || 400);
  if (err.code === 'LIMIT_FILE_SIZE') err.message = 'La imagen supera el límite de 5 MB.';
  return next(err);
});
/** El mimetype lo declara el cliente: se confirma con los bytes iniciales del archivo. */
function tipoImagen(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 12 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}
const urlImagen = (req, ruta) => (ruta ? `${req.protocol}://${req.get('host')}/data/${ruta}` : null);

function formatearChunk(req, c) {
  return {
    _id: String(c._id),
    chunk_index: c.chunk_index,
    estrategia_chunking: c.estrategia_chunking,
    chunk_texto: c.chunk_texto,
    n_tokens: c.n_tokens,
    score: c.score,
    idioma: c.idioma,
    categoria: c.categoria,
    fecha: c.fecha,
    documento: {
      id: String(c.doc_id),
      titulo: c.documento?.titulo,
      slug: c.documento?.slug,
      region: c.documento?.metadatos?.region || '',
      categoria: c.documento?.metadatos?.categoria || ''
    },
    imagen: urlImagen(req, c.imagenes?.[0]?.ruta_archivo)
  };
}

function toDestino(req, doc) {
  const imagen = Array.isArray(doc.imagenes_docs) && doc.imagenes_docs[0]
    ? doc.imagenes_docs[0].ruta_archivo
    : '';
  return {
    id: doc.metadatos?.id_catalogo ?? 0,
    _id: String(doc._id),
    name: doc.titulo,
    region: doc.metadatos?.region || '',
    category: doc.metadatos?.categoria || '',
    description: doc.metadatos?.resumen || doc.contenido_texto.slice(0, 140),
    image: urlImagen(req, imagen),
    duration: doc.metadatos?.duracion || '',
    tag: doc.metadatos?.etiqueta || '',
    emoji: doc.metadatos?.emoji || '',
    idioma: doc.idioma,
    fecha: doc.fecha,
    fuente: doc.fuente,
    score: doc.score
  };
}

async function lookupImagenes() {
  return {
    $lookup: {
      from: 'imagenes',
      localField: 'imagenes',
      foreignField: '_id',
      as: 'imagenes_docs'
    }
  };
}

async function registrarConsulta({ pregunta, endpoint, idioma, filtros, resultados, usuarioId }) {
  const db = getDb();
  const fecha = new Date();
  await db.collection('consultas').insertOne({
    ...(usuarioId ? { usuario_id: usuarioId } : {}),
    pregunta,
    endpoint,
    idioma,
    fecha,
    resultados: new Int32(resultados),
    filtros
  });

  if (usuarioId) {
    await db.collection('usuarios').updateOne(
      { _id: usuarioId },
      {
        $push: {
          historial_consultas: {
            $each: [{ pregunta, fecha, endpoint, filtros }],
            $slice: -20
          }
        }
      }
    );
  }
}

const PATRON_CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Usuario de la petición (C15): encabezado `X-User-Email`. No es autenticación: sirve para atribuir
 * el historial en la demo. Sin encabezado la petición es anónima; con un correo desconocido, 404.
 */
const cargarUsuario = wrap(async (req, _res, next) => {
  const correo = String(req.get('X-User-Email') || '').trim().toLowerCase();
  req.usuario = null;
  if (correo) {
    if (!PATRON_CORREO.test(correo)) throw errorEntrada('X-User-Email no es un correo válido.');
    req.usuario = await getDb().collection('usuarios').findOne({ correo });
    if (!req.usuario) throw Object.assign(new Error(`Usuario no encontrado: ${correo}`), { status: 404 });
  }
  next();
});

/** Solo búsquedas explícitas: el cliente puede enviar `registrar: false` para no dejar rastro en `consultas`. */
async function registrarSiProcede(req, datos) {
  if (req.body.registrar === false || req.body.registrar === 'false') return;
  await registrarConsulta({ ...datos, usuarioId: req.usuario?._id });
}

export function registerRoutes(app) {
  app.get('/health', async (_req, res) => {
    const db = getDb();
    const ping = await db.command({ ping: 1 });
    const colecciones = await db.listCollections().toArray();
    const conteos = {};
    for (const col of colecciones) {
      conteos[col.name] = await db.collection(col.name).countDocuments();
    }
    res.json({
      ok: true,
      mongodb: ping.ok === 1,
      entrega: 2,
      ...getMongoInfo(),
      colecciones: conteos
    });
  });

  app.get('/esquema', async (_req, res) => {
    const db = getDb();
    const colecciones = await db.listCollections().toArray();
    const detalle = [];
    for (const col of colecciones) {
      const infos = await db.collection(col.name).indexes();
      detalle.push({
        coleccion: col.name,
        validator: col.options?.validator || null,
        indices: infos.map((idx) => idx.name)
      });
    }
    res.json({
      entrega: 2,
      indices_planificados: indexes,
      colecciones: detalle
    });
  });

  app.get('/destinos', wrap(async (req, res) => {
    const db = getDb();
    const docs = await db.collection('documentos').aggregate([
      { $match: { 'metadatos.en_catalogo': true } },
      { $sort: { 'metadatos.id_catalogo': 1 } },
      await lookupImagenes()
    ]).toArray();
    res.json({ destinos: docs.map((d) => toDestino(req, d)) });
  }));

  // Catálogo de la interfaz (filtros por categoría/fechas + $text opcional). No se registra en
  // `consultas`: se dispara con cada pulsación (debounce) y no es una búsqueda explícita (C13).
  app.post('/destinos/buscar', wrap(async (req, res) => {
    const query = String(req.body.query || req.body.pregunta || '').trim();
    const idioma = leerIdioma(req.body.idioma);
    const categoria = leerCategoria(req.body.categoria);
    const fechaDesde = leerFecha(req.body.fechaDesde, 'fechaDesde');
    const fechaHasta = leerFecha(req.body.fechaHasta, 'fechaHasta');

    const match = { idioma };
    if (req.body.soloCatalogo !== false) match['metadatos.en_catalogo'] = true;
    if (categoria) match['metadatos.categoria'] = categoria;
    if (fechaDesde || fechaHasta) {
      match.fecha = {};
      if (fechaDesde) match.fecha.$gte = fechaDesde;
      if (fechaHasta) match.fecha.$lte = fechaHasta;
    }

    const pipeline = query
      ? [
        { $match: { $text: { $search: query }, ...match } },
        { $addFields: { score: { $meta: 'textScore' } } },
        { $sort: { score: -1 } }
      ]
      : [{ $match: match }, { $sort: { 'metadatos.id_catalogo': 1, fecha: -1 } }];
    pipeline.push({ $limit: 20 }, await lookupImagenes());

    const docs = await getDb().collection('documentos').aggregate(pipeline).toArray();
    res.json({
      resultados: docs.map((d) => toDestino(req, d)),
      total: docs.length,
      operacion: query ? '$text + $match + $lookup' : '$match + $lookup'
    });
  }));

  // Búsqueda híbrida: filtros tradicionales (estrategia, idioma, categoría, fecha) + similitud vectorial.
  app.post('/search', cargarUsuario, wrap(async (req, res) => {
    const query = String(req.body.query || req.body.pregunta || '').trim();
    if (!query) throw errorEntrada('La consulta (query) es obligatoria.');
    const modo = req.body.modo === 'texto' ? 'texto' : 'vectorial';
    const filtros = {
      estrategia: leerEstrategia(req.body.estrategia),
      idioma: leerIdioma(req.body.idioma),
      categoria: leerCategoria(req.body.categoria),
      fechaDesde: leerFecha(req.body.fechaDesde, 'fechaDesde'),
      fechaHasta: leerFecha(req.body.fechaHasta, 'fechaHasta')
    };
    const k = leerK(req.body.k);

    const { items, operacion, aviso } = modo === 'texto'
      ? await buscarChunksTexto(query, filtros, k)
      : await buscarChunksVectorial((await embedText([query]))[0], filtros, k);

    await registrarSiProcede(req, { pregunta: query, endpoint: '/search', idioma: filtros.idioma, filtros: { modo, ...filtros }, resultados: items.length });
    res.json({
      modo, operacion, ...(aviso ? { aviso } : {}),
      modelo: modo === 'vectorial' ? TEXT_MODEL : null,
      filtros: { ...filtros, k },
      total: items.length,
      resultados: items.map((c) => formatearChunk(req, c))
    });
  }));

  // Búsqueda multimodal con CLIP: texto→imagen (campo `query`) o imagen→imagen (archivo `imagen`).
  app.post('/search/imagen', cargarUsuario, subirImagen, wrap(async (req, res) => {
    const k = leerK(req.body.k);
    let modo; let vector; let pregunta;
    if (req.file) {
      const mime = tipoImagen(req.file.buffer);
      if (!mime) throw errorEntrada('El archivo no es una imagen JPEG, PNG o WebP válida.');
      modo = 'imagen-imagen';
      pregunta = `(imagen subida: ${String(req.file.originalname || 'sin nombre').slice(0, 80)})`;
      vector = await embedImageBuffer(req.file.buffer, mime);
    } else {
      const query = String(req.body.query || '').trim();
      if (!query) throw errorEntrada('Envía `query` (texto) o un archivo `imagen` (multipart/form-data).');
      modo = 'texto-imagen';
      pregunta = query;
      vector = await embedTextForImage(query);
    }

    const { items, operacion, aviso } = await buscarImagenes(vector, k);
    await registrarSiProcede(req, { pregunta, endpoint: '/search/imagen', idioma: 'es', filtros: { modo }, resultados: items.length });
    res.json({
      modo, operacion, modelo: IMAGE_MODEL, ...(aviso ? { aviso } : {}),
      total: items.length,
      resultados: items.map((i) => ({
        _id: String(i._id),
        ruta_archivo: i.ruta_archivo,
        url: urlImagen(req, i.ruta_archivo),
        descripcion: i.descripcion,
        etiquetas: i.etiquetas,
        score: i.score,
        documento: {
          id: String(i.documento._id),
          titulo: i.documento.titulo,
          slug: i.documento.slug,
          region: i.documento.metadatos?.region || '',
          categoria: i.documento.metadatos?.categoria || ''
        }
      }))
    });
  }));

  // Agregaciones de análisis: $group + $project (evidencia del análisis de chunks y del dataset).
  app.get('/stats/chunks', wrap(async (req, res) => {
    const pipeline = [];
    if (req.query.idioma) pipeline.push({ $match: { idioma: leerIdioma(req.query.idioma) } });
    pipeline.push(
      {
        $group: {
          _id: '$estrategia_chunking',
          n_chunks: { $sum: 1 },
          documentos: { $addToSet: '$doc_id' },
          long_media: { $avg: '$n_caracteres' },
          tokens_medios: { $avg: '$n_tokens' },
          tokens_min: { $min: '$n_tokens' },
          tokens_max: { $max: '$n_tokens' }
        }
      },
      {
        $project: {
          _id: 0,
          estrategia_chunking: '$_id',
          n_chunks: 1,
          n_documentos: { $size: '$documentos' },
          chunks_por_documento: { $round: [{ $divide: ['$n_chunks', { $size: '$documentos' }] }, 2] },
          long_media_caracteres: { $round: ['$long_media', 1] },
          tokens_medios: { $round: ['$tokens_medios', 1] },
          tokens_min: 1,
          tokens_max: 1
        }
      },
      { $sort: { estrategia_chunking: 1 } }
    );
    const estrategias = await getDb().collection('chunks').aggregate(pipeline).toArray();
    res.json({ operacion: '$group + $project', estrategias });
  }));

  app.get('/stats/documentos', wrap(async (_req, res) => {
    const grupos = await getDb().collection('documentos').aggregate([
      {
        $group: {
          _id: { categoria: '$metadatos.categoria', idioma: '$idioma' },
          n_documentos: { $sum: 1 },
          long_media: { $avg: { $strLenCP: '$contenido_texto' } },
          fecha_min: { $min: '$fecha' },
          fecha_max: { $max: '$fecha' }
        }
      },
      {
        $project: {
          _id: 0,
          categoria: '$_id.categoria',
          idioma: '$_id.idioma',
          n_documentos: 1,
          long_media_caracteres: { $round: ['$long_media', 0] },
          fecha_min: 1,
          fecha_max: 1
        }
      },
      { $sort: { categoria: 1, idioma: 1 } }
    ]).toArray();
    res.json({ operacion: '$group + $project', grupos });
  }));

  // RAG: recuperación híbrida (misma función que /search) + generación con Groq.
  app.post('/rag', cargarUsuario, wrap(async (req, res) => {
    const pregunta = String(req.body.pregunta || req.body.query || '').trim();
    if (!pregunta) throw errorEntrada('La pregunta es obligatoria.');
    if (pregunta.length > 1000) throw errorEntrada('La pregunta no puede superar 1000 caracteres.');
    const tipoConsulta = tipoPregunta(pregunta);
    const conversation = historiaConversacion(req.body.conversation);
    const filtros = {
      estrategia: leerEstrategia(req.body.estrategia),
      idioma: leerIdioma(req.body.idioma),
      categoria: leerCategoria(req.body.categoria),
      fechaDesde: leerFecha(req.body.fechaDesde, 'fechaDesde'),
      fechaHasta: leerFecha(req.body.fechaHasta, 'fechaHasta')
    };
    let k = leerK(req.body.k, config.ragK);
    if (tipoConsulta === 'comparativa' || tipoConsulta === 'itinerario') k = Math.max(k, 8);

    const resultado = await responderRag({ pregunta, filtros, k, conversation, tipoConsulta });
    await registrarSiProcede(req, {
      pregunta, endpoint: '/rag', idioma: filtros.idioma,
      filtros: { modo: resultado.modo, estrategia: filtros.estrategia, k, modelo: resultado.modelo, mejor_score: resultado.mejor_score ?? 0, llm_usado: resultado.llm_usado },
      resultados: resultado.fuentes.length
    });
    res.json(resultado);
  }));

  // Resultados del experimento de chunking (colección `experimentos`): un documento por (nombre, estrategia).
  // Forma esperada: { nombre, estrategia_chunking, fecha, metricas: {...}, consultas: [{ pregunta, calidad, mejor_score, recuperados: [titulo], observacion }] }
  app.get('/experimentos', wrap(async (req, res) => {
    const match = {};
    if (req.query.nombre) match.nombre = String(req.query.nombre);
    const experimentos = await getDb().collection('experimentos')
      .find(match).sort({ fecha: -1 }).limit(100).toArray();
    res.json({ total: experimentos.length, experimentos: experimentos.map(({ _id, ...e }) => ({ id: String(_id), ...e })) });
  }));

  // Usuarios de demostración para el selector del frontend (sin datos sensibles).
  app.get('/usuarios', wrap(async (_req, res) => {
    const usuarios = await getDb().collection('usuarios')
      .find({}, { projection: { nombre: 1, correo: 1, idioma: 1, total_consultas: 1 } }).sort({ nombre: 1 }).toArray();
    res.json({ usuarios: usuarios.map(({ _id, ...u }) => u) });
  }));

  app.get('/usuarios/:correo/historial', wrap(async (req, res) => {
    const correo = String(req.params.correo).trim().toLowerCase();
    if (!PATRON_CORREO.test(correo)) throw errorEntrada('El correo no es válido.');
    const usuario = await getDb().collection('usuarios').findOne({ correo });
    if (!usuario) throw Object.assign(new Error('Usuario no encontrado'), { status: 404 });
    res.json({ nombre: usuario.nombre, correo: usuario.correo, historial_consultas: usuario.historial_consultas });
  }));

  app.get('/chunks', wrap(async (req, res) => {
    const estrategia = req.query.estrategia ? String(req.query.estrategia) : null;
    const match = {};
    if (estrategia) match.estrategia_chunking = estrategia;
    const chunks = await getDb().collection('chunks')
      .find(match, { projection: { embedding: 0 } })
      .sort({ doc_id: 1, chunk_index: 1 })
      .limit(50)
      .toArray();
    res.json({
      total: chunks.length,
      estrategia: estrategia || 'todas',
      chunks: chunks.map((chunk) => ({
        doc_id: String(chunk.doc_id),
        chunk_index: chunk.chunk_index,
        estrategia_chunking: chunk.estrategia_chunking,
        chunk_texto: chunk.chunk_texto,
        modelo: chunk.modelo,
        idioma: chunk.idioma
      }))
    });
  }));
}
