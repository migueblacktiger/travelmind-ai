import { Int32 } from 'mongodb';
import { getDb, getMongoInfo } from './db.js';
import { indexes } from './schema.js';

function toDestino(doc) {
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
    image: imagen,
    duration: doc.metadatos?.duracion || '',
    tag: doc.metadatos?.etiqueta || '',
    emoji: doc.metadatos?.emoji || '',
    idioma: doc.idioma,
    fecha: doc.fecha,
    fuente: doc.fuente,
    score: doc.score
  };
}

function parseFecha(value) {
  if (!value) return null;
  const fecha = new Date(value);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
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

async function usuarioDemo() {
  return getDb().collection('usuarios').findOne({ correo: 'ana@travelmind.test' });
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
      entrega: 1,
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
      entrega: 1,
      indices_planificados: indexes,
      colecciones: detalle
    });
  });

  app.get('/destinos', async (_req, res) => {
    const db = getDb();
    const docs = await db.collection('documentos').aggregate([
      { $match: { 'metadatos.en_catalogo': true } },
      { $sort: { 'metadatos.id_catalogo': 1 } },
      await lookupImagenes()
    ]).toArray();
    res.json({ destinos: docs.map(toDestino) });
  });

  app.post('/search', async (req, res) => {
    const db = getDb();
    const query = String(req.body.query || req.body.pregunta || '').trim();
    const idioma = req.body.idioma || 'es';
    const categoria = req.body.categoria && req.body.categoria !== 'Todos' ? req.body.categoria : null;
    const fechaDesde = parseFecha(req.body.fechaDesde);
    const fechaHasta = parseFecha(req.body.fechaHasta);
    const soloCatalogo = req.body.soloCatalogo !== false;

    const match = { idioma };
    if (soloCatalogo) match['metadatos.en_catalogo'] = true;
    if (categoria) match['metadatos.categoria'] = categoria;
    if (fechaDesde || fechaHasta) {
      match.fecha = {};
      if (fechaDesde) match.fecha.$gte = fechaDesde;
      if (fechaHasta) match.fecha.$lte = fechaHasta;
    }

    const pipeline = [{ $match: match }];
    if (query) {
      pipeline.unshift({ $match: { $text: { $search: query }, ...match } });
      pipeline.splice(1, 1);
      pipeline.push({ $addFields: { score: { $meta: 'textScore' } } });
      pipeline.push({ $sort: { score: -1 } });
    } else {
      pipeline.push({ $sort: { 'metadatos.id_catalogo': 1, fecha: -1 } });
    }

    pipeline.push(await lookupImagenes());
    pipeline.push({ $limit: 20 });

    const docs = await db.collection('documentos').aggregate(pipeline).toArray();
    const usuario = await usuarioDemo();
    await registrarConsulta({
      pregunta: query || '(catálogo)',
      endpoint: '/search',
      idioma,
      filtros: { categoria, fechaDesde, fechaHasta, soloCatalogo },
      resultados: docs.length,
      usuarioId: usuario?._id
    });

    res.json({
      resultados: docs.map(toDestino),
      total: docs.length,
      operacion: query ? '$text + $match + $lookup' : '$match + $lookup',
      filtros: { query, idioma, categoria, fechaDesde, fechaHasta }
    });
  });

  app.post('/rag', async (req, res) => {
    const db = getDb();
    const pregunta = String(req.body.pregunta || req.body.query || '').trim();
    const idioma = req.body.idioma || 'es';
    if (!pregunta) {
      return res.status(400).json({ error: 'La pregunta es obligatoria.' });
    }

    let docs = [];
    try {
      docs = await db.collection('documentos').aggregate([
        { $match: { $text: { $search: pregunta }, idioma } },
        { $addFields: { score: { $meta: 'textScore' } } },
        { $sort: { score: -1 } },
        { $limit: 3 },
        await lookupImagenes()
      ]).toArray();
    } catch {
      docs = [];
    }

    if (!docs.length) {
      docs = await db.collection('documentos').find({ idioma }).limit(3).toArray();
    }

    const fuentes = docs.map((doc) => doc.titulo);
    const contexto = docs.map((doc) => `${doc.titulo}: ${doc.contenido_texto}`).join('\n\n');
    const respuesta = docs.length
      ? `Según los documentos almacenados en MongoDB (Entrega 1, recuperación sin LLM):\n\n${docs
        .map((doc) => `• ${doc.titulo} (${doc.metadatos?.region || 'Colombia'}): ${doc.metadatos?.resumen || doc.contenido_texto.slice(0, 180)}`)
        .join('\n')}\n\nPregunta: ${pregunta}\nEn la Entrega 2 este contexto se enviará a un LLM junto con embeddings y chunking.`
      : 'No hay documentos en MongoDB para recuperar contexto.';

    const usuario = await usuarioDemo();
    await registrarConsulta({
      pregunta,
      endpoint: '/rag',
      idioma,
      filtros: { modo: 'recuperacion_text_index' },
      resultados: docs.length,
      usuarioId: usuario?._id
    });

    res.json({
      respuesta,
      fuentes,
      documentos: docs.map(toDestino),
      contexto_recuperado: contexto.slice(0, 2000),
      modo: 'entrega1_recuperacion_mongodb'
    });
  });

  app.get('/usuarios/:correo/historial', async (req, res) => {
    const usuario = await getDb().collection('usuarios').findOne({ correo: req.params.correo });
    if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({
      nombre: usuario.nombre,
      correo: usuario.correo,
      historial_consultas: usuario.historial_consultas
    });
  });

  app.get('/chunks', async (req, res) => {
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
  });
}
